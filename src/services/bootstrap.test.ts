import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc }) }));

const { getBootstrap } = await import('./workspaceService');

beforeEach(() => rpc.mockReset());

describe('getBootstrap (carga inicial em uma chamada)', () => {
  it('devolve espaço, plano, assinatura, categorias e regras', async () => {
    rpc.mockResolvedValue({
      data: {
        workspace: { id: 'w1', type: 'personal', name: 'Pessoal', initial_balance_cents: 1000 },
        plan: 'pro',
        subscription: { plan_id: 'pro', status: 'active', billing_mode: 'pix', access_until: '2027-01-01T02:59:59+00:00', cancel_at_period_end: false },
        categories: [{ id: 'c1', name: 'Mercado', kind: 'expense', is_system: true }],
        rules: [{ keyword: 'uber', category_id: 'c1' }],
      },
      error: null,
    });
    const b = await getBootstrap();
    expect(rpc).toHaveBeenCalledWith('app_bootstrap');
    expect(b.workspace?.id).toBe('w1');
    expect(b.plan).toBe('pro');
    expect(b.subscription?.billing_mode).toBe('pix');
    expect(b.categories).toHaveLength(1);
    expect(b.rules[0]?.keyword).toBe('uber');
  });

  it('usuário sem espaço: workspace nulo, plano Free e listas vazias', async () => {
    rpc.mockResolvedValue({ data: { workspace: null }, error: null });
    expect(await getBootstrap()).toEqual({ workspace: null, plan: 'free', subscription: null, categories: [], rules: [] });
  });

  it('propaga o erro do banco (o app então usa o caminho antigo)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'function not found' } });
    await expect(getBootstrap()).rejects.toMatchObject({ code: 'PGRST202' });
  });

  it('rejeita resposta que não tem o formato esperado', async () => {
    rpc.mockResolvedValue({ data: { algo: 1 }, error: null });
    await expect(getBootstrap()).rejects.toThrow('INVALID_BOOTSTRAP');
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(getBootstrap()).rejects.toThrow('INVALID_BOOTSTRAP');
  });
});
