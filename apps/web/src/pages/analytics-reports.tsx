import { FormEvent, useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import type { AnalyticsExportRecord, AnalyticsSavedReportRecord } from '@qrew/types';
import { ANALYTICS_SOURCES, FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const SOURCE_OPTIONS = [
  { source: ANALYTICS_SOURCES.RECRUITING, module: MODULE_KEYS.RECRUITING, label: 'Recruiting' },
  { source: ANALYTICS_SOURCES.CRM, module: MODULE_KEYS.CRM, label: 'CRM' },
  { source: ANALYTICS_SOURCES.TALENT, module: MODULE_KEYS.TALENT, label: 'Talent' },
  { source: ANALYTICS_SOURCES.STAFFING, module: MODULE_KEYS.STAFFING, label: 'Staffing' },
  { source: ANALYTICS_SOURCES.DELIVERY, module: MODULE_KEYS.DELIVERY, label: 'Delivery' },
  { source: ANALYTICS_SOURCES.FINANCE, module: MODULE_KEYS.FINANCE, label: 'Finance' },
];

export function AnalyticsReportsPage() {
  const { session } = useSession();
  const canWrite =
    (session?.permissions.includes(PERMISSIONS.ANALYTICS_REPORTS_WRITE) ?? false) &&
    (session?.features.includes(FEATURE_KEYS.ANALYTICS_SAVED_REPORTS) ?? false);
  const canExport =
    (session?.permissions.includes(PERMISSIONS.ANALYTICS_EXPORT) ?? false) &&
    (session?.features.includes(FEATURE_KEYS.ANALYTICS_EXPORT) ?? false);
  const sources = SOURCE_OPTIONS.filter((item) => session?.modules.includes(item.module));
  const [reports, setReports] = useState<AnalyticsSavedReportRecord[] | null>(null);
  const [exports, setExports] = useState<AnalyticsExportRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; source: string }>({ name: 'Weekly recruiting', source: ANALYTICS_SOURCES.RECRUITING });

  async function load() {
    try {
      const [nextReports, nextExports] = await Promise.all([
        api.listAnalyticsReports(),
        api.listAnalyticsExports(),
      ]);
      setReports(nextReports);
      setExports(nextExports);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load reports.');
      setReports([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createAnalyticsReport({ name: form.name, source: form.source, filters: {} });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save report.');
    }
  }

  async function onDownload(id: string) {
    try {
      const file = await api.downloadAnalyticsExport(id);
      const blob = new Blob([file.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to download export.');
    }
  }

  return (
    <section>
      <h1 className="text-[22px] font-semibold text-fg">Saved reports</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        Configurable report foundation. Exports store CSV per tenant and honor source-module entitlements.
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}

      {canWrite ? (
        <form onSubmit={(event) => void onCreate(event)} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-[13px]">
            <span className="mb-1 block text-fg-secondary">Name</span>
            <input
              className="rounded-[10px] border border-border bg-surface px-3 py-2"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            />
          </label>
          <label className="text-[13px]">
            <span className="mb-1 block text-fg-secondary">Source</span>
            <select
              className="rounded-[10px] border border-border bg-surface px-3 py-2"
              value={form.source}
              onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))}
            >
              {sources.map((item) => (
                <option key={item.source} value={item.source}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit">Save report</Button>
        </form>
      ) : null}

      {reports === null ? (
        <ModuleSkeleton className="mt-4 h-[120px]" />
      ) : reports.length === 0 ? (
        <div className="mt-4 rounded-[16px] border border-border bg-surface px-4 py-6">
          <p className="text-[13px] text-fg-secondary">No saved reports yet.</p>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-[16px] border border-border bg-surface">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-border text-fg-secondary">
              <tr>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Source</th>
                <th className="px-4 py-2 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 font-medium">{row.name}</td>
                  <td className="px-4 py-2 capitalize">{row.source}</td>
                  <td className="px-4 py-2 text-fg-secondary">{row.createdAt.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mt-8 text-[14px] font-semibold text-fg">Exports</h2>
      {exports.length === 0 ? (
        <p className="mt-3 text-[13px] text-fg-secondary">No exports yet. Export a dashboard from a source tab.</p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-[16px] border border-border bg-surface">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-border text-fg-secondary">
              <tr>
                <th className="px-4 py-2 font-medium">File</th>
                <th className="px-4 py-2 font-medium">Source</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {exports.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 font-medium">{row.filename}</td>
                  <td className="px-4 py-2 capitalize">{row.source}</td>
                  <td className="px-4 py-2">{row.status}</td>
                  <td className="px-4 py-2 text-right">
                    {canExport && row.status === 'COMPLETED' ? (
                      <button type="button" className="text-brand" onClick={() => void onDownload(row.id)}>
                        Download
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
