import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Money } from '@/components/ui/Money';
import { suggestCategory } from '@/domain/categorizer';
import { formatDateBR } from '@/domain/dates';
import { formatCentsToBRL } from '@/domain/money';
import { buildLaunchPlan, describeFailures, summarizePlan, toRpcItems, type LaunchAction, type LaunchRow } from '@/domain/projects';
import { guessPayment } from '@/domain/statement/payment';
import { mapDbError } from '@/services/dbErrors';
import { launchEntries, listLaunchCandidates, type LaunchResult } from '@/services/projectService';
import type { ProjectEntry, ProjectSummary } from '@/types/db';
import { useWorkspace } from '@/features/workspace/WorkspaceProvider';

type Step = 'choose' | 'review' | 'done';

const control =
  'h-9 rounded-md border border-line bg-canvas2 px-2 text-sm text-fg transition-colors focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-50';

interface Props {
  open: boolean;
  /** close: encerrar o projeto | launch: só lançar os pendentes (projeto já encerrado) */
  mode: 'close' | 'launch';
  project: ProjectSummary;
  entries: ProjectEntry[];
  onClose: () => void;
  /** Chamado ao terminar (para recarregar a tela). */
  onFinished: () => void;
}

export function LaunchModal({ open, mode, project, entries, onClose, onFinished }: Props) {
  const { categories, userRules, findCategory, bump } = useWorkspace();
  const pending = entries.filter((e) => e.launch_state === 'pending');
  const pendingCents = pending.reduce((sum, e) => sum + e.amount_cents, 0);

  const [step, setStep] = useState<Step>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<LaunchRow[]>([]);
  const [result, setResult] = useState<LaunchResult | null>(null);

  const categorize = (description: string) => findCategory('expense', suggestCategory(description, 'expense', userRules).category)?.id ?? null;

  async function startReview() {
    setBusy(true);
    setError('');
    try {
      const candidates = await listLaunchCandidates(project.id);
      setRows(buildLaunchPlan(entries, candidates, { categorize, guessPayment: (d) => guessPayment(d, 'expense') }));
      setStep('review');
    } catch (e) {
      setError(mapDbError(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setError('');
    setResult(null);
    setRows([]);
    if (mode === 'launch' && pending.length > 0) {
      setStep('review');
      void startReview();
    } else {
      setStep('choose');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  async function apply(items: ReturnType<typeof toRpcItems>) {
    setBusy(true);
    setError('');
    try {
      const res = await launchEntries(project.id, items, mode === 'close');
      if (res.launched + res.linked + res.skipped > 0 || res.closed) bump();
      setResult(res);
      setStep('done');
    } catch (e) {
      setError(mapDbError(e));
    } finally {
      setBusy(false);
    }
  }

  const plan = summarizePlan(rows);
  const setAction = (entryId: string, action: LaunchAction) => setRows((rs) => rs.map((r) => (r.entryId === entryId ? { ...r, action } : r)));
  const setCategory = (entryId: string, categoryId: string | null) => setRows((rs) => rs.map((r) => (r.entryId === entryId ? { ...r, categoryId } : r)));

  const title = mode === 'close' ? 'Encerrar projeto' : 'Lançar gastos no extrato';

  return (
    <Modal open={open} title={title} onClose={onClose} size="lg">
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}

        {step === 'choose' && pending.length === 0 && (
          <>
            <p className="text-sm text-mute">
              Encerrar <strong className="text-fg">{project.name}</strong>? Total do projeto: <Money cents={project.total_cents} className="text-fg" />. Você pode reabrir depois, se precisar.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose} disabled={busy}>
                Cancelar
              </Button>
              <Button loading={busy} onClick={() => void apply([])}>
                Encerrar projeto
              </Button>
            </div>
          </>
        )}

        {step === 'choose' && pending.length > 0 && (
          <>
            <p className="text-sm text-mute">
              Este projeto tem <strong className="text-fg">{pending.length} {pending.length === 1 ? 'gasto' : 'gastos'}</strong> (<Money cents={pendingCents} className="text-fg" />) que ainda não estão no seu extrato. O que fazer com eles?
            </p>
            <div className="grid gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void startReview()}
                className="rounded-lg border border-brand/50 bg-brand/5 p-4 text-left transition-colors hover:border-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60"
              >
                <span className="block font-semibold text-fg">Revisar e lançar no extrato</span>
                <span className="mt-1 block text-sm text-mute">Você confere cada gasto antes. Os que já estiverem no extrato (por exemplo, vindos do arquivo do banco) não são duplicados.</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void apply([])}
                className="rounded-lg border border-line p-4 text-left transition-colors hover:border-line2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60"
              >
                <span className="block font-semibold text-fg">Só encerrar</span>
                <span className="mt-1 block text-sm text-mute">Fecha o projeto sem mexer no extrato. Dá para lançar os gastos depois, quando quiser.</span>
              </button>
            </div>
            <div className="flex justify-end">
              <Button variant="ghost" onClick={onClose} disabled={busy}>
                Cancelar
              </Button>
            </div>
          </>
        )}

        {step === 'review' && (
          <>
            {busy && rows.length === 0 && <p className="text-sm text-mute">Comparando com o seu extrato...</p>}
            {rows.length > 0 && (
              <>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone="income">
                    {plan.launch} {plan.launch === 1 ? 'vai' : 'vão'} para o extrato ({formatCentsToBRL(plan.launchCents)})
                  </Badge>
                  {plan.link > 0 && <Badge>{plan.link} já {plan.link === 1 ? 'está' : 'estão'} no extrato</Badge>}
                  {plan.skip > 0 && <Badge>{plan.skip} não {plan.skip === 1 ? 'será lançado' : 'serão lançados'}</Badge>}
                </div>
                {plan.possibleDuplicates > 0 && (
                  <Alert tone="info">
                    Encontramos {plan.possibleDuplicates} {plan.possibleDuplicates === 1 ? 'gasto que parece' : 'gastos que parecem'} já estar no seu extrato (mesmo valor e data próxima). Confira abaixo antes de confirmar.
                  </Alert>
                )}
                <ul className="space-y-2" aria-label="Gastos do projeto">
                  {rows.map((r) => (
                    <li key={r.entryId} className="rounded-md border border-line p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{r.description}</p>
                          <p className="num text-xs text-faint">{formatDateBR(r.date)}</p>
                        </div>
                        <Money cents={r.cents} className="shrink-0 text-sm" />
                      </div>
                      {r.match && (
                        <p className="mt-2 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
                          Parece já estar no extrato: “{r.match.tx_description}” em {formatDateBR(r.match.tx_date)} ({formatCentsToBRL(r.match.tx_amount_cents)}).
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select className={control} value={r.action} aria-label={`O que fazer com ${r.description}`} onChange={(e) => setAction(r.entryId, e.target.value as LaunchAction)}>
                          <option value="launch">Lançar no extrato como despesa</option>
                          {r.match && <option value="link">Já está no extrato (não duplicar)</option>}
                          <option value="skip">Não lançar</option>
                        </select>
                        {r.action === 'launch' && (
                          <select className={`${control} max-w-[12rem]`} value={r.categoryId ?? ''} aria-label={`Categoria de ${r.description}`} onChange={(e) => setCategory(r.entryId, e.target.value || null)}>
                            <option value="">Sem categoria</option>
                            {categories
                              .filter((c) => c.kind === 'expense')
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                          </select>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-line bg-surface p-4">
                  <Button variant="ghost" onClick={mode === 'close' ? () => setStep('choose') : onClose} disabled={busy}>
                    {mode === 'close' ? 'Voltar' : 'Cancelar'}
                  </Button>
                  <Button loading={busy} onClick={() => void apply(toRpcItems(rows))}>
                    {mode === 'close' ? 'Lançar e encerrar projeto' : 'Lançar no extrato'}
                  </Button>
                </div>
              </>
            )}
            {!busy && rows.length === 0 && !error && <p className="text-sm text-mute">Não há gastos pendentes neste projeto.</p>}
          </>
        )}

        {step === 'done' && result && (
          <div className="space-y-4">
            <p className="text-h3 text-brand">{result.closed ? 'Projeto encerrado' : 'Pronto'}</p>
            <ul className="space-y-1 text-sm text-mute">
              {result.launched > 0 && (
                <li>
                  <strong className="text-fg">{result.launched}</strong> {result.launched === 1 ? 'despesa lançada' : 'despesas lançadas'} no extrato.
                </li>
              )}
              {result.linked > 0 && (
                <li>
                  <strong className="text-fg">{result.linked}</strong> {result.linked === 1 ? 'gasto vinculado' : 'gastos vinculados'} a lançamentos que já existiam (nada foi duplicado).
                </li>
              )}
              {result.skipped > 0 && (
                <li>
                  <strong className="text-fg">{result.skipped}</strong> {result.skipped === 1 ? 'gasto deixado' : 'gastos deixados'} de fora do extrato.
                </li>
              )}
              {result.launched + result.linked + result.skipped === 0 && result.failed.length === 0 && <li>Nenhum gasto foi alterado.</li>}
            </ul>
            {result.failed.length > 0 && (
              <Alert tone="error">
                <p className="font-semibold">Alguns gastos não foram lançados:</p>
                <ul className="mt-1 list-disc pl-5">
                  {describeFailures(result.failed).map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <p className="mt-2">Eles continuam pendentes{mode === 'close' ? ' e o projeto continua aberto' : ''}. Resolva e tente de novo.</p>
              </Alert>
            )}
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  onFinished();
                  onClose();
                }}
              >
                Fechar
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
