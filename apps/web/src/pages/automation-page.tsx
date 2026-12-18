import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import type { AutomationExecutionRecord, AutomationWorkflowListItem } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function AutomationPage() {
  const [rows, setRows] = useState<AutomationWorkflowListItem[] | null>(null);
  const [executions, setExecutions] = useState<AutomationExecutionRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: 'Notify on project created',
    triggerType: 'ENTITY_CREATED',
    triggerEntity: 'delivery_project',
    title: 'New delivery project',
  });

  async function load() {
    try {
      setRows(await api.listAutomationWorkflows());
      setExecutions(await api.listAutomationExecutions());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load automation.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createAutomationWorkflow({
        name: form.name,
        triggerType: form.triggerType,
        triggerEntity: form.triggerEntity,
        actions: [{ type: 'notify', title: form.title, body: form.title }],
      });
      setCreating(false);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create workflow.');
    }
  }

  return (
    <section>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Automation</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Trigger → conditions → actions. Executions are idempotent and tenant-scoped. Secrets never go in the definition.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add workflow</Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
          <input
            required
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <select
            value={form.triggerType}
            onChange={(event) => setForm((current) => ({ ...current, triggerType: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="ENTITY_CREATED">Entity created</option>
            <option value="STATUS_CHANGED">Status changed</option>
            <option value="DATE_REACHED">Date reached</option>
            <option value="MANUAL">Manual</option>
          </select>
          <input
            required
            value={form.triggerEntity}
            onChange={(event) => setForm((current) => ({ ...current, triggerEntity: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit">Create</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Workflows {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No workflows yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add workflow
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                <span>
                  {row.name} · {row.triggerType} · v{row.version}
                  {row.enabled ? '' : ' · off'}
                </span>
                {row.triggerType === 'MANUAL' ? (
                  <Button variant="secondary" onClick={() => void api.runAutomationWorkflow(row.id).then(() => load())}>
                    Run
                  </Button>
                ) : (
                  <button
                    type="button"
                    className="text-brand"
                    onClick={() => void api.updateAutomationWorkflow(row.id, { enabled: !row.enabled }).then(() => load())}
                  >
                    {row.enabled ? 'Disable' : 'Enable'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </article>
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Execution history</div>
        {executions.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">No executions yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {executions.map((row) => (
              <li key={row.id} className="px-5 py-3 text-[13px]">
                {row.workflowName} · {row.status} · attempt {row.attempt}
                {row.error ? ` · ${row.error}` : ''}
              </li>
            ))}
          </ul>
        )}
      </article>
    </section>
  );
}
