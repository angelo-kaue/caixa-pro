import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TURNSTILE_SITE_KEY } from './captcha';
import { captchaHelp, loadWithRetry } from './turnstileSupport';

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise: Promise<void> | null = null;

function injectScript(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    document.querySelectorAll(`script[src^="https://challenges.cloudflare.com/turnstile/"]`).forEach((el) => el.remove());
    const s = document.createElement('script');
    s.src = SCRIPT_URL;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error('turnstile-script'));
    };
    document.head.appendChild(s);
  });
}

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= loadWithRetry(injectScript, () => !!window.turnstile, { retries: 3, delayMs: 800 }).catch((e) => {
    scriptPromise = null; // permite tentar de novo pelo botão
    throw e;
  });
  return scriptPromise;
}

type Phase = 'loading' | 'ready' | 'retrying' | 'error';

interface Props {
  /** Recebe o código da verificação (ou null quando expira/falha). Cada código vale para um único envio. */
  onToken: (token: string | null) => void;
  /** Aumente este número depois de cada envio para pedir uma verificação nova. */
  resetSignal: number;
}

/** Verificação anti-robô (Cloudflare Turnstile). Não renderiza nada se a chave não estiver configurada. */
export function Turnstile({ onToken, resetSignal }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const handler = useRef(onToken);
  handler.current = onToken;
  const errors = useRef(0);
  const [phase, setPhase] = useState<Phase>('loading');
  const [code, setCode] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let active = true;
    errors.current = 0;
    setPhase('loading');
    setCode(null);
    handler.current(null);

    loadScript()
      .then(() => {
        if (!active || !box.current) return;
        const api = window.turnstile;
        if (!api) throw new Error('turnstile-missing');
        widget.current = api.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: 'dark',
          language: 'pt-br',
          size: 'flexible',
          retry: 'auto',
          'retry-interval': 3000,
          'refresh-expired': 'auto',
          callback: (token: string) => {
            errors.current = 0;
            setCode(null);
            setPhase('ready');
            handler.current(token);
          },
          'expired-callback': () => handler.current(null),
          'timeout-callback': () => handler.current(null),
          'unsupported-callback': () => {
            handler.current(null);
            setCode('unsupported');
            setPhase('error');
          },
          // O Cloudflare tenta sozinho de novo; só mostramos o aviso e, se insistir, a orientação e o botão.
          'error-callback': (errorCode?: unknown) => {
            handler.current(null);
            errors.current += 1;
            setCode(errorCode === undefined || errorCode === null ? null : String(errorCode));
            setPhase(errors.current >= 3 ? 'error' : 'retrying');
          },
        });
        setPhase((p) => (p === 'loading' ? 'ready' : p));
      })
      .catch(() => {
        if (!active) return;
        setCode('script');
        setPhase('error');
      });

    return () => {
      active = false;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    if (resetSignal > 0 && widget.current && window.turnstile) {
      handler.current(null);
      window.turnstile.reset(widget.current);
    }
  }, [resetSignal]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div>
      <div ref={box} />
      <div role="status" aria-live="polite" className="mt-2 space-y-2 text-xs">
        {phase === 'loading' && <p className="text-faint">Carregando a verificação de segurança...</p>}
        {phase === 'retrying' && <p className="text-faint">A verificação teve um problema{code ? ` (código ${code})` : ''}. Tentando de novo...</p>}
        {phase === 'error' && (
          <>
            <p className="text-expense">
              Não foi possível concluir a verificação de segurança{code ? ` (código ${code})` : ''}. {captchaHelp(code)}
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Tentar de novo
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
