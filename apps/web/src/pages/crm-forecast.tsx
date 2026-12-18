import { useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { ForecastRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function CrmForecastPage() {
  const { session } = useSession();
  const canSeeAmount = session?.permissions.includes(PERMISSIONS.FORECAST_SENSITIVE) ?? false;
  const [forecast, setForecast] = useState<ForecastRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .forecast()
      .then(setForecast)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load forecast.');
      });
  }, []);

  const money = (value: number | null) =>
    canSeeAmount && value != null ? value.toLocaleString() : canSeeAmount ? '—' : 'Restricted';

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-fg">Forecast</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        Pipeline value, win rate, and deals closing in the next 30 days.
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {!forecast ? (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <ModuleSkeleton key={index} className="h-[92px]" />
          ))}
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
            <Metric label="Open deals" value={String(forecast.openCount)} tone="text-info" />
            <Metric label="Pipeline value" value={money(forecast.pipelineValue)} tone="text-brand" />
            <Metric label="Weighted pipeline" value={money(forecast.weightedPipeline)} tone="text-brand" />
            <Metric
              label="Win rate"
              value={forecast.winRate == null ? '—' : `${forecast.winRate}%`}
              tone="text-success"
            />
            <Metric label="Avg won deal" value={money(forecast.averageDealSize)} tone="text-success" />
            <Metric
              label="Avg sales cycle"
              value={forecast.averageSalesCycleDays == null ? '—' : `${forecast.averageSalesCycleDays}d`}
              tone="text-fg"
            />
          </div>
          <article className="mt-4 rounded-[16px] border border-border bg-surface">
            <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Closing soon</div>
            {forecast.closingSoon.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-fg-secondary">No open deals closing in the next 30 days.</p>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="text-[12px] font-medium text-fg-secondary">
                    <th className="px-5 py-2">Opportunity</th>
                    <th className="px-5 py-2">Account</th>
                    <th className="px-5 py-2">Close</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.closingSoon.map((row) => (
                    <tr key={row.id} className="border-t border-border">
                      <td className="px-5 py-3">
                        <Link to={`/crm/opportunities/${row.id}`} className="font-medium">
                          {row.name}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-fg-secondary">{row.accountName}</td>
                      <td className="px-5 py-3 text-fg-muted">{row.expectedCloseDate ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </article>
        </>
      )}
    </div>
  );
}

function Metric(props: { label: string; value: string; tone: string }) {
  return (
    <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
      <p className="text-[12px] text-fg-secondary">{props.label}</p>
      <p className={`mt-2 text-[28px] font-semibold leading-none ${props.tone}`}>{props.value}</p>
    </article>
  );
}
