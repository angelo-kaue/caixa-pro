import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc }) }));

const { getSummary } = await import('./transactionService');

const base = { balance_cents: 100, income_cents: 50, expense_cents: 20, effective_from: '2026-12-01', categories: [] };
beforeEach(() => rpc.mockReset());

describe('getSummary (lançamentos programados)', () => {
  it('envia o dia de hoje do aparelho e devolve os campos de programados', async () => {
    rpc.mockResolvedValue({ data: { ...base, scheduled_expense_cents: 300, upcoming_expense_cents: 700, upcoming_count: 2, scheduled_income_cents: 0, upcoming_income_cents: 0 }, error: null });
    const s = await getSummary('ws', '2026-12-01', '2026-12-31');
    const args = rpc.mock.calls[0]?.[1] as Record<string, string>;
    expect(args.p_today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(s.upcoming_count).toBe(2);
    expect(s.scheduled_expense_cents).toBe(300);
  });

  it('com o banco ainda na versão antiga, tenta de novo sem o dia e preenche os programados com zero', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    rpc.mockResolvedValueOnce({ data: base, error: null });
    const s = await getSummary('ws', '2026-12-01', '2026-12-31');
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1]?.[1]).not.toHaveProperty('p_today');
    expect(s).toMatchObject({ balance_cents: 100, upcoming_count: 0, scheduled_expense_cents: 0, upcoming_income_cents: 0 });
  });

  it('outros erros continuam sendo erros', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'FORBIDDEN' } });
    await expect(getSummary('ws', '2026-12-01', '2026-12-31')).rejects.toMatchObject({ code: '42501' });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
