import { useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { AllocationRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function StaffingAllocationsPage() {
  const [rows, setRows] = useState<AllocationRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setRows(await api.listAllocations());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load allocations.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-fg">Allocations</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">Talent assigned to staffing demand.</p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          All allocations {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-[13px] text-fg-secondary">No allocations yet. Match people from a request.</p>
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
      </article>
    </div>
  );
}
