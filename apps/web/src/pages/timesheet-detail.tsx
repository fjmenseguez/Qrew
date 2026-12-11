import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { TimesheetRecord } from '@qrew/types';
import { FEATURE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function TimesheetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const canApprove =
    (session?.permissions.includes(PERMISSIONS.TIMESHEETS_APPROVE) ?? false) &&
    (session?.features.includes(FEATURE_KEYS.TIMESHEETS_APPROVAL) ?? false);
  const [sheet, setSheet] = useState<TimesheetRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [entry, setEntry] = useState({ workDate: '', minutes: '480', description: '' });

  async function load() {
    if (!id) {
      return;
    }
    try {
      setSheet(await api.getTimesheet(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load timesheet.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    if (!sheet) {
      return;
    }
    try {
      setSheet(
        await api.addTimesheetEntry(sheet.id, {
          workDate: entry.workDate,
          minutes: Number(entry.minutes),
          description: entry.description,
        }),
      );
      setEntry({ workDate: '', minutes: '480', description: '' });
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to add entry.');
    }
  }

  if (!sheet && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!sheet) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  const editable = sheet.status === 'DRAFT' || sheet.status === 'REJECTED';

  return (
    <div>
      <Link to="/timesheets" className="text-[13px] text-fg-secondary">
        ← Timesheets
      </Link>
      <h1 className="mt-3 text-[22px] font-semibold text-fg">{sheet.talentName}</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        {sheet.periodStart} – {sheet.periodEnd} · {sheet.status} · {(sheet.totalMinutes / 60).toFixed(1)} h
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <div className="mt-4 flex gap-2">
        {editable ? <Button onClick={() => void api.submitTimesheet(sheet.id).then(setSheet)}>Submit</Button> : null}
        {canApprove && sheet.status === 'SUBMITTED' ? (
          <>
            <Button onClick={() => void api.approveTimesheet(sheet.id).then(setSheet)}>Approve</Button>
            <Button variant="secondary" onClick={() => void api.rejectTimesheet(sheet.id, 'Needs correction').then(setSheet)}>
              Reject
            </Button>
          </>
        ) : null}
      </div>
      {editable ? (
        <form onSubmit={onAdd} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-3">
          <input
            required
            type="date"
            value={entry.workDate}
            onChange={(event) => setEntry((current) => ({ ...current, workDate: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="number"
            min={1}
            max={720}
            value={entry.minutes}
            onChange={(event) => setEntry((current) => ({ ...current, minutes: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            placeholder="Description"
            value={entry.description}
            onChange={(event) => setEntry((current) => ({ ...current, description: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit" className="w-fit">
            Add entry
          </Button>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Entries</div>
        {sheet.entries.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">No entries yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {sheet.entries.map((row) => (
              <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                <span>
                  {row.workDate} · {(row.minutes / 60).toFixed(1)} h · {row.description}
                </span>
                {editable ? (
                  <button
                    type="button"
                    className="text-danger"
                    onClick={() => void api.removeTimesheetEntry(sheet.id, row.id).then(setSheet)}
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </article>
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Approval history</div>
        {sheet.history.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">No decisions yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {sheet.history.map((row) => (
              <li key={row.id} className="px-5 py-3 text-[13px] text-fg-secondary">
                {row.action} · {row.createdAt.slice(0, 10)}
                {row.note ? ` · ${row.note}` : ''}
              </li>
            ))}
          </ul>
        )}
      </article>
    </div>
  );
}
