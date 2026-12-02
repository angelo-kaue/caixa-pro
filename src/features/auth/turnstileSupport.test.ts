import { describe, expect, it, vi } from 'vitest';
import { captchaHelp, loadWithRetry } from './turnstileSupport';

const noSleep = () => Promise.resolve();

describe('loadWithRetry', () => {
  it('carrega de primeira', async () => {
    const inject = vi.fn().mockResolvedValue(undefined);
    await loadWithRetry(inject, () => true, { retries: 3, delayMs: 10, sleep: noSleep });
    expect(inject).toHaveBeenCalledTimes(1);
  });

  it('tenta de novo depois de falhas e acaba conseguindo', async () => {
    const inject = vi.fn().mockRejectedValueOnce(new Error('x')).mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);
    await loadWithRetry(inject, () => true, { retries: 3, delayMs: 10, sleep: noSleep });
    expect(inject).toHaveBeenCalledTimes(3);
  });

  it('desiste depois de todas as tentativas (1 + retries)', async () => {
    const inject = vi.fn().mockRejectedValue(new Error('x'));
    await expect(loadWithRetry(inject, () => true, { retries: 3, delayMs: 10, sleep: noSleep })).rejects.toThrow('turnstile-load-failed');
    expect(inject).toHaveBeenCalledTimes(4);
  });

  it('espera a API existir depois do script carregar', async () => {
    let calls = 0;
    const ready = () => ++calls > 3; // só fica pronta na 4ª verificação
    await loadWithRetry(() => Promise.resolve(), ready, { retries: 0, delayMs: 10, sleep: noSleep });
    expect(calls).toBeGreaterThan(3);
  });

  it('se o script carrega mas a API nunca aparece, conta como falha e tenta de novo', async () => {
    const inject = vi.fn().mockResolvedValue(undefined);
    await expect(loadWithRetry(inject, () => false, { retries: 1, delayMs: 10, readyWaitMs: 300, sleep: noSleep })).rejects.toThrow();
    expect(inject).toHaveBeenCalledTimes(2);
  });

  it('aumenta a espera entre as tentativas', async () => {
    const waits: number[] = [];
    const sleep = (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    };
    await expect(loadWithRetry(() => Promise.reject(new Error('x')), () => true, { retries: 2, delayMs: 800, sleep })).rejects.toThrow();
    expect(waits).toEqual([800, 1600]);
  });
});

describe('captchaHelp', () => {
  it('orienta conforme o tipo de erro', () => {
    expect(captchaHelp('script')).toMatch(/bloqueadores/);
    expect(captchaHelp('200100')).toMatch(/data ou a hora/);
    expect(captchaHelp('110200')).toMatch(/appcaixapro\.com\.br/);
    expect(captchaHelp('300030')).toMatch(/dentro de outro aplicativo/);
    expect(captchaHelp('unsupported')).toMatch(/Chrome ou no Safari/);
  });
  it('sem código, devolve orientação geral', () => {
    expect(captchaHelp(null)).toMatch(/Chrome ou no Safari/);
    expect(captchaHelp('999999')).toMatch(/internet/);
  });
});
