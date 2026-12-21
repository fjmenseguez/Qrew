import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { CandidateListItem, Pagination, SavedViewRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function CandidatesPage() {
  const [rows, setRows] = useState<CandidateListItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [views, setViews] = useState<SavedViewRecord[]>([]);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    currentTitle: '',
    resumeText: '',
  });

  async function load(nextPage = page, nextQ = q, nextStatus = status) {
    setLoading(true);
    try {
      const result = await api.listCandidates({
        q: nextQ || undefined,
        status: nextStatus || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setViews(await api.listViews());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load candidates.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // Initial catalog load; subsequent refreshes are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      if (form.resumeText.trim()) {
        await api.importCandidate(form);
      } else {
        await api.createCandidate(form);
      }
      setCreating(false);
      setForm({ firstName: '', lastName: '', email: '', currentTitle: '', resumeText: '' });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create candidate.');
    }
  }

  async function saveView() {
    const name = window.prompt('View name');
    if (!name) {
      return;
    }
    try {
      await api.createView({ name, filters: { q: q || undefined, status: status || undefined } });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save view.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Candidates</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Profiles, skills, and resumes for this organization.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add candidate</Button>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search name, email, title…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="ARCHIVED">Archived</option>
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
        <Button variant="ghost" onClick={() => void saveView()}>
          Save view
        </Button>
        {views.map((view) => (
          <Button
            key={view.id}
            variant="ghost"
            onClick={() => {
              setQ(view.filters.q ?? '');
              setStatus(view.filters.status ?? '');
              setPage(1);
              void load(1, view.filters.q ?? '', view.filters.status ?? '');
            }}
          >
            {view.name}
          </Button>
        ))}
      </div>

      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}

      {creating ? (
        <form
          onSubmit={onCreate}
          className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2"
        >
          <h2 className="md:col-span-2 text-[14px] font-semibold">New candidate</h2>
          <input
            required
            placeholder="First name"
            value={form.firstName}
            onChange={(event) => setForm({ ...form, firstName: event.target.value })}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            placeholder="Last name"
            value={form.lastName}
            onChange={(event) => setForm({ ...form, lastName: event.target.value })}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Current title"
            value={form.currentTitle}
            onChange={(event) => setForm({ ...form, currentTitle: event.target.value })}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <textarea
            placeholder="Optional resume text to import"
            value={form.resumeText}
            onChange={(event) => setForm({ ...form, resumeText: event.target.value })}
            className="md:col-span-2 min-h-24 rounded-[10px] border border-border px-3 py-2 text-[14px]"
          />
          <div className="md:col-span-2 flex gap-2">
            <Button type="submit">Create</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Candidates
        </div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No candidates yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add candidate
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Name</th>
                <th className="px-5 py-2">Title</th>
                <th className="px-5 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/recruiting/candidates/${row.id}`} className="font-medium text-fg">
                      {row.firstName} {row.lastName}
                    </Link>
                    <div className="text-fg-muted">{row.email}</div>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{row.currentTitle ?? '—'}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-full bg-nav px-2 py-0.5 text-[11px] text-on-brand">
                      {row.status === 'ACTIVE' ? 'Active' : 'Archived'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="candidates"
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
