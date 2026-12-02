import { describe, expect, it } from 'vitest';
import { showsQuickEntry } from './quickEntryRoutes';

describe('showsQuickEntry', () => {
  it.each(['/app', '/app/lancamentos', '/app/planejamento', '/app/relatorios', '/app/conta', '/app/plano'])('mostra em %s', (p) => expect(showsQuickEntry(p)).toBe(true));
  it.each(['/app/projetos', '/app/projetos/', '/app/projetos/3f2a-uuid'])('esconde em %s', (p) => expect(showsQuickEntry(p)).toBe(false));
});
