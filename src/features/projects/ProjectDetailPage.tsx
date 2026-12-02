import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FolderKanban, Pencil, Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Money } from '@/components/ui/Money';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { PLANS } from '@/config/plans';
import { formatDateBR, isValidYMD, splitISO, todayISO } from '@/domain/dates';
import { MAX_AMOUNT_CENTS, formatCentsForInput, formatCentsToBRL, parseMoneyToCents } from '@/domain/money';
import { averagePerDay, budgetStatus } from '@/domain/projects';
import { useAsyncData } from '@/lib/useAsyncData';
import { mapDbError } from '@/services/dbErrors';
import { addEntry, deleteEntry, deleteProject, listEntries, listProjects, reopenProject, updateEntry, updateProject } from '@/services/projectService';
import type { EntryLaunchState, ProjectEntry, ProjectSummary } from '@/types/db';
import { Loading } from '@/features/workspace/guards';
import { useWorkspace } from '@/features/workspace/WorkspaceProvider';
import { LaunchModal } from './LaunchModal';

const STATE_BADGE: Record<Exclude<EntryLaunchState, 'pending'>, { tone: 'income' | 'neutral'; label: string }> = {
  launched: { tone: 'income', label: 'Lançado no extrato' },
  linked: { tone: 'neutral', label: 'Já estava no extrato' },
  skipped: { tone: 'neutral', label: 'Não lançado' },
};

function validateEntry(amount: string, description: string, date: string) {
  const errors: { amount?: string; description?: string; date?: string } = {};
  const cents = parseMoneyToCents(amount);
  if (cents === null || cents <= 0 || cents > MAX_AMOUNT_CENTS) errors.amount = 'Informe um valor maior que zero, como 45,90.';
  const text = description.trim();
  if (text.length < 1 || text.length > 140) errors.description = 'Descreva o gasto em até 140 caracteres.';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? splitISO(date) : null;
  if (!d || !isValidYMD(d.y, d.m, d.d)) errors.date = 'Informe uma data válida.';
  return { errors, cents, text };
}

