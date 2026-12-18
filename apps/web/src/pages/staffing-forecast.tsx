import { useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import type { StaffingForecastBucket } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';

export function StaffingForecastPage() {
  const [rows, setRows] = useState<StaffingForecastBucket[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .staffingForecast()
      .then(setRows)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load forecast.');
        setRows([]);
      });
  }, []);

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-fg">Forecast</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">Capacity and demand for the next eight weeks.</p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {!rows ? (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <ModuleSkeleton key={index} className="h-[92px]" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-[13px] text-fg-secondary">No forecast buckets.</p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {rows.map((row) => (
            <article key={row.period} className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">{row.period}</p>
              <p className="mt-2 text-[22px] font-semibold leading-none text-brand">{row.availableFte}</p>
              <p className="mt-2 text-[12px] text-fg-muted">
                Demand {row.demandFte} · Allocated {row.allocatedFte}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
