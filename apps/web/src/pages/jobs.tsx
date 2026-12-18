import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { JobListItem, Pagination } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { ExternalLink, Globe, Lock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function JobsPage() {
  const { session } = useSession();
  const [rows, setRows] = useState<JobListItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  async function load(nextPage = page, nextQ = q, nextStatus = status) {
    try {
      const result = await api.listJobs({
        q: nextQ || undefined,
        status: nextStatus || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load jobs.');
      setRows([]);
      setPagination(null);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createJob({ title, status: 'OPEN' });
      setTitle('');
      setCreating(false);
      await load();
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
              setPage(1);
              void load(1, q, status);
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
            setPage(1);
            void load(1, q, status);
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
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No jobs yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add job
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Title</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2">Visibility</th>
                <th className="px-5 py-2">Location</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/recruiting/jobs/${row.id}`} className="font-medium hover:text-brand">
                      {row.title}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{row.status}</td>
                  <td className="px-5 py-3">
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
                  </td>
                  <td className="px-5 py-3 text-fg-muted">{row.location ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="jobs"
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
