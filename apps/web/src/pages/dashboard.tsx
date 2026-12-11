import { useEffect, useState } from 'react';
import type {
  AnalyticsSnapshot,
  AutomationSnapshot,
  DeliverySnapshot,
  FinanceSnapshot,
  ForecastRecord,
  HealthPayload,
  StaffingSnapshot,
  TalentSnapshot,
  TimesheetSnapshot,
} from '@qrew/types';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';
import { healthLabel, healthTone } from '../lib/health.js';
import { useSession } from '../lib/session.js';

const metrics: Array<{ key: keyof HealthPayload['services']; label: string }> = [
  { key: 'api', label: 'API' },
  { key: 'database', label: 'Postgres' },
  { key: 'redis', label: 'Redis' },
  { key: 'worker', label: 'Worker' },
];

export function DashboardPage() {
  const { session } = useSession();
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [forecast, setForecast] = useState<ForecastRecord | null>(null);
  const [talent, setTalent] = useState<TalentSnapshot | null>(null);
  const [staffing, setStaffing] = useState<StaffingSnapshot | null>(null);
  const [delivery, setDelivery] = useState<DeliverySnapshot | null>(null);
  const [timesheets, setTimesheets] = useState<TimesheetSnapshot | null>(null);
  const [finance, setFinance] = useState<FinanceSnapshot | null>(null);
  const [automation, setAutomation] = useState<AutomationSnapshot | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canSeeCrm = session?.modules.includes(MODULE_KEYS.CRM) ?? false;
  const canSeeTalent = session?.modules.includes(MODULE_KEYS.TALENT) ?? false;
  const canSeeStaffing = session?.modules.includes(MODULE_KEYS.STAFFING) ?? false;
  const canSeeDelivery = session?.modules.includes(MODULE_KEYS.DELIVERY) ?? false;
  const canSeeTimesheets = session?.modules.includes(MODULE_KEYS.TIMESHEETS) ?? false;
  const canSeeFinance = session?.modules.includes(MODULE_KEYS.FINANCE) ?? false;
  const canSeeAutomation = session?.modules.includes(MODULE_KEYS.AUTOMATION) ?? false;
  const canSeeAnalytics = session?.modules.includes(MODULE_KEYS.ANALYTICS) ?? false;
  const canSeeAmount = session?.permissions.includes(PERMISSIONS.FORECAST_SENSITIVE) ?? false;

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((payload) => {
        if (!cancelled) {
          setHealth(payload);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof ApiClientError
              ? cause.message
              : 'The API is not reachable. Start apps with pnpm dev.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    if (canSeeCrm) {
      api
        .forecast()
        .then((payload) => {
          if (!cancelled) {
            setForecast(payload);
          }
        })
        .catch(() => undefined);
    }
    if (canSeeTalent) {
      api
        .talentSnapshot()
        .then((payload) => {
          if (!cancelled) {
            setTalent(payload);
          }
        })
        .catch(() => undefined);
    }
    if (canSeeStaffing) {
      api
        .staffingSnapshot()
        .then((payload) => {
          if (!cancelled) {
            setStaffing(payload);
          }
        })
        .catch(() => undefined);
    }
    if (canSeeDelivery) {
      api.deliverySnapshot().then((payload) => {
        if (!cancelled) {
          setDelivery(payload);
        }
      }).catch(() => undefined);
    }
    if (canSeeTimesheets) {
      api.timesheetSnapshot().then((payload) => {
        if (!cancelled) {
          setTimesheets(payload);
        }
      }).catch(() => undefined);
    }
    if (canSeeFinance) {
      api.financeSnapshot().then((payload) => {
        if (!cancelled) {
          setFinance(payload);
        }
      }).catch(() => undefined);
    }
    if (canSeeAutomation) {
      api.automationSnapshot().then((payload) => {
        if (!cancelled) {
          setAutomation(payload);
        }
      }).catch(() => undefined);
    }
    if (canSeeAnalytics) {
      api.analyticsSnapshot().then((payload) => {
        if (!cancelled) {
          setAnalytics(payload);
        }
      }).catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [canSeeCrm, canSeeTalent, canSeeStaffing, canSeeDelivery, canSeeTimesheets, canSeeFinance, canSeeAutomation, canSeeAnalytics]);

  const firstName = session?.user.name.split(' ')[0] ?? 'there';

  return (
    <section>
      <p className="text-[13px] text-fg-secondary">Welcome back</p>
      <div className="mt-1">
        <h1 className="text-[24px] font-semibold leading-none text-brand">{firstName}</h1>
        <p className="mt-2 max-w-2xl text-[13px] text-fg-secondary">
          {session?.organization.name} — {session?.modules.join(', ')}
        </p>
      </div>

      <h2 className="mt-8 text-[14px] font-semibold text-fg">Foundation status</h2>

      {loading ? (
        <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metrics.map((metric) => (
            <div
              key={metric.key}
              className="h-[92px] animate-pulse rounded-[16px] border border-border bg-surface"
            />
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="mt-3 rounded-[16px] border border-border bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      ) : null}

      {health ? (
        <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metrics.map((metric) => {
            const status = health.services[metric.key];
            return (
              <article
                key={metric.key}
                className="rounded-[16px] border border-border bg-surface px-4 py-3"
              >
                <p className="text-[12px] text-fg-secondary">{metric.label}</p>
                <p className={`mt-2 text-[28px] font-semibold leading-none ${healthTone(status)}`}>
                  {healthLabel(status)}
                </p>
              </article>
            );
          })}
        </div>
      ) : null}

      {forecast ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">CRM snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Open deals</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{forecast.openCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Pipeline</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-brand">
                {canSeeAmount && forecast.pipelineValue != null
                  ? forecast.pipelineValue.toLocaleString()
                  : 'Restricted'}
              </p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Win rate</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-success">
                {forecast.winRate == null ? '—' : `${forecast.winRate}%`}
              </p>
            </article>
          </div>
        </>
      ) : null}

      {talent ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Talent snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">People</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{talent.peopleCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Active</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-success">{talent.activeCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Bench</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-brand">{talent.benchCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Certs expiring</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-purple">
                {talent.expiringCertifications}
              </p>
            </article>
          </div>
        </>
      ) : null}
      {staffing ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Staffing snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Open requests</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{staffing.openRequests}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Allocations</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-brand">{staffing.activeAllocations}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Bench</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-purple">{staffing.benchCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Available</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-success">{staffing.availableCount}</p>
            </article>
          </div>
        </>
      ) : null}
      {delivery ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Delivery snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Active projects</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{delivery.activeProjects}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">At risk</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-danger">{delivery.atRiskProjects}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Overdue milestones</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-purple">{delivery.overdueMilestones}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Team members</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-success">{delivery.teamMembers}</p>
            </article>
          </div>
        </>
      ) : null}
      {timesheets ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Timesheet snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Draft</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-fg">{timesheets.draftCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Submitted</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{timesheets.submittedCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Approved</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-success">{timesheets.approvedCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Rejected</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-danger">{timesheets.rejectedCount}</p>
            </article>
          </div>
        </>
      ) : null}
      {finance ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Finance snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Rates</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{finance.rateCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Margin</p>
              <p className="mt-2 text-[22px] font-semibold leading-none text-success">
                {finance.marginCents == null ? 'Restricted' : (finance.marginCents / 100).toLocaleString()}
              </p>
            </article>
          </div>
        </>
      ) : null}
      {automation ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Automation snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Workflows</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-brand">{automation.enabledCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Failed runs</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-danger">{automation.failedCount}</p>
            </article>
          </div>
        </>
      ) : null}
      {analytics ? (
        <>
          <h2 className="mt-8 text-[14px] font-semibold text-fg">Analytics snapshot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Dashboards</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-info">{analytics.availableSources.length}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Saved reports</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-brand">{analytics.savedReportCount}</p>
            </article>
            <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
              <p className="text-[12px] text-fg-secondary">Exports</p>
              <p className="mt-2 text-[28px] font-semibold leading-none text-purple">{analytics.exportCount}</p>
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
