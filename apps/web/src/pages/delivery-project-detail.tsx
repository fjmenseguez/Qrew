import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { AccountRecord, DeliveryProjectRecord, TalentListItem } from '@qrew/types';
import { FEATURE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { FieldHelp } from '../components/field-help.js';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const healthTone: Record<string, string> = { GREEN: 'text-success', YELLOW: 'text-brand', RED: 'text-danger' };

export function DeliveryProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const canMilestones = session?.features.includes(FEATURE_KEYS.DELIVERY_MILESTONES) ?? false;
  const canHealth = session?.features.includes(FEATURE_KEYS.DELIVERY_HEALTH) ?? false;
  const [project, setProject] = useState<DeliveryProjectRecord | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [talent, setTalent] = useState<TalentListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [allocForm, setAllocForm] = useState({
    talentProfileId: '',
    role: 'Developer',
    mode: 'PERCENT' as 'PERCENT' | 'HOURS',
    value: '100',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
  });
  const [milestone, setMilestone] = useState({ name: '', dueDate: '' });
  const [taskForm, setTaskForm] = useState({ name: '', billable: true, billRate: '', payRate: '' });

  async function load() {
    if (!id) {
      return;
    }
    try {
      const [proj, accRes, talRes] = await Promise.all([
        api.getDeliveryProject(id),
        api.listAccounts().catch(() => ({ data: [] as AccountRecord[] })),
        api.listTalent().catch(() => ({ data: [] as TalentListItem[] })),
      ]);
      setProject(proj);
      setAccounts(accRes.data);
      setTalent(talRes.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load project.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!project) {
      return;
    }
    try {
      setProject(
        await api.updateDeliveryProject(project.id, {
          name: project.name,
          accountId: project.accountId ?? null,
          status: project.status,
          billRate: project.billRate ?? null,
          billRatePeriod: project.billRatePeriod ?? 'HOURLY',
          currency: project.currency ?? 'USD',
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!project && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!project) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  const latest = project.health[0];

  return (
    <div>
      <Link to="/delivery/projects" className="text-[13px] text-fg-secondary">
        ← Projects
      </Link>
      <h1 className="mt-3 text-[22px] font-semibold text-fg">{project.name}</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        {project.status} · {project.billingModel}
        {project.accountName ? ` · ${project.accountName}` : ''}
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <label className="text-[12px] text-fg-secondary">
          Project name
          <FieldHelp text="Nombre del proyecto o engagement visible en Delivery, Allocations y Timesheets." />
          <input
            value={project.name}
            onChange={(event) => setProject({ ...project, name: event.target.value })}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          />
        </label>
        <label className="text-[12px] text-fg-secondary">
          Client (Account)
          <FieldHelp text="Cliente (Account de CRM) dueño del proyecto. Se usa para facturación, Account 360° y reportes por cliente." />
          <select
            value={project.accountId ?? ''}
            onChange={(event) => setProject({ ...project, accountId: event.target.value || null })}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          >
            <option value="">No client linked</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12px] text-fg-secondary">
          Status
          <FieldHelp text="Estado del proyecto. Solo los proyectos en estado ACTIVE reciben nuevas cargas de horas en Timesheets." />
          <select
            value={project.status}
            onChange={(event) => setProject({ ...project, status: event.target.value })}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          >
            <option value="PLANNED">PLANNED</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="ON_HOLD">ON_HOLD</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </label>
        <label className="text-[12px] text-fg-secondary">
          Project Bill Rate
          <FieldHelp text="Tarifa base acordada con el cliente para este proyecto. Sirve como referencia para las tasks facturables (1.Regular = 1x, 2.Overtime = 1.5x)." />
          <input
            type="number"
            min={0}
            step="0.01"
            placeholder="e.g. 75"
            value={project.billRate ?? ''}
            onChange={(event) =>
              setProject({
                ...project,
                billRate: event.target.value === '' ? null : Number(event.target.value),
              })
            }
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[12px] text-fg-secondary">
            Rate Period
            <FieldHelp text="Define si el Project Bill Rate se expresa por hora (Hourly) o por mes (Monthly) para el cálculo de facturación al cliente." />
            <select
              value={project.billRatePeriod ?? 'HOURLY'}
              onChange={(event) =>
                setProject({
                  ...project,
                  billRatePeriod: event.target.value === 'MONTHLY' ? 'MONTHLY' : 'HOURLY',
                })
              }
              className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            >
              <option value="HOURLY">Hourly</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </label>
          <label className="text-[12px] text-fg-secondary">
            Currency
            <FieldHelp text="Moneda de facturación del proyecto y de los rates de sus tasks." />
            <select
              value={project.currency ?? 'USD'}
              onChange={(event) => setProject({ ...project, currency: event.target.value })}
              className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            >
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="ARS">ARS</option>
              <option value="MXN">MXN</option>
            </select>
          </label>
        </div>
        <div className="md:col-span-2">
          <Button type="submit" className="w-fit">
            Save
          </Button>
        </div>
      </form>

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
          Project Tasks ({project.tasks?.length ?? 0})
        </div>
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-border text-[12px] text-fg-secondary">
              <th className="px-5 py-2 font-medium">
                Task
                <FieldHelp text="Tipo de actividad sobre la cual el empleado carga horas en su Timesheet (se crean 8 por defecto)." />
              </th>
              <th className="px-5 py-2 font-medium">
                Billable
                <FieldHelp text="Indica si las horas cargadas en esta task se facturan al cliente." />
              </th>
              <th className="px-5 py-2 font-medium">
                Bill Rate ({project.currency ?? 'USD'})
                <FieldHelp text="Tarifa que se factura al cliente por cada hora cargada en esta task. Editable por fila." />
              </th>
              <th className="px-5 py-2 font-medium">
                Pay Rate
                <FieldHelp text="Tarifa de pago al empleado por esta task si difiere de su sueldo/rate base." />
              </th>
              <th className="px-5 py-2 text-right font-medium" />
            </tr>
          </thead>
          <tbody>
            {(project.tasks ?? []).map((task) => (
              <tr key={task.id} className="border-t border-border">
                <td className="px-5 py-2.5 font-medium text-fg">{task.name}</td>
                <td className="px-5 py-2.5">
                  <input
                    type="checkbox"
                    checked={task.billable}
                    onChange={(e) =>
                      void api
                        .updateDeliveryTask(project.id, task.id, { billable: e.target.checked })
                        .then(setProject)
                        .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to update task.'))
                    }
                    className="h-4 w-4 accent-brand"
                  />
                </td>
                <td className="px-5 py-2.5">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    defaultValue={task.billRate ?? 0}
                    key={`${task.id}-bill-${task.billRate ?? 0}`}
                    onBlur={(e) => {
                      const next = e.target.value === '' ? 0 : Number(e.target.value);
                      if (next !== (task.billRate ?? 0)) {
                        void api
                          .updateDeliveryTask(project.id, task.id, { billRate: next })
                          .then(setProject)
                          .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to update task.'));
                      }
                    }}
                    className="h-8 w-28 rounded-[8px] border border-border bg-surface px-2.5 text-[13px] text-fg"
                  />
                </td>
                <td className="px-5 py-2.5">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    defaultValue={task.payRate ?? 0}
                    key={`${task.id}-pay-${task.payRate ?? 0}`}
                    onBlur={(e) => {
                      const next = e.target.value === '' ? 0 : Number(e.target.value);
                      if (next !== (task.payRate ?? 0)) {
                        void api
                          .updateDeliveryTask(project.id, task.id, { payRate: next })
                          .then(setProject)
                          .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to update task.'));
                      }
                    }}
                    className="h-8 w-28 rounded-[8px] border border-border bg-surface px-2.5 text-[13px] text-fg"
                  />
                </td>
                <td className="px-5 py-2.5 text-right">
                  <button
                    type="button"
                    className="text-[12px] text-danger hover:underline"
                    onClick={() => void api.removeDeliveryTask(project.id, task.id).then(setProject)}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <form
          className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!taskForm.name.trim()) return;
            void api
              .addDeliveryTask(project.id, {
                name: taskForm.name.trim(),
                billable: taskForm.billable,
                billRate: taskForm.billRate ? Number(taskForm.billRate) : 0,
                payRate: taskForm.payRate ? Number(taskForm.payRate) : 0,
              })
              .then(setProject)
              .then(() => setTaskForm({ name: '', billable: true, billRate: '', payRate: '' }));
          }}
        >
          <input
            required
            placeholder="Add custom task…"
            value={taskForm.name}
            onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })}
            className="h-9 flex-1 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <label className="flex items-center gap-1.5 text-[12px] text-fg-secondary">
            <input
              type="checkbox"
              checked={taskForm.billable}
              onChange={(e) => setTaskForm({ ...taskForm, billable: e.target.checked })}
              className="h-4 w-4 accent-brand"
            />
            Billable
          </label>
          <input
            type="number"
            min={0}
            step="0.01"
            placeholder="Bill rate"
            value={taskForm.billRate}
            onChange={(e) => setTaskForm({ ...taskForm, billRate: e.target.value })}
            className="h-9 w-28 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <input
            type="number"
            min={0}
            step="0.01"
            placeholder="Pay rate"
            value={taskForm.payRate}
            onChange={(e) => setTaskForm({ ...taskForm, payRate: e.target.value })}
            className="h-9 w-28 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <Button type="submit" variant="secondary">
            + Add task
          </Button>
        </form>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
          Team &amp; Allocations ({project.members.length})
          <FieldHelp text="Empleados asignados al proyecto con su dedicación en porcentaje (%) o horas semanales (hrs/wk, base 40h = 100%). Habilita el proyecto en sus Timesheets y actualiza su Capacity." />
        </div>
        <form
          className="grid gap-2 border-b border-border px-5 py-4 md:grid-cols-6"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!allocForm.talentProfileId) return;
            const raw = Number(allocForm.value) || 0;
            const allocationPercent =
              allocForm.mode === 'HOURS' ? Math.min(100, Math.max(1, Math.round((raw / 40) * 100))) : Math.min(100, Math.max(1, Math.round(raw)));
            try {
              await api.createAllocation({
                projectId: project.id,
                talentProfileId: allocForm.talentProfileId,
                role: allocForm.role || 'Developer',
                percent: allocationPercent,
                allocationPercent,
                startDate: allocForm.startDate,
                endDate: allocForm.endDate || undefined,
              });
              setAllocForm((c) => ({ ...c, talentProfileId: '', value: c.mode === 'HOURS' ? '40' : '100' }));
              await load();
            } catch (cause) {
              setError(cause instanceof ApiClientError ? cause.message : 'Unable to assign employee.');
            }
          }}
        >
          <select
            required
            value={allocForm.talentProfileId}
            onChange={(e) => setAllocForm((c) => ({ ...c, talentProfileId: e.target.value }))}
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg md:col-span-2"
          >
            <option value="">Select employee…</option>
            {talent.map((t) => (
              <option key={t.id} value={t.id}>
                {t.firstName} {t.lastName} {t.jobTitle ? `· ${t.jobTitle}` : ''}
              </option>
            ))}
          </select>
          <input
            placeholder="Role (e.g. Developer)"
            value={allocForm.role}
            onChange={(e) => setAllocForm((c) => ({ ...c, role: e.target.value }))}
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={1}
              max={allocForm.mode === 'HOURS' ? 40 : 100}
              value={allocForm.value}
              onChange={(e) => setAllocForm((c) => ({ ...c, value: e.target.value }))}
              className="h-9 w-20 rounded-[10px] border border-border bg-surface px-2.5 text-[13px] text-fg"
            />
            <select
              value={allocForm.mode}
              onChange={(e) => {
                const nextMode = e.target.value === 'HOURS' ? 'HOURS' : 'PERCENT';
                const num = Number(allocForm.value) || 0;
                const converted =
                  nextMode === 'HOURS' ? String(Math.round((num / 100) * 40)) : String(Math.round((num / 40) * 100));
                setAllocForm((c) => ({ ...c, mode: nextMode, value: converted }));
              }}
              className="h-9 rounded-[10px] border border-border bg-surface px-2 text-[12px] text-fg"
            >
              <option value="PERCENT">%</option>
              <option value="HOURS">hrs/wk</option>
            </select>
          </div>
          <input
            type="date"
            required
            title="Start date"
            value={allocForm.startDate}
            onChange={(e) => setAllocForm((c) => ({ ...c, startDate: e.target.value }))}
            className="h-9 rounded-[10px] border border-border bg-surface px-2.5 text-[12px] text-fg"
          />
          <input
            type="date"
            title="End date (optional — leave blank for ongoing)"
            value={allocForm.endDate}
            onChange={(e) => setAllocForm((c) => ({ ...c, endDate: e.target.value }))}
            className="h-9 rounded-[10px] border border-border bg-surface px-2.5 text-[12px] text-fg"
          />
          <div className="flex items-center justify-between gap-2 md:col-span-6">
            <p className="text-[11px] text-fg-secondary">
              {allocForm.mode === 'HOURS'
                ? `${Number(allocForm.value) || 0} hrs/wk = ${Math.min(100, Math.round(((Number(allocForm.value) || 0) / 40) * 100))}% allocation (40h/wk base)`
                : `${Number(allocForm.value) || 0}% allocation = ${Math.round(((Number(allocForm.value) || 0) / 100) * 40)} hrs/wk (40h/wk base)`}
              {' · '}End date is optional (blank = ongoing).
            </p>
            <Button type="submit">+ Assign</Button>
          </div>
        </form>
        {project.members.length === 0 ? (
          <p className="px-5 py-5 text-[13px] text-fg-secondary">No team members assigned yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {project.members.map((row) => (
              <li key={`${row.source}-${row.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="font-medium text-fg">{row.talentName}</strong>
                  <span className="text-fg-secondary">· {row.role}</span>
                  {row.source === 'ALLOCATION' ? (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        defaultValue={row.allocationPercent ?? 100}
                        key={`${row.id}-pct-${row.allocationPercent ?? 100}`}
                        title="Allocation %"
                        onBlur={(e) => {
                          const next = Math.min(100, Math.max(1, Math.round(Number(e.target.value) || 0)));
                          if (next !== (row.allocationPercent ?? 100)) {
                            void api
                              .updateAllocation(row.id, { percent: next })
                              .then(() => load())
                              .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to update allocation.'));
                          }
                        }}
                        className="h-8 w-16 rounded-[8px] border border-border bg-surface px-2 text-[12px] text-fg"
                      />
                      <span className="text-[12px] text-fg-secondary">
                        % ({Math.round(((row.allocationPercent ?? 100) / 100) * 40)}h/wk)
                      </span>
                      <input
                        type="date"
                        defaultValue={row.startDate ?? ''}
                        key={`${row.id}-start-${row.startDate ?? ''}`}
                        title="Start date"
                        onBlur={(e) => {
                          if (e.target.value && e.target.value !== (row.startDate ?? '')) {
                            void api
                              .updateAllocation(row.id, { startDate: e.target.value })
                              .then(() => load())
                              .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to update start date.'));
                          }
                        }}
                        className="h-8 rounded-[8px] border border-border bg-surface px-2 text-[12px] text-fg"
                      />
                      <span className="text-fg-muted">→</span>
                      <input
                        type="date"
                        defaultValue={row.endDate ?? ''}
                        key={`${row.id}-end-${row.endDate ?? ''}`}
                        title="End date (blank = ongoing)"
                        onBlur={(e) => {
                          const next = e.target.value || null;
                          if (next !== (row.endDate ?? null)) {
                            void api
                              .updateAllocation(row.id, { endDate: next })
                              .then(() => load())
                              .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to update end date.'));
                          }
                        }}
                        className="h-8 rounded-[8px] border border-border bg-surface px-2 text-[12px] text-fg"
                      />
                      {!row.endDate ? (
                        <span className="text-[11px] text-fg-muted">Ongoing</span>
                      ) : null}
                    </>
                  ) : null}
                </div>
                {row.source === 'MANUAL' ? (
                  <button
                    type="button"
                    className="text-[12px] text-danger hover:underline"
                    onClick={() => void api.removeDeliveryMember(project.id, row.id).then(setProject)}
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    className="text-[12px] text-danger hover:underline"
                    onClick={() =>
                      void api
                        .updateAllocation(row.id, { status: 'ENDED' })
                        .then(() => load())
                        .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Unable to remove allocation.'))
                    }
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </article>

      {canMilestones ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
            Milestones
            <FieldHelp text="Hitos clave de entrega o facturación del proyecto (ej. MVP, Fase 1, Go-Live). Sirven para seguir el avance y las fechas compromiso con el cliente." />
          </div>
          <form
            className="flex flex-wrap items-end gap-2 px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .addDeliveryMilestone(project.id, milestone)
                .then(setProject)
                .then(() => setMilestone({ name: '', dueDate: '' }));
            }}
          >
            <label className="flex-1 text-[12px] text-fg-secondary">
              Milestone name
              <FieldHelp text="Nombre del hito o entregable clave del proyecto." />
              <input
                required
                placeholder="e.g. Phase 1 Go-Live"
                value={milestone.name}
                onChange={(event) => setMilestone((current) => ({ ...current, name: event.target.value }))}
                className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
              />
            </label>
            <label className="text-[12px] text-fg-secondary">
              Due date
              <FieldHelp text="Fecha compromiso de entrega del hito." />
              <input
                type="date"
                value={milestone.dueDate}
                onChange={(event) => setMilestone((current) => ({ ...current, dueDate: event.target.value }))}
                className="mt-1 block h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
              />
            </label>
            <Button type="submit">Add</Button>
          </form>
          {project.milestones.length === 0 ? (
            <p className="px-5 pb-5 text-[13px] text-fg-secondary">No milestones yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {project.milestones.map((row) => (
                <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                  <span>
                    {row.name} · {row.dueDate ?? '—'} · {row.status}
                  </span>
                  {row.status !== 'DONE' ? (
                    <button
                      type="button"
                      className="text-brand"
                      onClick={() => void api.updateDeliveryMilestone(project.id, row.id, { status: 'DONE' }).then(setProject)}
                    >
                      Mark done
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}

      {canHealth ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
          <h2 className="text-[14px] font-semibold text-fg">Health</h2>
          {latest ? (
            <p className="mt-2 text-[13px]">
              {(['schedule', 'budget', 'team', 'client', 'scope', 'delivery'] as const).map((key) => (
                <span key={key} className={`mr-3 ${healthTone[latest[key]] ?? 'text-fg-muted'}`}>
                  {key} {latest[key]}
                </span>
              ))}
            </p>
          ) : (
            <p className="mt-2 text-[13px] text-fg-secondary">No snapshots yet.</p>
          )}
          <Button
            className="mt-3"
            variant="secondary"
            onClick={() =>
              void api
                .captureDeliveryHealth(project.id, {
                  schedule: 'GREEN',
                  budget: 'GREEN',
                  team: 'YELLOW',
                  client: 'GREEN',
                  scope: 'GREEN',
                  delivery: 'GREEN',
                })
                .then(setProject)
            }
          >
            Capture snapshot
          </Button>
        </article>
      ) : null}
    </div>
  );
}
