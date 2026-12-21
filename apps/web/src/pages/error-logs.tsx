import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import type { ErrorLogRecord, Pagination } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

function formatPayload(payload: unknown) {
  try {
    return JSON.stringify(payload ?? {}, null, 2);
  } catch {
    return String(payload);
  }
}

export function ErrorLogsPage() {
  const { session } = useSession();
  const allowed = session?.permissions.includes(PERMISSIONS.ERROR_LOGS_READ) ?? false;
  const [rows, setRows] = useState<ErrorLogRecord[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  async function load(nextPage = page, nextQ = q, nextSection = section) {
    setLoading(true);
    try {
      const result = await api.listErrorLogs({
        q: nextQ || undefined,
        section: nextSection || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load error logs.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (allowed) {
      void load();
    }
  }, [allowed]);

  function onFilter(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    void load(1, q, section);
  }

  if (!allowed) {
    return (
      <section>
        <h1 className="text-[22px] font-semibold text-fg">Error logs</h1>
        <p className="mt-1 text-[13px] text-fg-secondary">Only organization admins can view this page.</p>
        <p role="alert" className="mt-4 text-[13px] text-danger">
          You do not have permission to view error logs.
        </p>
      </section>
    );
  }

  return (
    <section>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Error logs</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Application and Salesforce migration failures for this organization, including the payload
            that failed.
          </p>
        </div>
        <Button
          onClick={() => {
            void load();
          }}
        >
          Refresh
        </Button>
      </div>

      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={onFilter}>
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search message or section…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <input
          value={section}
          onChange={(event) => setSection(event.target.value)}
          placeholder="Section (e.g. migration)"
          className="h-9 w-56 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <Button variant="secondary" type="submit">
          Apply
        </Button>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <article className="mt-4 overflow-x-auto rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Errors</div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <p className="px-5 py-8 text-[13px] text-fg-secondary">No errors recorded yet.</p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-fg-secondary">
                <th className="px-5 py-2 font-medium">When</th>
                <th className="px-5 py-2 font-medium">Section</th>
                <th className="px-5 py-2 font-medium">Message</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border align-top">
                  <td className="whitespace-nowrap px-5 py-3 text-fg-secondary">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3 font-medium">{row.section}</td>
                  <td className="px-5 py-3">
                    <p className="text-fg">{row.message}</p>
                    {row.requestId ? (
                      <p className="mt-1 text-[12px] text-fg-muted">Request {row.requestId}</p>
                    ) : null}
                    <button
                      type="button"
                      className="mt-2 text-[12px] font-medium text-brand"
                      onClick={() => setOpenId(openId === row.id ? null : row.id)}
                    >
                      {openId === row.id ? 'Hide payload' : 'Show payload'}
                    </button>
                    {openId === row.id ? (
                      <pre className="mt-2 max-h-64 overflow-auto rounded-[10px] border border-border bg-muted px-3 py-2 text-[12px] text-fg">
                        {formatPayload(row.payload)}
                      </pre>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
      {pagination ? (
        <ListPager
          pagination={pagination}
          noun="errors"
          onPage={(next) => {
            setPage(next);
            void load(next, q, section);
          }}
        />
      ) : null}
    </section>
  );
}
