import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link, useNavigate } from 'react-router-dom';
import type { Pagination, TimesheetListItem } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function TimesheetsPage() {
  const navigate = useNavigate();
  const { session } = useSession();
  const canManageAll = session?.permissions.includes(PERMISSIONS.TIMESHEETS_WRITE) ?? false;
  const [rows, setRows] = useState<TimesheetListItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [openingMine, setOpeningMine] = useState(false);
  const [creating, setCreating] = useState(false);
  const [people, setPeople] = useState<Array<{ id: string; firstName: string; lastName: string }>>([]);
  const [form, setForm] = useState({ talentProfileId: '', periodStart: '' });

  async function load(nextPage = page, nextQ = q, nextStatus = status) {
    setLoading(true);
    try {
      const result = await api.listTimesheets({
        q: nextQ || undefined,
        status: nextStatus || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load timesheets.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    if (canManageAll) {
      void api
        .listTalent()
        .then((result) => setPeople(result.data))
        .catch(() => undefined);
    }
  }, [canManageAll]);

  async function onOpenMyWeek() {
    setOpeningMine(true);
    setError(null);
    try {
      const sheet = await api.openMyTimesheetWeek();
      navigate(`/timesheets/${sheet.id}`);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to open your timesheet.');
    } finally {
      setOpeningMine(false);
    }
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createTimesheet(form);
      setCreating(false);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create timesheet.');
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Timesheets</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Log hours by week or day, track remaining monthly capacity, and submit for approval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManageAll ? (
            <Button variant="secondary" onClick={() => setCreating(true)}>
              + Add for person
            </Button>
          ) : null}
          <Button disabled={openingMine} onClick={() => void onOpenMyWeek()}>
            {openingMine ? 'Opening…' : 'My timesheet (this week)'}
          </Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              setPage(1);
              void load(1, q, status);
            }
          }}
          placeholder="Search person…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <Button
          variant="secondary"
          onClick={() => {
            setPage(1);
            void load(1, q, status);
          }}
        >
          Apply
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating && canManageAll ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
          <select
            required
            value={form.talentProfileId}
            onChange={(event) => setForm((current) => ({ ...current, talentProfileId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="">Person</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.firstName} {person.lastName}
              </option>
            ))}
          </select>
          <input
            required
            type="date"
            value={form.periodStart}
            onChange={(event) => setForm((current) => ({ ...current, periodStart: event.target.value }))}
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
          {canManageAll ? 'Timesheets' : 'My timesheets'}
        </div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No timesheets yet.</p>
            <Button className="mt-3" disabled={openingMine} onClick={() => void onOpenMyWeek()}>
              Open my timesheet
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Person</th>
                <th className="px-5 py-2">Period</th>
                <th className="px-5 py-2">Hours</th>
                <th className="px-5 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/timesheets/${row.id}`} className="font-medium">
                      {row.talentName}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">
                    {row.periodStart} – {row.periodEnd}
                  </td>
                  <td className="px-5 py-3">{(row.totalMinutes / 60).toFixed(1)}</td>
                  <td className="px-5 py-3 text-fg-muted">{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="timesheets"
            onPage={(next) => {
              setPage(next);
              void load(next, q, status);
            }}
          />
        ) : null}
      </article>
    </div>
  );
}