export function ProjectDetailPage() {
  const { id = '' } = useParams();
  const { workspace, plan, dataVersion } = useWorkspace();
  const wsId = workspace?.id ?? '';
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsyncData(
    async () => {
      const [projects, entries] = await Promise.all([listProjects(wsId), listEntries(id)]);
      return { project: projects.find((p) => p.id === id) ?? null, entries, openCount: projects.filter((p) => p.status === 'open').length };
    },
    [wsId, id, dataVersion],
  );
  const [editingProject, setEditingProject] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ProjectEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<ProjectEntry | null>(null);
  const [deletingProject, setDeletingProject] = useState(false);
  const [launchMode, setLaunchMode] = useState<'close' | 'launch' | null>(null);
  const [reopening, setReopening] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!workspace) return null;
  if (loading && !data) return <Loading />;
  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data?.project) {
    return (
      <div className="rounded-lg border border-line">
        <EmptyState icon={FolderKanban} title="Projeto não encontrado" description="Ele pode ter sido excluído." action={<Link to="/app/projetos" className="text-brand underline">Voltar para Projetos</Link>} />
      </div>
    );
  }

  const { project, entries, openCount } = data;
  const isOpen = project.status === 'open';
  const limit = PLANS[plan].limits.maxActiveProjects;
  const reopenBlocked = !isOpen && limit !== null && openCount >= limit;
  const today = todayISO();
  const endDay = project.closed_on ?? today;
  const b = budgetStatus(project.total_cents, project.budget_cents);

  const groups = new Map<string, ProjectEntry[]>();
  for (const e of entries) groups.set(e.occurred_on, [...(groups.get(e.occurred_on) ?? []), e]);

  async function reopen() {
    setReopening(true);
    setActionError(null);
    try {
      await reopenProject(project.id);
      reload();
    } catch (e) {
      setActionError(mapDbError(e));
    } finally {
      setReopening(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/app/projetos" className="inline-flex items-center gap-1.5 text-sm text-mute hover:text-fg">
          <ArrowLeft size={14} aria-hidden="true" /> Projetos
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="page-title break-words">{project.name}</h1>
            <p className="mt-1 text-sm text-faint">
              {isOpen ? `Em andamento desde ${formatDateBR(project.started_on)}` : `De ${formatDateBR(project.started_on)} a ${formatDateBR(endDay)}`}
              {!isOpen && <span className="ml-2 align-middle"><Badge>Encerrado</Badge></span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isOpen && <Button onClick={() => setLaunchMode('close')}>Encerrar projeto</Button>}
            {!isOpen && project.pending_count > 0 && <Button onClick={() => setLaunchMode('launch')}>Lançar pendentes no extrato</Button>}
            {!isOpen && (
              <Button variant="secondary" loading={reopening} disabled={reopenBlocked} onClick={() => void reopen()}>
                Reabrir
              </Button>
            )}
            <button type="button" onClick={() => setEditingProject(true)} aria-label="Editar projeto" className="rounded-md p-2 text-mute hover:bg-surface2 hover:text-fg">
              <Pencil size={16} />
            </button>
            <button type="button" onClick={() => setDeletingProject(true)} aria-label="Excluir projeto" className="rounded-md p-2 text-mute hover:bg-expense/10 hover:text-expense">
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>

      {actionError && <Alert tone="error">{actionError}</Alert>}
      {reopenBlocked && (
        <Alert tone="info">
          Você já tem {openCount} projetos em andamento, o limite do plano Free. Para reabrir este, encerre outro antes, ou conheça o plano Pro.
        </Alert>
      )}
      {!isOpen && project.pending_count > 0 && (
        <Alert tone="info">
          {project.pending_count} {project.pending_count === 1 ? 'gasto deste projeto ainda não foi' : 'gastos deste projeto ainda não foram'} tratado{project.pending_count === 1 ? '' : 's'} no extrato. Use “Lançar pendentes no extrato” para revisar sem duplicar.
        </Alert>
      )}

      <section aria-label="Resumo do projeto" className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line p-4">
          <p className="text-xs text-faint">Total gasto</p>
          <p className="mt-1 text-2xl"><Money cents={project.total_cents} /></p>
        </div>
        <div className="rounded-lg border border-line p-4">
          <p className="text-xs text-faint">Gastos registrados</p>
          <p className="num mt-1 text-2xl font-semibold">{project.entries_count}</p>
        </div>
        <div className="rounded-lg border border-line p-4">
          <p className="text-xs text-faint">Média por dia</p>
          <p className="mt-1 text-2xl"><Money cents={averagePerDay(project.total_cents, project.started_on, endDay)} /></p>
        </div>
      </section>

      {b.hasBudget && (
        <section aria-label="Orçamento do projeto" className="rounded-lg border border-line p-4">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-mute">Orçamento de {formatCentsToBRL(project.budget_cents ?? 0)}</span>
            <span className={b.tone === 'over' ? 'font-semibold text-expense' : 'text-fg'}>{b.pct}%</span>
          </div>
          <ProgressBar pct={b.pct} tone={b.tone} label="Uso do orçamento" className="mt-2" />
          <p className={`mt-1.5 text-xs ${b.tone === 'over' ? 'text-expense' : 'text-faint'}`}>
            {b.tone === 'over' ? `Passou ${formatCentsToBRL(b.overCents)} do orçamento.` : `Restam ${formatCentsToBRL(b.remainingCents)}.`}
          </p>
        </section>
      )}

      {isOpen && <QuickAdd wsId={wsId} projectId={project.id} onAdded={reload} />}

      {entries.length === 0 ? (
        <div className="rounded-lg border border-line">
          <EmptyState icon={FolderKanban} title="Nenhum gasto ainda" description={isOpen ? 'Registre acima cada compra ou pagamento deste projeto. Eles ficam separados do seu extrato até você encerrar.' : 'Este projeto não tem gastos.'} />
        </div>
      ) : (
        <section aria-label="Gastos do projeto" className="space-y-5">
          {[...groups].map(([date, list]) => (
            <div key={date}>
              <div className="flex items-baseline justify-between border-b border-line pb-1.5">
                <h2 className="num text-sm font-semibold text-mute">{formatDateBR(date)}</h2>
                <span className="text-xs text-faint">{formatCentsToBRL(list.reduce((s, e) => s + e.amount_cents, 0))}</span>
              </div>
              <ul className="divide-y divide-line/70">
                {list.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{e.description}</p>
                      <div className="mt-0.5 flex flex-wrap gap-1.5">
                        {e.launch_state !== 'pending' && (
                          <Badge tone={STATE_BADGE[e.launch_state].tone}>{STATE_BADGE[e.launch_state].label}</Badge>
                        )}
                        {e.launch_state === 'pending' && !isOpen && <Badge tone="warn">Pendente</Badge>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <Money cents={e.amount_cents} className="mr-1 text-sm" />
                      {isOpen && e.launch_state === 'pending' && (
                        <>
                          <button type="button" onClick={() => setEditingEntry(e)} aria-label={`Editar ${e.description}`} className="rounded-md p-2 text-mute hover:bg-surface2 hover:text-fg">
                            <Pencil size={15} />
                          </button>
                          <button type="button" onClick={() => setDeletingEntry(e)} aria-label={`Excluir ${e.description}`} className="rounded-md p-2 text-mute hover:bg-expense/10 hover:text-expense">
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <Modal open={editingProject} title="Editar projeto" onClose={() => setEditingProject(false)}>
        {editingProject && (
          <EditProjectForm
            project={project}
            onDone={() => {
              setEditingProject(false);
              reload();
            }}
            onCancel={() => setEditingProject(false)}
          />
        )}
      </Modal>

      <Modal open={editingEntry !== null} title="Editar gasto" onClose={() => setEditingEntry(null)}>
        {editingEntry && (
          <EditEntryForm
            entry={editingEntry}
            onDone={() => {
              setEditingEntry(null);
              reload();
            }}
            onCancel={() => setEditingEntry(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={deletingEntry !== null}
        title="Excluir gasto?"
        onClose={() => setDeletingEntry(null)}
        onConfirm={async () => {
          if (!deletingEntry) return null;
          try {
            await deleteEntry(deletingEntry.id);
            reload();
            return null;
          } catch (e) {
            return mapDbError(e);
          }
        }}
      >
        O gasto <strong className="text-fg">{deletingEntry?.description}</strong> será removido do projeto.
      </ConfirmDialog>

      <ConfirmDialog
        open={deletingProject}
        title="Excluir projeto?"
        onClose={() => setDeletingProject(false)}
        onConfirm={async () => {
          try {
            await deleteProject(project.id);
            navigate('/app/projetos', { replace: true });
            return null;
          } catch (e) {
            return mapDbError(e);
          }
        }}
      >
        O projeto <strong className="text-fg">{project.name}</strong> e a lista dos seus gastos serão apagados. Despesas que você já lançou no extrato continuam lá.
      </ConfirmDialog>

      <LaunchModal
        open={launchMode !== null}
        mode={launchMode ?? 'close'}
        project={project}
        entries={entries}
        onClose={() => setLaunchMode(null)}
        onFinished={reload}
      />
    </div>
  );
}

function QuickAdd({ wsId, projectId, onAdded }: { wsId: string; projectId: string; onAdded: () => void }) {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(todayISO());
  const [errors, setErrors] = useState<{ amount?: string; description?: string; date?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const v = validateEntry(amount, description, date);
    setErrors(v.errors);
    if (Object.keys(v.errors).length > 0 || v.cents === null) return;
    setSaving(true);
    setServerError(null);
    try {
      await addEntry(wsId, projectId, { date, description: v.text, cents: v.cents });
      setAmount('');
      setDescription('');
      onAdded();
      amountRef.current?.focus();
    } catch (err) {
      setServerError(mapDbError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Registrar gasto" className="space-y-3 rounded-xl border-2 border-brand/50 bg-surface p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold leading-tight">Registrar gasto neste projeto</h2>
        <p className="mt-0.5 text-sm text-mute">Fica só neste projeto. Não vai para o seu extrato até você encerrar e escolher.</p>
      </div>
      {serverError && <Alert tone="error">{serverError}</Alert>}
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr_9.5rem_auto] sm:items-start">
        <Input ref={amountRef} label="Valor (R$)" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />
        <Input label="O que foi" maxLength={140} placeholder="Ex.: cimento, pedreiro, hotel" value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} />
        <Input label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
        <Button type="submit" loading={saving} className="sm:mt-[1.65rem]">
          Adicionar
        </Button>
      </div>
    </form>
  );
}

function EditEntryForm({ entry, onDone, onCancel }: { entry: ProjectEntry; onDone: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(formatCentsForInput(entry.amount_cents));
  const [description, setDescription] = useState(entry.description);
  const [date, setDate] = useState(entry.occurred_on);
  const [errors, setErrors] = useState<{ amount?: string; description?: string; date?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const v = validateEntry(amount, description, date);
    setErrors(v.errors);
    if (Object.keys(v.errors).length > 0 || v.cents === null) return;
    setSaving(true);
    setServerError(null);
    try {
      await updateEntry(entry.id, { occurred_on: date, description: v.text, amount_cents: v.cents });
      onDone();
    } catch (err) {
      setServerError(mapDbError(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {serverError && <Alert tone="error">{serverError}</Alert>}
      <Input label="O que foi" maxLength={140} value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Valor (R$)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />
        <Input label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

function EditProjectForm({ project, onDone, onCancel }: { project: ProjectSummary; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(project.name);
  const [budget, setBudget] = useState(project.budget_cents === null ? '' : formatCentsForInput(project.budget_cents));
  const [startedOn, setStartedOn] = useState(project.started_on);
  const [errors, setErrors] = useState<{ name?: string; budget?: string; date?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const errs: typeof errors = {};
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) errs.name = 'Informe um nome de até 80 caracteres.';
    let budgetCents: number | null = null;
    if (budget.trim() !== '') {
      budgetCents = parseMoneyToCents(budget);
      if (budgetCents === null || budgetCents <= 0) errs.budget = 'Informe um valor maior que zero, como 15.000,00.';
    }
    const d = /^\d{4}-\d{2}-\d{2}$/.test(startedOn) ? splitISO(startedOn) : null;
    if (!d || !isValidYMD(d.y, d.m, d.d)) errs.date = 'Informe uma data válida.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaving(true);
    setServerError(null);
    try {
      await updateProject(project.id, { name: trimmed, budget_cents: budgetCents, started_on: startedOn });
      onDone();
    } catch (err) {
      setServerError(mapDbError(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {serverError && <Alert tone="error">{serverError}</Alert>}
      <Input label="Nome do projeto" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Orçamento (opcional)" inputMode="decimal" placeholder="0,00" value={budget} onChange={(e) => setBudget(e.target.value)} error={errors.budget} />
        <Input label="Começou em" type="date" value={startedOn} onChange={(e) => setStartedOn(e.target.value)} error={errors.date} />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          Salvar
        </Button>
      </div>
    </form>
  );
}
