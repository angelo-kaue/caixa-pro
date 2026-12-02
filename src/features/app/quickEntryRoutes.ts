/** Em Projetos o registro é o do próprio projeto; a barra geral mandaria o gasto direto para o extrato e confunde. */
export function showsQuickEntry(pathname: string): boolean {
  return !(pathname === '/app/projetos' || pathname.startsWith('/app/projetos/'));
}
