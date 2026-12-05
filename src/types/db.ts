import type { Kind } from '@/domain/categorizer';
import type { PaymentMethod } from '@/domain/parser';

export type WorkspaceType = 'personal' | 'business';

export interface Workspace {
  id: string;
  type: WorkspaceType;
  name: string;
  initial_balance_cents: number;
}

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  is_system: boolean;
}

export interface CategoryRuleRow {
  keyword: string;
  category_id: string;
}

export interface Transaction {
  id: string;
  workspace_id: string;
  kind: Kind;
  amount_cents: number;
  description: string;
  category_id: string | null;
  occurred_on: string;
  payment_method: PaymentMethod | null;
  created_at: string;
}

export interface SummaryCategory {
  category_id: string | null;
  name: string | null;
  kind: Kind;
  total_cents: number;
  count: number;
}

export interface Summary {
  balance_cents: number;
  income_cents: number;
  expense_cents: number;
  /** Parte dos totais do período com data futura (programada). */
  scheduled_income_cents: number;
  scheduled_expense_cents: number;
  /** Tudo que está programado para depois de hoje (qualquer data). Não entra no saldo ainda. */
  upcoming_income_cents: number;
  upcoming_expense_cents: number;
  upcoming_count: number;
  effective_from: string;
  categories: SummaryCategory[];
}

export interface Budget {
  id: string;
  category_id: string;
  amount_cents: number;
  active: boolean;
}

export interface Goal {
  id: string;
  name: string;
  target_cents: number;
  current_cents: number;
  target_date: string | null;
}

export interface RecurringRule {
  id: string;
  kind: Kind;
  amount_cents: number;
  description: string;
  category_id: string | null;
  payment_method: PaymentMethod | null;
  day_of_month: number;
  start_on: string;
  end_on: string | null;
  active: boolean;
}

export interface Bill {
  id: string;
  /** expense = a pagar, income = a receber */
  kind: Kind;
  description: string;
  amount_cents: number;
  due_on: string;
  category_id: string | null;
  status: 'pending' | 'paid';
  paid_on: string | null;
}

export interface BillsOverview {
  payable_cents: number;
  receivable_cents: number;
  overdue_payable_cents: number;
  overdue_receivable_cents: number;
  overdue_count: number;
}

export interface SeriesPoint {
  month: string;
  income_cents: number;
  expense_cents: number;
}

export interface SubscriptionInfo {
  plan_id: 'free' | 'pro' | 'enterprise';
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete';
  billing_mode: 'card' | 'pix' | null;
  access_until: string | null;
  cancel_at_period_end: boolean;
}

export type ProjectStatus = 'open' | 'closed';
/** pending: ainda não decidido | launched: virou despesa no extrato | linked: já estava no extrato | skipped: não lançado */
export type EntryLaunchState = 'pending' | 'launched' | 'linked' | 'skipped';

export interface ProjectSummary {
  id: string;
  name: string;
  status: ProjectStatus;
  budget_cents: number | null;
  started_on: string;
  closed_on: string | null;
  total_cents: number;
  entries_count: number;
  pending_count: number;
}

export interface ProjectEntry {
  id: string;
  occurred_on: string;
  description: string;
  amount_cents: number;
  launch_state: EntryLaunchState;
  transaction_id: string | null;
  created_at: string;
}
