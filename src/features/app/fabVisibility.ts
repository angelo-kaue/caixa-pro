/** Rolagem mínima (em px) para considerar que a pessoa subiu ou desceu, ignorando tremidas do dedo. */
export const FAB_MOVE_THRESHOLD = 8;
/** Abaixo desta posição a barra de registro já está à vista, então o botão "+" não é necessário. */
export const FAB_MIN_Y = 240;
/** Tempo que o botão fica na tela depois de subir a página. */
export const FAB_VISIBLE_MS = 2500;

export type FabAction = 'show' | 'hide' | 'keep';

/**
 * O botão "+" só aparece quando a pessoa rola PARA CIMA (voltando ao campo de registro) e some ao descer, ao chegar
 * perto do topo ou depois de alguns segundos parado. Assim ele nunca fica fixo por cima da lista.
 */
export function nextFabAction(y: number, lastY: number): FabAction {
  if (y <= FAB_MIN_Y) return 'hide';
  const delta = y - lastY;
  if (delta <= -FAB_MOVE_THRESHOLD) return 'show';
  if (delta >= FAB_MOVE_THRESHOLD) return 'hide';
  return 'keep';
}
