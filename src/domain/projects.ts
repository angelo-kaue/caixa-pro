import type { PaymentMethod } from '@/domain/parser';
import { PLANS } from '@/config/plans';
import type { ProjectEntry } from '@/types/db';

/* ------------------------------ orçamento e médias ------------------------------ */

export interface BudgetStatus {
  hasBudget: boolean;
  /** Porcentagem real (pode passar de 100). */
  pct: number;
  remainingCents: number;
  overCents: number;
  tone: 'ok' | 'warning' | 'over';
}

export function budgetStatus(spentCents: number, budgetCents: number | null): BudgetStatus {
  if (budgetCents === null || budgetCents <= 0) {
    return { hasBudget: false, pct: 0, remainingCents: 0, overCents: 0, tone: 'ok' };
  }
  const pct = Math.round((spentCents / budgetCents) * 100);
  return {
    hasBudget: true,
    pct,
    remainingCents: Math.max(0, budgetCents - spentCents),
    overCents: Math.max(0, spentCents - budgetCents),
    tone: pct > 100 ? 'over' : pct >= 80 ? 'warning' : 'ok',
  };
}

const dayIndex = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Dias do projeto, contando o primeiro e o último (mínimo 1). */
export function projectDays(startedOn: string, endISO: string): number {
  return Math.max(1, dayIndex(endISO) - dayIndex(startedOn) + 1);
}

export function averagePerDay(totalCents: number, startedOn: string, endISO: string): number {
  return Math.round(totalCents / projectDays(startedOn, endISO));
}

/* ------------------------------ revisão do lançamento ------------------------------ */

/** Lançamento do extrato que parece ser o mesmo gasto (vem do banco, já ordenado do mais provável ao menos). */
export interface LaunchCandidate {
  entry_id: string;
  tx_id: string;
  tx_date: string;
  tx_description: string;
  tx_amount_cents: number;
  day_diff: number;
}

export type LaunchAction = 'launch' | 'link' | 'skip';

export interface LaunchRow {
  entryId: string;
  date: string;
  description: string;
  cents: number;
  action: LaunchAction;
  /** Lançamento do extrato que parece ser este gasto (null se nenhum). */
  match: LaunchCandidate | null;
  categoryId: string | null;
  paymentMethod: PaymentMethod | null;
}

export interface LaunchPlanOptions {
  categorize?: (description: string) => string | null;
  guessPayment?: (description: string) => PaymentMethod | null;
}

/**
 * Monta a revisão dos gastos pendentes. Cada gasto que tem um lançamento parecido no extrato vem como "já está no
 * extrato" (vincula, sem criar nada); os demais vêm como "lançar". Um lançamento do extrato só serve a UM gasto:
 * dois gastos iguais precisam de dois lançamentos parecidos para ambos serem vinculados.
 */
export function buildLaunchPlan(entries: readonly ProjectEntry[], candidates: readonly LaunchCandidate[], opts: LaunchPlanOptions = {}): LaunchRow[] {
  const pending = entries
    .filter((e) => e.launch_state === 'pending')
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on) || a.created_at.localeCompare(b.created_at));

  const byEntry = new Map<string, LaunchCandidate[]>();
  for (const c of candidates) {
    const list = byEntry.get(c.entry_id) ?? [];
    list.push(c);
    byEntry.set(c.entry_id, list);
  }

  const taken = new Set<string>();
  return pending.map((e) => {
    const match = (byEntry.get(e.id) ?? []).find((c) => !taken.has(c.tx_id)) ?? null;
    if (match) taken.add(match.tx_id);
    return {
      entryId: e.id,
      date: e.occurred_on,
      description: e.description,
      cents: e.amount_cents,
      action: match ? 'link' : 'launch',
      match,
      categoryId: opts.categorize?.(e.description) ?? null,
      paymentMethod: opts.guessPayment?.(e.description) ?? null,
    };
  });
}

export interface RpcLaunchItem {
  entry_id: string;
  action: LaunchAction;
  transaction_id?: string;
  category_id?: string;
  payment_method?: PaymentMethod;
}

export function toRpcItems(rows: readonly LaunchRow[]): RpcLaunchItem[] {
  return rows.map((r) => {
    if (r.action === 'link' && r.match) return { entry_id: r.entryId, action: 'link', transaction_id: r.match.tx_id };
    if (r.action === 'launch') {
      return {
        entry_id: r.entryId,
        action: 'launch',
        ...(r.categoryId ? { category_id: r.categoryId } : {}),
        ...(r.paymentMethod ? { payment_method: r.paymentMethod } : {}),
      };
    }
    return { entry_id: r.entryId, action: 'skip' };
  });
}

export interface PlanSummary {
  launch: number;
  launchCents: number;
  link: number;
  skip: number;
  possibleDuplicates: number;
}

export function summarizePlan(rows: readonly LaunchRow[]): PlanSummary {
  const s: PlanSummary = { launch: 0, launchCents: 0, link: 0, skip: 0, possibleDuplicates: 0 };
  for (const r of rows) {
    if (r.match) s.possibleDuplicates++;
    if (r.action === 'launch') {
      s.launch++;
      s.launchCents += r.cents;
    } else if (r.action === 'link' && r.match) s.link++;
    else s.skip++;
  }
  return s;
}

export interface LaunchFailure {
  entry_id: string;
  reason: string;
}

/** Motivo da falha em forma neutra (serve para singular e plural). */
export function launchFailureReason(reason: string): string {
  switch (reason) {
    case 'MONTHLY_LIMIT_REACHED':
      return `limite de ${PLANS.free.limits.maxTransactionsPerMonth} lançamentos por mês do plano Free`;
    case 'HISTORY_LIMIT':
      return `data fora do histórico do plano Free (últimos ${PLANS.free.limits.historyMonths} meses)`;
    case 'INVALID_CATEGORY':
      return 'categoria inválida';
    case 'LINK_INVALID':
      return 'lançamento do extrato já ligado a outro gasto';
    default:
      return 'erro inesperado';
  }
}

/** Agrupa as falhas por motivo, em frases prontas para a tela. */
export function describeFailures(failed: readonly LaunchFailure[]): string[] {
  const counts = new Map<string, number>();
  for (const f of failed) counts.set(f.reason, (counts.get(f.reason) ?? 0) + 1);
  return [...counts].map(([reason, n]) => `${n} ${n === 1 ? 'gasto não foi lançado' : 'gastos não foram lançados'} (${launchFailureReason(reason)})`);
}
