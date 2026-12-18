import { useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { BenchRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';

export function StaffingBenchPage() {
  const [rows, setRows] = useState<BenchRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .staffingBench()
      .then(setRows)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load bench.');
        setRows([]);
      });
  }, []);

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-fg">Bench</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">Available and bench talent, with days on bench and skills.</p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          People {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-[13px] text-fg-secondary">No one is on bench or available.</p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Person</th>
                <th className="px-5 py-2">Title</th>
                <th className="px-5 py-2">Days</th>
                <th className="px-5 py-2">Skills</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.talentProfileId} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/talent/people/${row.talentProfileId}`} className="font-medium">
                      {row.talentName}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{row.jobTitle ?? '—'}</td>
                  <td className="px-5 py-3 text-info">{row.daysOnBench ?? '—'}</td>
                  <td className="px-5 py-3 text-fg-muted">{row.skills.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
