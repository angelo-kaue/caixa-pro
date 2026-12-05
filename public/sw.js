/* CaixaPro service worker: cache apenas do "app shell" e de assets estáticos do próprio site.
 * NUNCA armazena respostas do Supabase nem de qualquer outra origem (dados financeiros). */
const CACHE = 'caixapro-shell-v3';
/* Se a rede demorar mais que isso para entregar a página, abre a última versão guardada (e atualiza em segundo plano). */
const NAV_TIMEOUT_MS = 2500;
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/* Página (HTML): rede primeiro, para sempre pegar a versão mais nova. Se a rede estiver lenta ou cair, abre a última
 * versão que funcionou (a mesma cujos arquivos já estão guardados). Só guardamos HTML de verdade: nunca outro tipo de arquivo. */
async function handleNavigation(req, event) {
  const network = fetch(req).then((res) => {
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('text/html')) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put('/', copy));
    }
    return res;
  });
  try {
    return await Promise.race([network, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NAV_TIMEOUT_MS))]);
  } catch (err) {
    const hit = await caches.match('/');
    if (hit) {
      event.waitUntil(network.catch(() => undefined)); // deixa a rede terminar e atualizar o que está guardado
      return hit;
    }
    return network; // sem nada guardado: espera a rede mesmo
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // ignora Supabase e outras origens

  // Navegação: rede primeiro; offline cai no shell em cache (sem dados).
  if (req.mode === 'navigate') {
    event.respondWith(handleNavigation(req, event));
    return;
  }

  // Assets com hash do build: cache primeiro.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

/* Lembretes por notificação (Web Push). O texto vem do servidor; aqui só exibimos e tratamos o toque. */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'CaixaPro';
  const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/app';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === 'string' ? data.body : '',
      icon: '/icons/icon-192.png',
      tag: typeof data.tag === 'string' ? data.tag : 'caixapro-lembrete',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/app', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.location.origin));
      if (open) return open.focus().then(() => ('navigate' in open ? open.navigate(target) : undefined));
      return self.clients.openWindow(target);
    }),
  );
});
