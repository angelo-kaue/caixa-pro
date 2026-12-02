import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const workspace = { id: 'ws', name: 'Pessoal', type: 'personal' };
const ctx = { workspace, userRules: [], usage: { count: 0, limit: 100 }, findCategory: () => null, bump: () => undefined };
vi.mock('@/features/workspace/WorkspaceProvider', () => ({ useWorkspace: () => ctx }));

const { QuickEntry } = await import('./QuickEntry');

describe('barra de registro rápido', () => {
  const html = renderToString(<QuickEntry />);

  it('tem um título claro e uma instrução, para quem nunca usou', () => {
    expect(html).toContain('Registrar receita ou despesa');
    expect(html).toContain('Escreva aqui o que você gastou ou recebeu');
  });

  it('mantém o campo, o botão e os exemplos de quem está começando', () => {
    expect(html).toContain('id="quick-entry"');
    expect(html).toContain('Digite aqui. Ex.:');
    expect(html).toContain('Registrar</button>');
    expect(html).toContain('Experimente:');
    expect(html).toContain('50 Uber');
  });

  it('o campo é grande e não é reduzido para 16px no celular', () => {
    expect(html).toMatch(/class="input-large h-14[^"]*text-lg/);
  });

  it('o preenchimento passo a passo continua acessível', () => {
    expect(html).toContain('Prefere preencher passo a passo?');
    expect(html).toContain('aria-label="Preencher detalhes manualmente"');
  });
});
