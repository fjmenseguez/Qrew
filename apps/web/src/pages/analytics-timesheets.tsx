import { useEffect, useState, type ReactNode } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import { ChevronRight } from 'lucide-react';
import type {
  TimesheetHoursAccountRow,
  TimesheetHoursItemRow,
  TimesheetHoursPersonRow,
  TimesheetHoursReport,
  TimesheetHoursReportRow,
} from '@qrew/types';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import {
  downloadExcel,
  downloadPdf,
  flattenAccounts,
  flattenItems,
  flattenPeople,
  moneyLabel,
  type ExportTable,
} from '../lib/hours-report-export.js';
import { useSession } from '../lib/session.js';

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function useOpenKeys() {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  function toggle(key: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }
  return { open, toggle };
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

  const loaded = report?.people.filter((row) => row.logged) ?? [];
  const missing = report?.people.filter((row) => !row.logged) ?? [];
  const allocated = report?.people.filter((row) => row.allocatedGaps.length > 0) ?? [];
  const fileBase = `timesheet-hours-${report?.month ?? month}`;

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Timesheet hours</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Expand each report for account, item, and people drill-down. Export Excel or PDF per section.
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
      {loading ? <div className="mt-4"><ModuleSkeleton className="h-24" /></div> : null}
      {report && !loading ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-5">
            <Metric label="Hours loaded" value={`${report.totals.hours}h`} tone="text-fg" />
            <Metric label="Billable hours" value={`${report.totals.billableHours}h`} tone="text-info" />
            <Metric label="Amount to bill" value={moneyLabel(report.totals.billAmount)} tone="text-success" />
            <Metric label="People with hours" value={String(report.totals.peopleLogged)} tone="text-brand" />
            <Metric
              label="Missing / allocated empty"
              value={`${report.totals.peopleMissing} / ${report.totals.allocatedWithoutHours}`}
              tone="text-danger"
            />
          </div>

          <AccountReport
            rows={report.accounts}
            table={flattenAccounts(report.accounts)}
            filename={`${fileBase}-accounts`}
          />
          <ItemReport rows={report.items} table={flattenItems(report.items)} filename={`${fileBase}-items`} />
          <PersonReport
            title="Who loaded hours"
            empty="Nobody loaded hours this month."
            rows={loaded}
            table={flattenPeople(loaded, 'Who loaded hours', 'loaded')}
            filename={`${fileBase}-loaded`}
          />
          <PersonReport
            title="Who has not loaded"
            empty="Everyone with an active profile loaded hours."
            rows={missing}
            table={flattenPeople(missing, 'Who has not loaded', 'missing')}
            filename={`${fileBase}-missing`}
          />
          <AllocatedReport
            rows={allocated}
            table={flattenPeople(allocated, 'Allocated without hours', 'allocated')}
            filename={`${fileBase}-allocated`}
          />
          {report.includeAmounts ? (
            <AccountReport
              title="Bill amounts"
              empty="No billable hours this month."
              rows={report.accounts}
              table={{ ...flattenAccounts(report.accounts), title: 'Bill amounts' }}
              filename={`${fileBase}-amounts`}
            />
          ) : null}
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

function ReportSection({
  title,
  empty,
  count,
  children,
  table,
  filename,
}: {
  title: string;
  empty: string;
  count: number;
  children: ReactNode;
  table: ExportTable;
  filename: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <article className="mt-4 rounded-[16px] border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[14px] font-semibold text-fg hover:bg-muted"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <ChevronRight className={`h-4 w-4 shrink-0 text-fg-muted transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
          {title}
        </button>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => downloadExcel(filename, table)}>
            Excel
          </Button>
          <Button variant="secondary" onClick={() => downloadPdf(`${filename}.pdf`, table)}>
            PDF
          </Button>
        </div>
      </div>
      {open ? (
        count === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">{empty}</p>
        ) : (
          children
        )
      ) : null}
    </article>
  );
}

function MetricHead() {
  return (
    <thead>
      <tr className="text-[12px] font-medium text-fg-secondary">
        <th className="px-5 py-2">Name</th>
        <th className="px-5 py-2">Hours</th>
        <th className="px-5 py-2">Billable</th>
        <th className="px-5 py-2">Amount</th>
      </tr>
    </thead>
  );
}

function MetricCells({ row }: { row: TimesheetHoursReportRow }) {
  return (
    <>
      <td className="px-5 py-2.5 text-fg-secondary">{row.hours}h</td>
      <td className="px-5 py-2.5 text-fg-secondary">{row.billableHours}h</td>
      <td className="px-5 py-2.5 text-fg-secondary">{moneyLabel(row.billAmount)}</td>
    </>
  );
}

function AccountReport({
  title = 'Hours by account',
  empty = 'No hours loaded against accounts this month.',
  rows,
  table,
  filename,
}: {
  title?: string;
  empty?: string;
  rows: TimesheetHoursAccountRow[];
  table: ExportTable;
  filename: string;
}) {
  const { open, toggle } = useOpenKeys();
  return (
    <ReportSection title={title} empty={empty} count={rows.length} table={table} filename={filename}>
      <table className="w-full text-left text-[13px]">
        <MetricHead />
        <tbody>
          {rows.map((account) => {
            const accountKey = account.accountId ?? account.accountName;
            const accountOpen = open.has(accountKey);
            return (
              <NestedBlock key={accountKey}>
                <TreeRow
                  indent={0}
                  expandable={account.items.length > 0}
                  open={accountOpen}
                  label={account.accountName}
                  row={account}
                  onToggle={() => toggle(accountKey)}
                />
                {accountOpen
                  ? account.items.map((item) => {
                      const itemKey = `${accountKey}:${item.item}`;
                      const itemOpen = open.has(itemKey);
                      return (
                        <NestedBlock key={itemKey}>
                          <TreeRow
                            indent={1}
                            expandable={item.people.length > 0}
                            open={itemOpen}
                            label={item.item}
                            row={item}
                            onToggle={() => toggle(itemKey)}
                          />
                          {itemOpen
                            ? item.people.map((person) => (
                                <TreeRow
                                  key={`${itemKey}:${person.talentProfileId}`}
                                  indent={2}
                                  expandable={false}
                                  open={false}
                                  label={person.name}
                                  row={person}
                                  onToggle={() => undefined}
                                />
                              ))
                            : null}
                        </NestedBlock>
                      );
                    })
                  : null}
              </NestedBlock>
            );
          })}
        </tbody>
      </table>
    </ReportSection>
  );
}

function ItemReport({
  rows,
  table,
  filename,
}: {
  rows: TimesheetHoursItemRow[];
  table: ExportTable;
  filename: string;
}) {
  const { open, toggle } = useOpenKeys();
  return (
    <ReportSection title="Hours by item" empty="No timesheet items this month." count={rows.length} table={table} filename={filename}>
      <table className="w-full text-left text-[13px]">
        <MetricHead />
        <tbody>
          {rows.map((item) => {
            const itemOpen = open.has(item.item);
            return (
              <NestedBlock key={item.item}>
                <TreeRow
                  indent={0}
                  expandable={item.accounts.length > 0}
                  open={itemOpen}
                  label={item.item}
                  row={item}
                  onToggle={() => toggle(item.item)}
                />
                {itemOpen
                  ? item.accounts.map((account) => {
                      const accountKey = `${item.item}:${account.accountId ?? account.accountName}`;
                      const accountOpen = open.has(accountKey);
                      return (
                        <NestedBlock key={accountKey}>
                          <TreeRow
                            indent={1}
                            expandable={account.people.length > 0}
                            open={accountOpen}
                            label={account.accountName}
                            row={account}
                            onToggle={() => toggle(accountKey)}
                          />
                          {accountOpen
                            ? account.people.map((person) => (
                                <TreeRow
                                  key={`${accountKey}:${person.talentProfileId}`}
                                  indent={2}
                                  expandable={false}
                                  open={false}
                                  label={person.name}
                                  row={person}
                                  onToggle={() => undefined}
                                />
                              ))
                            : null}
                        </NestedBlock>
                      );
                    })
                  : null}
              </NestedBlock>
            );
          })}
        </tbody>
      </table>
    </ReportSection>
  );
}

function PersonReport({
  title,
  empty,
  rows,
  table,
  filename,
}: {
  title: string;
  empty: string;
  rows: TimesheetHoursPersonRow[];
  table: ExportTable;
  filename: string;
}) {
  const { open, toggle } = useOpenKeys();
  return (
    <ReportSection title={title} empty={empty} count={rows.length} table={table} filename={filename}>
      <table className="w-full text-left text-[13px]">
        <MetricHead />
        <tbody>
          {rows.map((person) => {
            const personOpen = open.has(person.talentProfileId);
            return (
              <NestedBlock key={person.talentProfileId}>
                <TreeRow
                  indent={0}
                  expandable={person.accounts.length > 0}
                  open={personOpen}
                  label={person.name}
                  row={person}
                  onToggle={() => toggle(person.talentProfileId)}
                />
                {personOpen
                  ? person.accounts.map((account) => {
                      const accountKey = `${person.talentProfileId}:${account.accountId ?? account.accountName}`;
                      const accountOpen = open.has(accountKey);
                      return (
                        <NestedBlock key={accountKey}>
                          <TreeRow
                            indent={1}
                            expandable={account.items.length > 0}
                            open={accountOpen}
                            label={account.accountName}
                            row={account}
                            onToggle={() => toggle(accountKey)}
                          />
                          {accountOpen
                            ? account.items.map((item) => (
                                <TreeRow
                                  key={`${accountKey}:${item.item}`}
                                  indent={2}
                                  expandable={false}
                                  open={false}
                                  label={item.item}
                                  row={item}
                                  onToggle={() => undefined}
                                />
                              ))
                            : null}
                        </NestedBlock>
                      );
                    })
                  : null}
              </NestedBlock>
            );
          })}
        </tbody>
      </table>
    </ReportSection>
  );
}

function AllocatedReport({
  rows,
  table,
  filename,
}: {
  rows: TimesheetHoursPersonRow[];
  table: ExportTable;
  filename: string;
}) {
  const { open, toggle } = useOpenKeys();
  return (
    <ReportSection
      title="Allocated without hours"
      empty="No allocated accounts are missing hours this month."
      count={rows.length}
      table={table}
      filename={filename}
    >
      <table className="w-full text-left text-[13px]">
        <MetricHead />
        <tbody>
          {rows.map((person) => {
            const personOpen = open.has(person.talentProfileId);
            return (
              <NestedBlock key={person.talentProfileId}>
                <TreeRow
                  indent={0}
                  expandable={person.allocatedGaps.length > 0}
                  open={personOpen}
                  label={person.name}
                  row={person}
                  onToggle={() => toggle(person.talentProfileId)}
                />
                {personOpen
                  ? person.allocatedGaps.map((gap) => (
                      <TreeRow
                        key={`${person.talentProfileId}:${gap.accountId}`}
                        indent={1}
                        expandable={false}
                        open={false}
                        label={gap.accountName}
                        row={{ hours: 0, billableHours: 0, billAmount: person.billAmount }}
                        onToggle={() => undefined}
                      />
                    ))
                  : null}
              </NestedBlock>
            );
          })}
        </tbody>
      </table>
    </ReportSection>
  );
}

function NestedBlock({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function TreeRow({
  indent,
  expandable,
  open,
  label,
  row,
  onToggle,
}: {
  indent: number;
  expandable: boolean;
  open: boolean;
  label: string;
  row: TimesheetHoursReportRow;
  onToggle: () => void;
}) {
  const padding = indent === 0 ? 'pl-5' : indent === 1 ? 'pl-10' : 'pl-16';
  const well = indent > 0 ? 'bg-muted' : '';
  return (
    <tr className={`border-t border-border ${well}`}>
      <td className={`${padding} py-2.5`}>
        {expandable ? (
          <button
            type="button"
            className="flex items-center gap-2 font-medium text-fg"
            aria-expanded={open}
            onClick={onToggle}
          >
            <ChevronRight className={`h-3.5 w-3.5 text-fg-muted transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
            {label}
          </button>
        ) : (
          <span className="font-medium text-fg">{label}</span>
        )}
      </td>
      <MetricCells row={row} />
    </tr>
  );
}
