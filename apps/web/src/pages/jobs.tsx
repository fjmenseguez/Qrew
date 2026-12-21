import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { JobListItem, Pagination } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { ExternalLink, Globe, Lock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { DataTable } from '../components/data-table.js';
import { emptyGrid, toListParams, type GridState } from '../lib/grid-query.js';

export function JobsPage() {
  const { session } = useSession();
  const [rows, setRows] = useState<JobListItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [grid, setGrid] = useState<GridState>(emptyGrid);

  const load = useCallback(async (nextGrid: GridState, nextQ: string, nextStatus: string) => {
    setLoading(true);
    try {
      const result = await api.listJobs(
        toListParams(nextGrid, { q: nextQ || undefined, status: nextStatus || undefined }),
      );
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load jobs.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(grid, q, status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, load]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createJob({ title, status: 'OPEN' });
      setTitle('');
      setCreating(false);
      await load(grid, q, status);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create job.');
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Jobs</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Openings and skill requirements.</p>
        </div>
        <div className="flex items-center gap-2">
          {session?.organization.slug ? (
            <a
              href={`/careers/${session.organization.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg hover:bg-muted"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Public careers page
            </a>
          ) : null}
          <Button onClick={() => setCreating(true)}>+ Add job</Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              setGrid((current) => ({ ...current, page: 1 }));
              void load({ ...grid, page: 1 }, q, status);
            }
          }}
          placeholder="Search jobs…"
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
          <option value="OPEN">Open</option>
          <option value="ON_HOLD">On hold</option>
          <option value="CLOSED">Closed</option>
        </select>
        <Button
          variant="secondary"
          onClick={() => {
            setGrid((current) => ({ ...current, page: 1 }));
            void load({ ...grid, page: 1 }, q, status);
          }}
        >
          Apply
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 flex gap-2 rounded-[16px] border border-border bg-surface p-5">
          <input
            required
            placeholder="Job title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit">Create</Button>
          <Button variant="ghost" onClick={() => setCreating(false)}>
            Cancel
          </Button>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Jobs
        </div>
        <DataTable
          columns={[
            {
              key: 'title',
              header: 'Title',
              render: (row) => (
                <Link to={`/recruiting/jobs/${row.id}`} className="font-medium hover:text-brand">
                  {row.title}
                </Link>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <span className="text-fg-secondary">{row.status}</span>,
            },
            {
              key: 'visibility',
              header: 'Visibility',
              render: (row) => (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    row.isPublished && row.status === 'OPEN'
                      ? 'bg-brand/15 text-brand'
                      : 'border border-border bg-muted text-fg-muted'
                  }`}
                >
                  {row.isPublished && row.status === 'OPEN' ? (
                    <>
                      <Globe className="h-3 w-3" /> Published
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3" /> Internal
                    </>
                  )}
                </span>
              ),
            },
            {
              key: 'location',
              header: 'Location',
              render: (row) => <span className="text-fg-muted">{row.location ?? '—'}</span>,
            },
          ]}
          rows={rows}
          loading={loading}
          pagination={pagination}
          grid={grid}
          noun="jobs"
          empty="No jobs yet."
          emptyAction={
            <Button onClick={() => setCreating(true)}>+ Add job</Button>
          }
          rowKey={(row) => row.id}
          onGridChange={setGrid}
        />
      </article>
    </div>
  );
}
