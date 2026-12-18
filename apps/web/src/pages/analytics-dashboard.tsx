import { FormEvent, useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import { Navigate, useParams } from 'react-router-dom';
import type { AnalyticsDashboard, AnalyticsMetricDefinition } from '@qrew/types';
import { FEATURE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const TONES = ['text-info', 'text-brand', 'text-success', 'text-purple'] as const;

function formatValue(value: number | string | null, unit?: string) {
  if (value == null) {
    return '—';
  }
  if (value === 'Restricted') {
    return 'Restricted';
  }
  if (typeof value === 'number' && unit === 'cents') {
    return (value / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
  }
  if (typeof value === 'number') {
    const formatted = value.toLocaleString();
    if (unit === '%') {
      return `${formatted}%`;
    }
    if (unit) {
      return `${formatted} ${unit}`;
    }
    return formatted;
  }
  return value;
}

export function AnalyticsDashboardPage() {
  const { source } = useParams<{ source: string }>();
  const { session } = useSession();
  const canExport = session?.permissions.includes(PERMISSIONS.ANALYTICS_EXPORT) && session.features.includes(FEATURE_KEYS.ANALYTICS_EXPORT);
  const [dashboard, setDashboard] = useState<AnalyticsDashboard | null>(null);
  const [definitions, setDefinitions] = useState<AnalyticsMetricDefinition[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    if (!source) {
      return;
    }
    try {
      const [nextDashboard, nextDefinitions] = await Promise.all([
        api.analyticsDashboard(source),
        api.analyticsDefinitions(),
      ]);
      setDashboard(nextDashboard);
      setDefinitions(nextDefinitions.filter((item) => item.source === source));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load analytics.');
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  async function onExport(event: FormEvent) {
    event.preventDefault();
    if (!source) {
      return;
    }
    try {
      const job = await api.createAnalyticsExport({ source });
      const file = await api.downloadAnalyticsExport(job.id);
      const blob = new Blob([file.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to export dashboard.');
    }
  }

  if (!source) {
    return <Navigate to="/analytics/recruiting" replace />;
  }

  const title = source.charAt(0).toUpperCase() + source.slice(1);

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">{title}</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Curated operational metrics. Definitions stay stable across tenants.
          </p>
        </div>
        {canExport ? (
          <form onSubmit={(event) => void onExport(event)}>
            <Button type="submit">Export CSV</Button>
          </form>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {loading ? (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <ModuleSkeleton key={index} className="h-[92px]" />
          ))}
        </div>
      ) : null}
      {!loading && dashboard && dashboard.metrics.length === 0 ? (
        <div className="mt-4 rounded-[16px] border border-border bg-surface px-4 py-6">
          <p className="text-[13px] text-fg-secondary">No metrics for this source yet.</p>
        </div>
      ) : null}
      {dashboard ? (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
          {dashboard.metrics.map((item, index) => (
            <article key={item.key} className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">{item.label}</p>
              <p className={`mt-2 text-[28px] font-semibold leading-none ${TONES[index % TONES.length]}`}>
                {formatValue(item.value, item.unit)}
              </p>
            </article>
          ))}
        </div>
      ) : null}
      {definitions.length ? (
        <div className="mt-8">
          <h2 className="text-[14px] font-semibold text-fg">Metric definitions</h2>
          <div className="mt-3 overflow-hidden rounded-[16px] border border-border bg-surface">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border text-fg-secondary">
                <tr>
                  <th className="px-4 py-2 font-medium">Metric</th>
                  <th className="px-4 py-2 font-medium">Definition</th>
                </tr>
              </thead>
              <tbody>
                {definitions.map((item) => (
                  <tr key={item.key} className="border-b border-border last:border-0">
                    <td className="px-4 py-2 font-medium">{item.name}</td>
                    <td className="px-4 py-2 text-fg-secondary">{item.definition}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
