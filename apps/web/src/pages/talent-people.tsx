import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { Pagination, TalentListItem } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

const statusTone: Record<string, string> = {
  ACTIVE: 'text-success',
  BENCH: 'text-info',
  LEAVE: 'text-purple',
  TERMINATED: 'text-fg-muted',
};

const PAGE_SIZE = 25;

const emptyFilters = {
  q: '',
  status: 'ACTIVE',
  department: '',
  employmentType: '',
  location: '',
};

export function TalentPeoplePage() {
  const [rows, setRows] = useState<TalentListItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', jobTitle: '', department: '' });

  async function load(nextPage = page, filters = applied) {
    try {
      const result = await api.listTalent({
        q: filters.q || undefined,
        status: filters.status || undefined,
        department: filters.department || undefined,
        employmentType: filters.employmentType || undefined,
        location: filters.location || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? { page: nextPage, pageSize: PAGE_SIZE, total: result.data.length, totalPages: 1 });
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load people.');
      setRows([]);
      setPagination(null);
    }
  }

  useEffect(() => {
    void load(1, emptyFilters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyFilters() {
    setApplied(draft);
    setPage(1);
    void load(1, draft);
  }

  function clearFilters() {
    setDraft(emptyFilters);
    setApplied(emptyFilters);
    setPage(1);
    void load(1, emptyFilters);
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createTalent(form);
      setForm({ firstName: '', lastName: '', email: '', jobTitle: '', department: '' });
      setCreating(false);
      await load(page, applied);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create profile.');
    }
  }

  function goToPage(next: number) {
    setPage(next);
    void load(next, applied);
  }

  const heading =
    applied.status === 'ACTIVE'
      ? 'Active people'
      : applied.status === ''
        ? 'All people'
        : `${applied.status.charAt(0)}${applied.status.slice(1).toLowerCase()} people`;

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">People</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Internal employees and contractors.</p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add person</Button>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={draft.q}
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              applyFilters();
            }
          }}
          placeholder="Search name, email, title…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={draft.status}
          onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Status"
        >
          <option value="ACTIVE">Active</option>
          <option value="BENCH">Bench</option>
          <option value="LEAVE">Leave</option>
          <option value="TERMINATED">Terminated</option>
          <option value="">All statuses</option>
        </select>
        <select
          value={draft.employmentType}
          onChange={(event) => setDraft((current) => ({ ...current, employmentType: event.target.value }))}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Employment type"
        >
          <option value="">All employment</option>
          <option value="FULL_TIME">Full time</option>
          <option value="CONTRACT">Contract</option>
        </select>
        <input
          value={draft.department}
          onChange={(event) => setDraft((current) => ({ ...current, department: event.target.value }))}
          placeholder="Department"
          className="h-9 w-44 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <input
          value={draft.location}
          onChange={(event) => setDraft((current) => ({ ...current, location: event.target.value }))}
          placeholder="Location"
          className="h-9 w-40 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <Button variant="secondary" onClick={() => applyFilters()}>
          Apply
        </Button>
        <Button variant="ghost" onClick={() => clearFilters()}>
          Reset
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
          <input
            required
            placeholder="First name"
            value={form.firstName}
            onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            placeholder="Last name"
            value={form.lastName}
            onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Job title"
            value={form.jobTitle}
            onChange={(event) => setForm((current) => ({ ...current, jobTitle: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Department"
            value={form.department}
            onChange={(event) => setForm((current) => ({ ...current, department: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px] md:col-span-2"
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
          {heading} {pagination ? `(${pagination.total})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No people match these filters.</p>
            <Button className="mt-3" variant="secondary" onClick={() => clearFilters()}>
              Reset filters
            </Button>
          </div>
        ) : (
          <>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="text-[12px] font-medium text-fg-secondary">
                  <th className="px-5 py-2">Name</th>
                  <th className="px-5 py-2">Title</th>
                  <th className="px-5 py-2">Department</th>
                  <th className="px-5 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-5 py-3">
                      <Link to={`/talent/people/${row.id}`} className="font-medium">
                        {row.firstName} {row.lastName}
                      </Link>
                      <p className="text-[12px] text-fg-muted">{row.email}</p>
                    </td>
                    <td className="px-5 py-3 text-fg-secondary">{row.jobTitle ?? '—'}</td>
                    <td className="px-5 py-3 text-fg-secondary">{row.department ?? '—'}</td>
                    <td className={`px-5 py-3 ${statusTone[row.status] ?? 'text-fg-muted'}`}>{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pagination && pagination.totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-[13px] text-fg-secondary">
                <p>
                  Page {pagination.page} of {pagination.totalPages} · {pagination.total} people
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    disabled={pagination.page <= 1}
                    onClick={() => goToPage(pagination.page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => goToPage(pagination.page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : pagination ? (
              <p className="border-t border-border px-5 py-3 text-[13px] text-fg-secondary">
                {pagination.total} people
              </p>
            ) : null}
          </>
        )}
      </article>
    </div>
  );
}
