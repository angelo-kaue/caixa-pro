import { describe, expect, it } from 'vitest';
import type { ProjectEntry } from '@/types/db';
import { averagePerDay, budgetStatus, buildLaunchPlan, describeFailures, projectDays, summarizePlan, toRpcItems, type LaunchCandidate } from './projects';

const entry = (id: string, date: string, cents: number, state: ProjectEntry['launch_state'] = 'pending', created = '2026-11-01T10:00:00Z'): ProjectEntry => ({
  id,
  occurred_on: date,
  description: `gasto ${id}`,
  amount_cents: cents,
  launch_state: state,
  transaction_id: null,
  created_at: created,
});
const cand = (entry_id: string, tx_id: string, diff = 0, cents = 4590): LaunchCandidate => ({
  entry_id,
  tx_id,
  tx_date: '2026-11-03',
  tx_description: `extrato ${tx_id}`,
  tx_amount_cents: cents,
  day_diff: diff,
});

describe('budgetStatus', () => {
  it('sem orçamento', () => expect(budgetStatus(5000, null).hasBudget).toBe(false));
  it('faixas de aviso', () => {
    expect(budgetStatus(7900, 10000)).toMatchObject({ pct: 79, tone: 'ok', remainingCents: 2100, overCents: 0 });
    expect(budgetStatus(8000, 10000).tone).toBe('warning');
    expect(budgetStatus(10000, 10000)).toMatchObject({ tone: 'warning', remainingCents: 0 });
    expect(budgetStatus(12500, 10000)).toMatchObject({ pct: 125, tone: 'over', overCents: 2500, remainingCents: 0 });
  });
});

describe('dias e média', () => {
  it('conta o primeiro e o último dia', () => {
    expect(projectDays('2026-11-01', '2026-11-01')).toBe(1);
    expect(projectDays('2026-11-01', '2026-11-10')).toBe(10);
    expect(projectDays('2026-11-10', '2026-11-01')).toBe(1); // nunca menos de 1
  });
  it('média por dia', () => expect(averagePerDay(100000, '2026-11-01', '2026-11-10')).toBe(10000));
});

describe('buildLaunchPlan', () => {
  it('sem candidatos, tudo vai para "lançar"; só pendentes entram', () => {
    const rows = buildLaunchPlan([entry('a', '2026-11-02', 1000), entry('b', '2026-11-01', 2000), entry('c', '2026-11-03', 300, 'launched')], []);
    expect(rows.map((r) => [r.entryId, r.action])).toEqual([['b', 'launch'], ['a', 'launch']]); // ordenado por data
  });

  it('gasto com lançamento parecido vem como "já está no extrato"', () => {
    const rows = buildLaunchPlan([entry('a', '2026-11-02', 4590)], [cand('a', 't1', 1)]);
    expect(rows[0]).toMatchObject({ action: 'link', match: { tx_id: 't1' } });
  });

  it('um lançamento do extrato serve a UM gasto só: o segundo gasto igual vira "lançar"', () => {
    const entries = [entry('a', '2026-11-02', 4590), entry('b', '2026-11-03', 4590)];
    const candidates = [cand('a', 't1'), cand('b', 't1')];
    const rows = buildLaunchPlan(entries, candidates);
    expect(rows.map((r) => r.action)).toEqual(['link', 'launch']);
  });

  it('dois gastos iguais e dois lançamentos parecidos: ambos vinculam, cada um ao seu', () => {
    const entries = [entry('a', '2026-11-02', 4590), entry('b', '2026-11-03', 4590)];
    const candidates = [cand('a', 't1'), cand('a', 't2', 1), cand('b', 't1'), cand('b', 't2', 1)];
    const rows = buildLaunchPlan(entries, candidates);
    expect(rows.map((r) => [r.action, r.match?.tx_id])).toEqual([['link', 't1'], ['link', 't2']]);
  });

  it('aplica categoria e forma de pagamento sugeridas só nos gastos', () => {
    const rows = buildLaunchPlan([entry('a', '2026-11-02', 100)], [], { categorize: () => 'cat-1', guessPayment: () => 'pix' });
    expect(rows[0]).toMatchObject({ categoryId: 'cat-1', paymentMethod: 'pix' });
  });
});

describe('toRpcItems e summarizePlan', () => {
  const rows = buildLaunchPlan(
    [entry('a', '2026-11-01', 4590), entry('b', '2026-11-02', 1000), entry('c', '2026-11-03', 500)],
    [cand('a', 't1')],
    { categorize: (d) => (d === 'gasto b' ? 'cat-9' : null), guessPayment: (d) => (d === 'gasto b' ? 'pix' : null) },
  );
  rows[2] = { ...rows[2]!, action: 'skip' };

  it('traduz cada ação para o formato do banco', () => {
    expect(toRpcItems(rows)).toEqual([
      { entry_id: 'a', action: 'link', transaction_id: 't1' },
      { entry_id: 'b', action: 'launch', category_id: 'cat-9', payment_method: 'pix' },
      { entry_id: 'c', action: 'skip' },
    ]);
  });
  it('trocar "já está no extrato" por "lançar" não manda vínculo', () => {
    const swapped = [{ ...rows[0]!, action: 'launch' as const }];
    expect(toRpcItems(swapped)).toEqual([{ entry_id: 'a', action: 'launch' }]);
  });
  it('resume o que vai acontecer', () => {
    expect(summarizePlan(rows)).toEqual({ launch: 1, launchCents: 1000, link: 1, skip: 1, possibleDuplicates: 1 });
  });
});

describe('describeFailures', () => {
  it('agrupa por motivo, no singular e no plural', () => {
    const text = describeFailures([
      { entry_id: '1', reason: 'MONTHLY_LIMIT_REACHED' },
      { entry_id: '2', reason: 'MONTHLY_LIMIT_REACHED' },
      { entry_id: '3', reason: 'HISTORY_LIMIT' },
    ]);
    expect(text[0]).toBe('2 gastos não foram lançados (limite de 100 lançamentos por mês do plano Free)');
    expect(text[1]).toMatch(/^1 gasto não foi lançado \(data fora do histórico/);
  });
});
