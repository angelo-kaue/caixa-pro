import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FolderKanban, Plus } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Money } from '@/components/ui/Money';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { UpgradeNotice } from '@/components/ui/UpgradeNotice';
import { PLANS } from '@/config/plans';
import { formatDateBR, isValidYMD, splitISO, todayISO } from '@/domain/dates';
import { formatCentsToBRL, parseMoneyToCents } from '@/domain/money';
import { budgetStatus } from '@/domain/projects';
import { useAsyncData } from '@/lib/useAsyncData';
import { mapDbError } from '@/services/dbErrors';
import { createProject, listProjects } from '@/services/projectService';
import type { ProjectSummary } from '@/types/db';
import { Loading } from '@/features/workspace/guards';
import { useWorkspace } from '@/features/workspace/WorkspaceProvider';

export function ProjectsPage() {
  const { workspace, plan, dataVersion } = useWorkspace();
  const wsId = workspace?.id ?? '';
  const navigate = useNavigate();
  const { data, loading, error } = useAsyncData(() => listProjects(wsId), [wsId, dataVersion]);
  const [creating, setCreating] = useState(false);

  if (!workspace) return null;
  if (loading && !data) return <Loading />;
  if (error && !data) return <Alert tone="error">{error}</Alert>;

  const projects = data ?? [];
  const open = projects.filter((p) => p.status === 'open');
  const closed = projects.filter((p) => p.status === 'closed');
  const limit = PLANS[plan].limits.maxActiveProjects;
  const atLimit = limit !== null && open.length >= limit;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Projetos</h1>
          <p className="mt-1 max-w-xl text-sm text-mute">
            Acompanhe os gastos de uma obra, viagem ou evento separados do seu extrato. Ao encerrar, você escolhe o que lançar, sem duplicar o que já está lá.
          </p>
        </div>
        <Button onClick={() => setCreating(true)} disabled={atLimit}>
          <Plus size={16} aria-hidden="true" /> Novo projeto
        </Button>
      </div>

      {atLimit && (
        <UpgradeNotice
          title={`Você está usando os ${limit} projetos em andamento do plano Free`}
          description="Encerre um projeto para começar outro, ou conheça o Pro para ter vários projetos em andamento ao mesmo tempo. Os encerrados não contam no limite."
        />
      )}

      {projects.length === 0 ? (
        <div className="rounded-lg border border-line">
          <EmptyState
            icon={FolderKanban}
            title="Nenhum projeto ainda"
            description="Crie um projeto, como “Obra da casa” ou “Viagem”, e vá registrando cada gasto para ver quanto deu no final."
            action={<Button onClick={() => setCreating(true)}>Criar projeto</Button>}
          />
        </div>
      ) : (
        <>
          {open.length > 0 && <ProjectList title={limit !== null ? `Em andamento (${open.length} de ${limit})` : 'Em andamento'} projects={open} />}
          {closed.length > 0 && <ProjectList title="Encerrados" projects={closed} />}
        </>
      )}

      <Modal open={creating} title="Novo projeto" onClose={() => setCreating(false)}>
        {creating && (
          <NewProjectForm
            wsId={wsId}
            onCreated={(id) => {
              setCreating(false);
              navigate(`/app/projetos/${id}`);
            }}
            onCancel={() => setCreating(false)}
          />
        )}
      </Modal>
    </div>
  );
}

function ProjectList({ title, projects }: { title: string; projects: ProjectSummary[] }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-faint">{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {projects.map((p) => {
          const b = budgetStatus(p.total_cents, p.budget_cents);
          return (
            <li key={p.id}>
              <Link
                to={`/app/projetos/${p.id}`}
                className="block h-full rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="mt-0.5 text-xs text-faint">
                      {p.entries_count} {p.entries_count === 1 ? 'gasto' : 'gastos'} · desde {formatDateBR(p.started_on)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Money cents={p.total_cents} className="text-lg" />
                    {p.status === 'closed' && (
                      <div className="mt-1">
                        <Badge>Encerrado</Badge>
                      </div>
                    )}
                  </div>
                </div>
                {b.hasBudget && (
                  <>
                    <ProgressBar pct={b.pct} tone={b.tone} label={`Orçamento do projeto ${p.name}`} className="mt-3" />
                    <p className={`mt-1.5 text-xs ${b.tone === 'over' ? 'text-expense' : 'text-faint'}`}>
                      {b.tone === 'over' ? `Passou ${formatCentsToBRL(b.overCents)} do orçamento` : `Restam ${formatCentsToBRL(b.remainingCents)} de ${formatCentsToBRL(p.budget_cents ?? 0)}`}
                    </p>
                  </>
                )}
                {p.status === 'closed' && p.pending_count > 0 && (
                  <p className="mt-2 text-xs text-warn">
                    {p.pending_count} {p.pending_count === 1 ? 'gasto ainda não lançado' : 'gastos ainda não lançados'} no extrato
                  </p>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NewProjectForm({ wsId, onCreated, onCancel }: { wsId: string; onCreated: (id: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [startedOn, setStartedOn] = useState(todayISO());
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
      onCreated(await createProject(wsId, { name: trimmed, budgetCents, startedOn }));
    } catch (err) {
      setServerError(mapDbError(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {serverError && <Alert tone="error">{serverError}</Alert>}
      <Input label="Nome do projeto" maxLength={80} placeholder="Ex.: Obra da casa, Viagem para Gramado" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Orçamento (opcional)" inputMode="decimal" placeholder="0,00" value={budget} onChange={(e) => setBudget(e.target.value)} error={errors.budget} />
        <Input label="Começou em" type="date" value={startedOn} onChange={(e) => setStartedOn(e.target.value)} error={errors.date} />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          Criar projeto
        </Button>
      </div>
    </form>
  );
}
