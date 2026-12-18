import { FormEvent, useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import type { CrmActivityRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function CrmActivityPanel(props: { subjectType: string; subjectId: string }) {
  const [rows, setRows] = useState<CrmActivityRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState('NOTE');
  const [dueAt, setDueAt] = useState('');

  async function load() {
    try {
      setRows(await api.listCrmActivities(props.subjectType, props.subjectId));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load activity.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.subjectType, props.subjectId]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createCrmActivity({
        subjectType: props.subjectType,
        subjectId: props.subjectId,
        type,
        title,
        body: body || undefined,
        dueAt: type === 'TASK' && dueAt ? dueAt : undefined,
      });
      setTitle('');
      setBody('');
      setDueAt('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to add activity.');
    }
  }

  return (
    <article className="rounded-[16px] border border-border bg-surface">
      <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Activity</div>
      {error ? <p className="px-5 pt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSubmit} className="grid gap-2 px-5 py-4 md:grid-cols-[140px_1fr_auto]">
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="NOTE">Note</option>
          <option value="TASK">Task</option>
          <option value="CALL">Call</option>
          <option value="MEETING">Meeting</option>
        </select>
        <input
          required
          placeholder="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <Button type="submit">Add</Button>
        {type === 'TASK' ? (
          <input
            type="date"
            value={dueAt}
            onChange={(event) => setDueAt(event.target.value)}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px] md:col-span-3"
          />
        ) : null}
        <textarea
          placeholder="Details"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          className="min-h-16 rounded-[10px] border border-border px-3 py-2 text-[14px] md:col-span-3"
        />
      </form>
      {!rows ? (
        <ModuleSkeleton className="h-16" />
      ) : rows.length === 0 ? (
        <p className="px-5 pb-5 text-[13px] text-fg-secondary">No activity yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 px-5 py-3">
              <div>
                <p className="text-[13px] font-medium">{row.title}</p>
                <p className="text-[12px] text-fg-muted">
                  {row.type}
                  {row.dueAt ? ` · due ${row.dueAt.slice(0, 10)}` : ''}
                  {row.completedAt ? ' · done' : ''}
                  {row.body ? ` · ${row.body}` : ''}
                </p>
              </div>
              {row.type === 'TASK' && !row.completedAt ? (
                <Button variant="secondary" onClick={() => void api.completeCrmActivity(row.id).then(load)}>
                  Complete
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
