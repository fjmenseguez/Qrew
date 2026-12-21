import { useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { AllocationRecord, Pagination } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function StaffingAllocationsPage() {
  const [rows, setRows] = useState<AllocationRecord[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  async function load(nextPage = page, nextQ = q, nextStatus = status) {
    setLoading(true);
    try {
      const result = await api.listAllocations({
        q: nextQ || undefined,
        status: nextStatus || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load allocations.');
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

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-fg">Allocations</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">Talent assigned to staffing demand.</p>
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
          placeholder="Search person, request…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="ENDED">Ended</option>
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
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Allocations</div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-[13px] text-fg-secondary">
            No allocations yet. Match people from a request.
          </p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Person</th>
                <th className="px-5 py-2">Request</th>
                <th className="px-5 py-2">%</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/talent/people/${row.talentProfileId}`} className="font-medium">
                      {row.talentName}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">
                    {row.requestId ? (
                      <Link to={`/staffing/requests/${row.requestId}`}>{row.requestTitle}</Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-5 py-3">{row.percent}</td>
                  <td className="px-5 py-3 text-fg-muted">{row.status}</td>
                  <td className="px-5 py-3 text-right">
                    {row.status === 'ACTIVE' ? (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void api.updateAllocation(row.id, { status: 'ENDED' }).then(() => load())
                        }
                      >
                        End
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="allocations"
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
