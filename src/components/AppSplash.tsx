import { Logo } from '@/components/ui/Logo';

/** Tela de abertura. Tem o mesmo desenho da que está no index.html, então a troca entre as duas não pisca nem fica preta. */
export function AppSplash() {
  return (
    <div role="status" aria-label="Abrindo o CaixaPro" className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-canvas text-fg">
      <Logo size={44} />
      <div className="h-[3px] w-24 overflow-hidden rounded bg-line" aria-hidden="true">
        <div className="h-full w-2/5 animate-[splash-run_1.1s_ease-in-out_infinite] bg-brand motion-reduce:w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}
