/** Carrega o script com algumas tentativas (rede fraca, queda momentânea). Recebe as funções por parâmetro para poder ser testada. */
export async function loadWithRetry(
  inject: () => Promise<void>,
  isReady: () => boolean,
  opts: { retries: number; delayMs: number; readyWaitMs?: number; sleep?: (ms: number) => Promise<void> },
): Promise<void> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; attempt <= opts.retries; attempt++) {
    try {
      await inject();
      // O script já carregou, mas a API pode demorar um instante para existir.
      for (let waited = 0; !isReady() && waited < (opts.readyWaitMs ?? 2000); waited += 100) await sleep(100);
      if (isReady()) return;
    } catch {
      /* tenta de novo abaixo */
    }
    if (attempt < opts.retries) await sleep(opts.delayMs * (attempt + 1));
  }
  throw new Error('turnstile-load-failed');
}

/** Orientação em português para o código de erro que o Cloudflare devolve (os mais comuns). */
export function captchaHelp(code: string | null): string {
  const c = code ?? '';
  if (c === 'script') return 'Não foi possível carregar a verificação. Confira a internet e desative bloqueadores de anúncios ou de rastreamento para este site.';
  if (c === 'unsupported') return 'Este navegador não é compatível com a verificação. Abra o CaixaPro no Chrome ou no Safari atualizado.';
  if (c.startsWith('2001')) return 'A data ou a hora do seu aparelho parece estar errada. Ative a data e hora automáticas nas configurações e tente de novo.';
  if (c.startsWith('1102') || c.startsWith('1101') || c.startsWith('4000')) return 'Este endereço não está autorizado na verificação. Acesse o CaixaPro por appcaixapro.com.br.';
  if (c.startsWith('3')) return 'O navegador bloqueou a verificação. Desative bloqueadores de anúncios, atualize o navegador ou abra o CaixaPro direto no Chrome ou no Safari, e não dentro de outro aplicativo (como Instagram ou WhatsApp).';
  return 'Confira a internet, desative bloqueadores de anúncios e abra o CaixaPro direto no Chrome ou no Safari, e não dentro de outro aplicativo.';
}
