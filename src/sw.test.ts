import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: unknown) => void;

function setup() {
  const listeners: Record<string, Listener> = {};
  const store = new Map<string, Response>();
  const keyOf = (k: unknown) => (typeof k === 'string' ? new URL(k, 'https://app.test').href : (k as { url: string }).url);
  const caches = {
    open: async () => ({
      addAll: async () => undefined,
      put: async (k: unknown, v: Response) => void store.set(keyOf(k), v),
    }),
    match: async (k: unknown) => store.get(keyOf(k))?.clone(),
    keys: async () => [],
    delete: async () => true,
  };
  const self = {
    addEventListener: (type: string, fn: Listener) => void (listeners[type] = fn),
    location: { origin: 'https://app.test' },
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined, matchAll: async () => [], openWindow: async () => undefined },
    registration: { showNotification: async () => undefined },
  };
  const fetchMock = vi.fn<(req: unknown) => Promise<Response>>();
  const code = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf8');
  new Function('self', 'caches', 'fetch', code)(self, caches, fetchMock);

  async function navigate(url = 'https://app.test/app/lancamentos') {
    const waits: Promise<unknown>[] = [];
    let responded: Promise<Response> | null = null;
    listeners.fetch?.({
      request: { method: 'GET', url, mode: 'navigate' },
      respondWith: (p: Promise<Response>) => void (responded = p),
      waitUntil: (p: Promise<unknown>) => void waits.push(p),
    });
    return { responded: responded as Promise<Response> | null, waits };
  }
  return { listeners, store, fetchMock, navigate };
}

const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

describe('service worker: abertura do app', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('com rede normal, entrega a página da rede e guarda uma cópia', async () => {
    const { fetchMock, navigate, store } = setup();
    fetchMock.mockResolvedValue(html('nova'));
    const { responded } = await navigate();
    const res = await responded!;
    expect(await res.text()).toBe('nova');
    await vi.advanceTimersByTimeAsync(0);
    expect(await store.get('https://app.test/')?.text()).toBe('nova');
  });

  it('se a rede demorar, abre a última versão guardada em vez de ficar na tela preta', async () => {
    const { fetchMock, navigate, store } = setup();
    store.set('https://app.test/', html('velha'));
    fetchMock.mockReturnValue(new Promise(() => undefined)); // rede que nunca responde
    const { responded } = await navigate();
    const pending = responded!;
    await vi.advanceTimersByTimeAsync(2500);
    expect(await (await pending).text()).toBe('velha');
  });

  it('se a rede falhar, abre a última versão guardada', async () => {
    const { fetchMock, navigate, store } = setup();
    store.set('https://app.test/', html('velha'));
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const { responded } = await navigate();
    expect(await (await responded!).text()).toBe('velha');
  });

  it('sem nada guardado, espera a rede (primeiro acesso em rede lenta)', async () => {
    const { fetchMock, navigate } = setup();
    let release: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise<Response>((r) => (release = r)));
    const { responded } = await navigate();
    const pending = responded!;
    await vi.advanceTimersByTimeAsync(5000);
    release(html('chegou'));
    expect(await (await pending).text()).toBe('chegou');
  });

  it('só guarda HTML de verdade (nunca outro tipo de arquivo no lugar da página)', async () => {
    const { fetchMock, navigate, store } = setup();
    fetchMock.mockResolvedValue(new Response('User-agent: *', { status: 200, headers: { 'content-type': 'text/plain' } }));
    await (await navigate('https://app.test/robots.txt')).responded;
    await vi.advanceTimersByTimeAsync(0);
    expect(store.has('https://app.test/')).toBe(false);
  });

  it('não guarda respostas de erro', async () => {
    const { fetchMock, navigate, store } = setup();
    fetchMock.mockResolvedValue(new Response('erro', { status: 500, headers: { 'content-type': 'text/html' } }));
    await (await navigate()).responded;
    await vi.advanceTimersByTimeAsync(0);
    expect(store.has('https://app.test/')).toBe(false);
  });

  it('ignora outras origens (Supabase etc.) e métodos que não são GET', () => {
    const { listeners } = setup();
    const respondWith = vi.fn();
    listeners.fetch?.({ request: { method: 'GET', url: 'https://x.supabase.co/rest/v1/transactions', mode: 'cors' }, respondWith });
    listeners.fetch?.({ request: { method: 'POST', url: 'https://app.test/app', mode: 'navigate' }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  });

  it('arquivos em /assets/ saem do cache quando já existem', async () => {
    const { listeners, store, fetchMock } = setup();
    store.set('https://app.test/assets/index-abc.js', new Response('js', { status: 200 }));
    let responded: Promise<Response> | null = null;
    listeners.fetch?.({ request: { method: 'GET', url: 'https://app.test/assets/index-abc.js', mode: 'no-cors' }, respondWith: (p: Promise<Response>) => void (responded = p), waitUntil: () => undefined });
    expect(await (await (responded as unknown as Promise<Response>)).text()).toBe('js');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
