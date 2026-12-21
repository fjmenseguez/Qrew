import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { Pagination, StaffingRequestListItem } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function StaffingRequestsPage() {
  const [rows, setRows] = useState<StaffingRequestListItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ title: '', seniority: '', startDate: '' });

  async function load(nextPage = page, nextQ = q, nextStatus = status) {
    setLoading(true);
    try {
      const result = await api.listStaffingRequests({
        q: nextQ || undefined,
        status: nextStatus || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load requests.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createStaffingRequest({
        title: form.title,
        seniority: form.seniority || undefined,
        startDate: form.startDate || undefined,
      });
      setForm({ title: '', seniority: '', startDate: '' });
      setCreating(false);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create request.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Requests</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Demand for internal talent, with or without a job or opportunity.</p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add request</Button>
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
          placeholder="Search requests…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          <option value="OPEN">Open</option>
          <option value="FULFILLED">Fulfilled</option>
          <option value="CANCELLED">Cancelled</option>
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
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-3">
          <input
            required
            placeholder="Title"
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Seniority"
            value={form.seniority}
            onChange={(event) => setForm((current) => ({ ...current, seniority: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            type="date"
            value={form.startDate}
            onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit">Create</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Requests
        </div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No staffing requests yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add request
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Title</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2">Start</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/staffing/requests/${row.id}`} className="font-medium">
                      {row.title}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-muted">{row.status}</td>
                  <td className="px-5 py-3 text-fg-secondary">{row.startDate ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="requests"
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
