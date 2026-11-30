import type { LaunchCandidate, LaunchFailure, RpcLaunchItem } from '@/domain/projects';
import { getSupabase } from '@/lib/supabase';
import type { ProjectEntry, ProjectSummary } from '@/types/db';

const sb = () => getSupabase();

export interface LaunchResult {
  launched: number;
  linked: number;
  skipped: number;
  failed: LaunchFailure[];
  closed: boolean;
}

export async function listProjects(workspaceId: string): Promise<ProjectSummary[]> {
  const { data, error } = await sb().rpc('projects_overview', { p_workspace: workspaceId });
  if (error) throw error;
  return ((data ?? []) as ProjectSummary[]).map((p) => ({
    ...p,
    budget_cents: p.budget_cents === null ? null : Number(p.budget_cents),
    total_cents: Number(p.total_cents),
    entries_count: Number(p.entries_count),
    pending_count: Number(p.pending_count),
  }));
}

export async function createProject(workspaceId: string, p: { name: string; budgetCents: number | null; startedOn: string }): Promise<string> {
  const { data, error } = await sb()
    .from('projects')
    .insert({ workspace_id: workspaceId, name: p.name, budget_cents: p.budgetCents, started_on: p.startedOn })
    .select('id')
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function updateProject(id: string, patch: { name?: string; budget_cents?: number | null; started_on?: string }): Promise<void> {
  const { data, error } = await sb().from('projects').update(patch).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw { message: 'FORBIDDEN' };
}

export async function deleteProject(id: string): Promise<void> {
  const { error } = await sb().from('projects').delete().eq('id', id);
  if (error) throw error;
}

const ENTRY_COLUMNS = 'id, occurred_on, description, amount_cents, launch_state, transaction_id, created_at';

/** Todos os gastos do projeto (até 2.000), mais recentes primeiro. */
export async function listEntries(projectId: string): Promise<ProjectEntry[]> {
  const out: ProjectEntry[] = [];
  const page = 1000;
  for (let offset = 0; ; offset += page) {
    const { data, error } = await sb()
      .from('project_entries')
      .select(ENTRY_COLUMNS)
      .eq('project_id', projectId)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(offset, offset + page - 1);
    if (error) throw error;
    const list = ((data ?? []) as ProjectEntry[]).map((e) => ({ ...e, amount_cents: Number(e.amount_cents) }));
    out.push(...list);
    if (list.length < page) break;
  }
  return out;
}

export async function addEntry(workspaceId: string, projectId: string, e: { date: string; description: string; cents: number }): Promise<void> {
  const { error } = await sb()
    .from('project_entries')
    .insert({ workspace_id: workspaceId, project_id: projectId, occurred_on: e.date, description: e.description, amount_cents: e.cents });
  if (error) throw error;
}

export async function updateEntry(id: string, patch: { occurred_on?: string; description?: string; amount_cents?: number }): Promise<void> {
  const { data, error } = await sb().from('project_entries').update(patch).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw { message: 'FORBIDDEN' };
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await sb().from('project_entries').delete().eq('id', id);
  if (error) throw error;
}

/** Lançamentos do extrato que parecem ser o mesmo gasto de cada gasto pendente (para evitar duplicidade). */
export async function listLaunchCandidates(projectId: string): Promise<LaunchCandidate[]> {
  const { data, error } = await sb().rpc('project_launch_candidates', { p_project: projectId });
  if (error) throw error;
  return ((data ?? []) as LaunchCandidate[]).map((c) => ({ ...c, tx_amount_cents: Number(c.tx_amount_cents), day_diff: Number(c.day_diff) }));
}

/** Aplica as decisões da revisão. Com close=true, o projeto só encerra se nenhum gasto falhar. */
export async function launchEntries(projectId: string, items: RpcLaunchItem[], close: boolean): Promise<LaunchResult> {
  const { data, error } = await sb().rpc('launch_project_entries', { p_project: projectId, p_items: items, p_close: close });
  if (error) throw error;
  const r = (data ?? {}) as Partial<LaunchResult>;
  return {
    launched: Number(r.launched ?? 0),
    linked: Number(r.linked ?? 0),
    skipped: Number(r.skipped ?? 0),
    failed: Array.isArray(r.failed) ? r.failed : [],
    closed: r.closed === true,
  };
}

export async function reopenProject(id: string): Promise<void> {
  const { error } = await sb().rpc('reopen_project', { p_project: id });
  if (error) throw error;
}
