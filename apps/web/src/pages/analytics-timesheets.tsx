import { useEffect, useState } from 'react';
import type { TimesheetHoursReport } from '@qrew/types';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function money(value: number | null) {
  if (value == null) {
    return 'Restricted';
  }
  return value.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

export function AnalyticsTimesheetsPage() {
  const { session } = useSession();
  const canRead =
    (session?.modules.includes(MODULE_KEYS.TIMESHEETS) ?? false) &&
    (session?.permissions.includes(PERMISSIONS.TIMESHEETS_READ) ?? false);
  const [month, setMonth] = useState(currentMonth);
  const [report, setReport] = useState<TimesheetHoursReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(target = month) {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setReport(await api.timesheetHoursReport(target));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load hours report.');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead, month]);

  if (!canRead) {
    return (
      <section>
        <h1 className="text-[22px] font-semibold text-fg">Timesheet hours</h1>
        <p className="mt-3 text-[13px] text-fg-secondary">You need timesheet read access to open this report.</p>
      </section>
    );
  }

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Timesheet hours</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Hours by account and item, people who have not loaded time, and billable amount from each
            person&apos;s project / task bill rate.
          </p>
        </div>
        <label className="text-[12px] text-fg-secondary">
          Month
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value || currentMonth())}
            className="mt-1 h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
        </label>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {loading ? <div className="mt-4 h-24 animate-pulse rounded-[16px] border border-border bg-surface" /> : null}
      {report && !loading ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-5">
            <Metric label="Hours loaded" value={`${report.totals.hours}h`} tone="text-fg" />
            <Metric label="Billable hours" value={`${report.totals.billableHours}h`} tone="text-info" />
            <Metric label="Amount to bill" value={money(report.totals.billAmount)} tone="text-success" />
            <Metric label="People with hours" value={String(report.totals.peopleLogged)} tone="text-brand" />
            <Metric label="Missing / allocated empty" value={`${report.totals.peopleMissing} / ${report.totals.allocatedWithoutHours}`} tone="text-danger" />
          </div>

          <ReportTable
            title="Hours by account"
            empty="No hours loaded against accounts this month."
            columns={['Account', 'Hours', 'Billable', 'Amount']}
            rows={report.accounts.map((row) => [
              row.accountName,
              `${row.hours}h`,
              `${row.billableHours}h`,
              money(row.billAmount),
            ])}
          />
          <ReportTable
            title="Hours by item"
            empty="No timesheet items this month."
            columns={['Item', 'Hours', 'Billable', 'Amount']}
            rows={report.items.map((row) => [
              row.item,
              `${row.hours}h`,
              `${row.billableHours}h`,
              money(row.billAmount),
            ])}
          />
          <ReportTable
            title="People"
            empty="No active talent profiles."
            columns={['Person', 'Hours', 'Billable', 'Amount', 'Status']}
            rows={report.people.map((row) => [
              row.name,
              `${row.hours}h`,
              `${row.billableHours}h`,
              money(row.billAmount),
              !row.logged
                ? 'No hours loaded'
                : row.allocatedWithoutHours.length
                  ? `Loaded · missing ${row.allocatedWithoutHours.join(', ')}`
                  : 'Loaded',
            ])}
          />
        </>
      ) : null}
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
      <p className="text-[12px] text-fg-secondary">{label}</p>
      <p className={`mt-2 text-[22px] font-semibold leading-none ${tone}`}>{value}</p>
    </article>
  );
}

function ReportTable({
  title,
  empty,
  columns,
  rows,
}: {
  title: string;
  empty: string;
  columns: string[];
  rows: string[][];
}) {
  return (
    <article className="mt-4 rounded-[16px] border border-border bg-surface">
      <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">{title}</div>
      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">{empty}</p>
      ) : (
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="text-[12px] font-medium text-fg-secondary">
              {columns.map((column) => (
                <th key={column} className="px-5 py-2">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${title}-${index}`} className="border-t border-border">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className={`px-5 py-3 ${cellIndex === 0 ? 'font-medium text-fg' : 'text-fg-secondary'}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </article>
  );
}
