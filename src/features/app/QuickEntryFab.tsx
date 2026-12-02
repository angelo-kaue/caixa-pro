import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import clsx from 'clsx';
import { FAB_VISIBLE_MS, nextFabAction } from './fabVisibility';

/**
 * No celular, um "+" leva de volta à barra de registro. Ele só aparece por alguns segundos quando a pessoa rola a página
 * para cima e some sozinho, para nunca ficar parado por cima do extrato.
 */
export function QuickEntryFab() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let timer: number | undefined;
    const onScroll = () => {
      const y = window.scrollY;
      const action = nextFabAction(y, lastY);
      if (action !== 'keep') lastY = y; // só avança a referência quando houve movimento de verdade
      if (action === 'show') {
        setVisible(true);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setVisible(false), FAB_VISIBLE_MS);
      } else if (action === 'hide') {
        window.clearTimeout(timer);
        setVisible(false);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <button
      type="button"
      aria-label="Novo lançamento"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      onClick={() => {
        // O foco precisa acontecer no mesmo toque do usuário (no iPhone, senão o teclado não abre).
        document.getElementById('quick-entry')?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      className={clsx(
        'fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-brand text-canvas shadow-lg transition-all duration-200 hover:bg-brand-dark sm:hidden',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0',
      )}
      style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' }}
    >
      <Plus size={24} aria-hidden="true" />
    </button>
  );
}
