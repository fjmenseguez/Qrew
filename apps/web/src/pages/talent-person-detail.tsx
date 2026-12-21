import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CardSkeleton } from '../components/page-skeleton.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AllocationRecord, HolidayCalendarRecord, MemberRecord, Pagination, TalentRecord } from '@qrew/types';
import { canViewTalentCompensation, FEATURE_KEYS, MODULE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { DataTable } from '../components/data-table.js';
import { emptyGrid, type GridState } from '../lib/grid-query.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function isCurrentAllocation(row: AllocationRecord, today: string) {
  if (row.status !== 'ACTIVE') {
    return false;
  }
  if (row.startDate && row.startDate > today) {
    return false;
  }
  if (row.endDate && row.endDate < today) {
    return false;
  }
  return true;
}

function assignmentLabel(row: AllocationRecord) {
  return row.projectName || row.requestTitle || 'Unassigned';
}

function formatRange(row: AllocationRecord) {
  return row.endDate ? `${row.startDate} → ${row.endDate}` : `${row.startDate} → ongoing`;
}

export function TalentPersonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useSession();
  const features = session?.features ?? [];
  const canSkills = features.includes(FEATURE_KEYS.TALENT_SKILLS);
  const canAssess = features.includes(FEATURE_KEYS.TALENT_ASSESSMENTS);
  const canCareer = features.includes(FEATURE_KEYS.TALENT_CAREER);
  const canPerformance = features.includes(FEATURE_KEYS.TALENT_PERFORMANCE);
  const canCompensation = canViewTalentCompensation(session?.membership.roles);
  const [person, setPerson] = useState<TalentRecord | null>(null);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');
  const [certName, setCertName] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [calendars, setCalendars] = useState<HolidayCalendarRecord[]>([]);

  async function load() {
    if (!id) {
      return;
    }
    try {
      setPerson(await api.getTalent(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load profile.');
    }
  }

  useEffect(() => {
    void load();
    void api
      .members({ pageSize: '100' })
      .then((result) => setMembers(result.data))
      .catch(() => undefined);
    void api
      .listHolidayCalendars()
      .then(setCalendars)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!person) {
      return;
    }
    try {
      const payload: Record<string, unknown> = { ...person };
      if (!canCompensation) {
        delete payload.salaryAmount;
        delete payload.salaryPeriod;
        delete payload.clientBillRate;
      }
      setPerson(await api.updateTalent(person.id, payload));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!person && !error) {
    return <CardSkeleton />;
  }
  if (!person) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/talent/people" className="text-[13px] text-fg-secondary">
        ← People
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">
            {person.firstName} {person.lastName}
          </h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            {person.jobTitle ?? 'No title'} · {person.status}
          </p>
          <p className="mt-1 text-[13px] text-fg-muted">
            Work: {person.email}
            {person.personalEmail ? ` · Personal: ${person.personalEmail}` : ' · Personal: —'}
          </p>
        </div>
        <Button
          variant="danger"
          onClick={() => void api.archiveTalent(person.id).then(() => navigate('/talent/people'))}
        >
          Archive
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <p className="text-[13px] font-semibold text-fg md:col-span-2">Emails</p>
        <label className="text-[12px] text-fg-secondary">
          Work email
          <input
            type="email"
            value={person.email}
            onChange={(event) => setPerson({ ...person, email: event.target.value })}
            className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] text-fg"
          />
        </label>
        <label className="text-[12px] text-fg-secondary">
          Personal / secondary email
          <input
            type="email"
            placeholder="From Humand (personal or secondary)"
            value={person.personalEmail ?? ''}
            onChange={(event) => setPerson({ ...person, personalEmail: event.target.value || null })}
            className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] text-fg"
          />
        </label>
        <input
          placeholder="Job title"
          value={person.jobTitle ?? ''}
          onChange={(event) => setPerson({ ...person, jobTitle: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Department"
          value={person.department ?? ''}
          onChange={(event) => setPerson({ ...person, department: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Seniority"
          value={person.seniority ?? ''}
          onChange={(event) => setPerson({ ...person, seniority: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Location"
          value={person.location ?? ''}
          onChange={(event) => setPerson({ ...person, location: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={person.country ?? ''}
          onChange={(event) => setPerson({ ...person, country: event.target.value || null })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="">Country</option>
          <option value="US">United States</option>
          <option value="AR">Argentina</option>
          <option value="MX">Mexico</option>
          <option value="PE">Peru</option>
        </select>
        <input
          placeholder="Region"
          value={person.region ?? ''}
          onChange={(event) => setPerson({ ...person, region: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Country (PE, AR, MX, US)"
          value={person.country ?? ''}
          onChange={(event) => setPerson({ ...person, country: event.target.value.trim() || null })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Region"
          value={person.region ?? ''}
          onChange={(event) => setPerson({ ...person, region: event.target.value || null })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={person.holidayCalendarId ?? ''}
          onChange={(event) => setPerson({ ...person, holidayCalendarId: event.target.value || null })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="">Holiday calendar (auto from country)</option>
          {calendars.map((calendar) => (
            <option key={calendar.id} value={calendar.id}>
              {calendar.name} ({calendar.memberCountries.join(', ')} → {calendar.countries.join(', ')})
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-[13px] text-fg-secondary">
          <input
            type="checkbox"
            checked={person.timesheetCopyLastWeek}
            onChange={(event) => setPerson({ ...person, timesheetCopyLastWeek: event.target.checked })}
          />
          Friday: offer to copy last week&apos;s timesheet
        </label>
        <select
          value={person.status}
          onChange={(event) => setPerson({ ...person, status: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="ACTIVE">ACTIVE</option>
          <option value="BENCH">BENCH</option>
          <option value="LEAVE">LEAVE</option>
          <option value="TERMINATED">TERMINATED</option>
        </select>
        <select
          value={person.employmentType}
          onChange={(event) => setPerson({ ...person, employmentType: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="FULL_TIME">Full time</option>
          <option value="CONTRACT">Contract</option>
        </select>
        <input
          type="date"
          value={person.hireDate ?? ''}
          onChange={(event) => setPerson({ ...person, hireDate: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <label className="text-[12px] text-fg-secondary">
          Manager
          <select
            value={person.managerUserId ?? ''}
            onChange={(event) =>
              setPerson({ ...person, managerUserId: event.target.value || null })
            }
            className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] text-fg"
          >
            <option value="">No manager assigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.email})
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12px] text-fg-secondary">
          Hours per workday
          <input
            type="number"
            min={1}
            max={24}
            value={person.hoursPerWorkday ?? 8}
            onChange={(event) =>
              setPerson({ ...person, hoursPerWorkday: Number(event.target.value) || 8 })
            }
            className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] text-fg"
          />
        </label>
        {canCompensation ? (
        <>
        <div className="grid grid-cols-3 gap-2 md:col-span-2">
          <label className="col-span-2 text-[12px] text-fg-secondary">
            Client bill rate (/hr)
            <input
              type="number"
              step="0.01"
              min={0}
              placeholder="e.g. 85"
              value={person.clientBillRate ?? ''}
              onChange={(event) =>
                setPerson({
                  ...person,
                  clientBillRate: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] text-fg"
            />
          </label>
          <label className="text-[12px] text-fg-secondary">
            Currency
            <select
              value={person.currency ?? 'USD'}
              onChange={(event) => setPerson({ ...person, currency: event.target.value })}
              className="mt-1 h-10 w-full rounded-[10px] border border-border px-2 text-[14px] text-fg"
            >
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="ARS">ARS</option>
              <option value="MXN">MXN</option>
              <option value="GBP">GBP</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 text-[12px] text-fg-secondary">
            Employee salary
            <input
              type="number"
              step="0.01"
              min={0}
              placeholder="e.g. 5000"
              value={person.salaryAmount ?? ''}
              onChange={(event) =>
                setPerson({
                  ...person,
                  salaryAmount: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] text-fg"
            />
          </label>
          <label className="text-[12px] text-fg-secondary">
            Period
            <select
              value={person.salaryPeriod ?? 'MONTHLY'}
              onChange={(event) =>
                setPerson({
                  ...person,
                  salaryPeriod: event.target.value as 'MONTHLY' | 'HOURLY' | 'WEEKLY',
                })
              }
              className="mt-1 h-10 w-full rounded-[10px] border border-border px-2 text-[14px] text-fg"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="WEEKLY">Weekly</option>
              <option value="HOURLY">Hourly</option>
            </select>
          </label>
        </div>
        </>
        ) : null}
        <textarea
          placeholder="Notes"
          value={person.notes ?? ''}
          onChange={(event) => setPerson({ ...person, notes: event.target.value })}
          className="min-h-20 rounded-[10px] border border-border px-3 py-2 text-[14px] md:col-span-2"
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>

      {canCompensation ? (() => {
        const cap = (person.hoursPerWorkday || 8) * 20;
        const cur = person.currency || 'USD';
        const billRate = person.clientBillRate ?? 0;
        const monthlyBilling = billRate * cap;
        const rawSalary = person.salaryAmount ?? 0;
        const monthlyCost =
          person.salaryPeriod === 'HOURLY'
            ? rawSalary * cap
            : person.salaryPeriod === 'WEEKLY'
              ? rawSalary * 4.3333
              : rawSalary;
        const hourlyCost = cap > 0 ? monthlyCost / cap : 0;
        const monthlyMargin = monthlyBilling - monthlyCost;
        const marginPct = monthlyBilling > 0 ? (monthlyMargin / monthlyBilling) * 100 : 0;

        if (!billRate && !rawSalary) {
          return null;
        }
        return (
          <article className="mt-4 grid gap-4 rounded-[16px] border border-border bg-surface p-5 sm:grid-cols-4">
            <div>
              <p className="text-[12px] text-fg-muted">Monthly billing (est. 20 days, {cap}h)</p>
              <p className="mt-1 text-[18px] font-semibold text-fg">
                {cur} {monthlyBilling.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-fg-muted">Monthly cost</p>
              <p className="mt-1 text-[18px] font-semibold text-fg">
                {cur} {monthlyCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </p>
              <p className="text-[11px] text-fg-muted">
                ≈ {cur} {hourlyCost.toFixed(2)}/hr
              </p>
            </div>
            <div>
              <p className="text-[12px] text-fg-muted">Monthly gross profit</p>
              <p
                className={`mt-1 text-[18px] font-semibold ${
                  monthlyMargin >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                {cur} {monthlyMargin.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-fg-muted">Margin</p>
              <p
                className={`mt-1 text-[18px] font-semibold ${
                  marginPct >= 0 ? 'text-brand' : 'text-danger'
                }`}
              >
                {marginPct.toFixed(1)}%
              </p>
            </div>
          </article>
        );
      })() : null}

      <TalentAllocations person={person} />

      {canSkills ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Skills</div>
          <form
            className="flex gap-2 px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .addTalentSkill(person.id, { name: skillName, level: 'INTERMEDIATE' })
                .then(setPerson)
                .then(() => setSkillName(''))
                .catch((cause) => {
                  setError(cause instanceof ApiClientError ? cause.message : 'Unable to add skill.');
                });
            }}
          >
            <input
              required
              placeholder="Skill name"
              value={skillName}
              onChange={(event) => setSkillName(event.target.value)}
              className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
            />
            <Button type="submit">Add</Button>
          </form>
          {person.skills.length === 0 ? (
            <p className="px-5 pb-5 text-[13px] text-fg-secondary">No skills yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {person.skills.map((skill) => (
                <li key={skill.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-[13px] font-medium">{skill.name}</p>
                    <p className="text-[12px] text-fg-muted">
                      {skill.level}
                      {skill.years != null ? ` · ${skill.years}y` : ''}
                      {skill.verified ? ' · verified' : ''}
                      {skill.latestAssessment?.finalScore
                        ? ` · score ${skill.latestAssessment.finalScore}`
                        : ''}
                    </p>
                    {canAssess ? (
                      <button
                        type="button"
                        className="mt-1 text-[12px] text-brand"
                        onClick={() => {
                          const selfScore = window.prompt('Self score (1-5)');
                          if (!selfScore) {
                            return;
                          }
                          void api
                            .addTalentAssessment(person.id, skill.id, { selfScore: Number(selfScore) })
                            .then(setPerson)
                            .catch((cause) => {
                              setError(
                                cause instanceof ApiClientError ? cause.message : 'Unable to add assessment.',
                              );
                            });
                        }}
                      >
                        Add assessment
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="text-[13px] text-danger"
                    onClick={() => void api.removeTalentSkill(person.id, skill.id).then(setPerson)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Certifications</div>
        <form
          className="flex gap-2 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            void api
              .addCertification(person.id, { name: certName })
              .then(setPerson)
              .then(() => setCertName(''))
              .catch((cause) => {
                setError(cause instanceof ApiClientError ? cause.message : 'Unable to add certification.');
              });
          }}
        >
          <input
            required
            placeholder="Certification name"
            value={certName}
            onChange={(event) => setCertName(event.target.value)}
            className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit">Add</Button>
        </form>
        {person.certifications.length === 0 ? (
          <p className="px-5 pb-5 text-[13px] text-fg-secondary">No certifications yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {person.certifications.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-[13px] font-medium">{row.name}</p>
                  <p className="text-[12px] text-fg-muted">
                    {row.issuer ?? 'No issuer'}
                    {row.expiresAt ? ` · expires ${row.expiresAt}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-[13px] text-danger"
                  onClick={() => void api.archiveCertification(person.id, row.id).then(setPerson)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      {canCareer ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Career</div>
          <form
            className="flex gap-2 px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .addCareerGoal(person.id, { title: goalTitle })
                .then(setPerson)
                .then(() => setGoalTitle(''))
                .catch((cause) => {
                  setError(cause instanceof ApiClientError ? cause.message : 'Unable to add goal.');
                });
            }}
          >
            <input
              required
              placeholder="Development goal"
              value={goalTitle}
              onChange={(event) => setGoalTitle(event.target.value)}
              className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
            />
            <Button type="submit">Add</Button>
          </form>
          {person.careerGoals.length === 0 ? (
            <p className="px-5 pb-5 text-[13px] text-fg-secondary">No career goals yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {person.careerGoals.map((row) => (
                <li key={row.id} className="px-5 py-3">
                  <p className="text-[13px] font-medium">{row.title}</p>
                  <p className="text-[12px] text-fg-muted">{row.status}</p>
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}

      {canPerformance && person.reviews.length > 0 ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Performance</div>
          <ul className="divide-y divide-border">
            {person.reviews.map((row) => (
              <li key={row.id} className="px-5 py-3">
                <Link to={`/talent/cycles/${row.cycleId}`} className="text-[13px] font-medium">
                  {row.cycleName}
                </Link>
                <p className="text-[12px] text-fg-muted">{row.status}</p>
              </li>
            ))}
          </ul>
        </article>
      ) : null}
    </div>
  );
}

function TalentAllocations({ person }: { person: TalentRecord }) {
  const { session } = useSession();
  const canDelivery = session?.modules.includes(MODULE_KEYS.DELIVERY) ?? false;
  const canStaffing = session?.modules.includes(MODULE_KEYS.STAFFING) ?? false;
  const canCompensation = canViewTalentCompensation(session?.membership.roles);
  const [grid, setGrid] = useState<GridState>(emptyGrid());
  const allocations = person.allocations ?? [];
  const today = todayIso();
  const current = allocations.filter((row) => isCurrentAllocation(row, today));
  const history = allocations.filter((row) => !isCurrentAllocation(row, today));

  const filteredHistory = useMemo(() => {
    let rows = history;
    const assignment = grid.columns.assignment?.trim().toLowerCase();
    const status = grid.columns.status?.trim().toLowerCase();
    const dates = grid.columns.dates?.trim().toLowerCase();
    const percent = grid.columns.percent?.trim();
    if (assignment) {
      rows = rows.filter((row) => assignmentLabel(row).toLowerCase().includes(assignment));
    }
    if (status) {
      rows = rows.filter((row) => row.status.toLowerCase().includes(status));
    }
    if (dates) {
      rows = rows.filter((row) => formatRange(row).toLowerCase().includes(dates));
    }
    if (percent) {
      rows = rows.filter((row) => String(row.percent).includes(percent));
    }
    if (grid.sort && grid.order) {
      const dir = grid.order === 'asc' ? 1 : -1;
      rows = [...rows].sort((a, b) => {
        const left =
          grid.sort === 'percent'
            ? a.percent
            : grid.sort === 'status'
              ? a.status
              : grid.sort === 'dates'
                ? a.startDate
                : assignmentLabel(a);
        const right =
          grid.sort === 'percent'
            ? b.percent
            : grid.sort === 'status'
              ? b.status
              : grid.sort === 'dates'
                ? b.startDate
                : assignmentLabel(b);
        if (left < right) {
          return -1 * dir;
        }
        if (left > right) {
          return 1 * dir;
        }
        return 0;
      });
    }
    return rows;
  }, [history, grid]);

  const pagination: Pagination = {
    page: 1,
    pageSize: Math.max(filteredHistory.length, 1),
    total: filteredHistory.length,
    totalPages: 1,
  };

  function assignmentLink(row: AllocationRecord) {
    const label = assignmentLabel(row);
    if (row.projectId && canDelivery) {
      return (
        <Link to={`/delivery/projects/${row.projectId}`} className="font-medium">
          {label}
        </Link>
      );
    }
    if (row.requestId && canStaffing) {
      return (
        <Link to={`/staffing/requests/${row.requestId}`} className="font-medium">
          {label}
        </Link>
      );
    }
    return <span className="font-medium text-fg">{label}</span>;
  }

  return (
    <article className="mt-4 rounded-[16px] border border-border bg-surface">
      <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Allocations</div>
      <div className="border-b border-border px-5 py-4">
        <p className="text-[12px] font-medium text-fg-muted">Current</p>
        {current.length === 0 ? (
          <p className="mt-2 text-[13px] text-fg-secondary">No active allocation.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border rounded-[10px] border border-border">
            {current.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  {assignmentLink(row)}
                  <p className="text-[12px] text-fg-muted">{formatRange(row)}</p>
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-medium text-fg">{row.percent}%</p>
                  {canCompensation && row.billingRate != null ? (
                    <p className="text-[12px] text-fg-muted">Bill {row.billingRate}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="px-5 py-3 text-[12px] font-medium text-fg-muted">History</div>
      <DataTable
        columns={[
          {
            key: 'assignment',
            header: 'Assignment',
            render: (row) => assignmentLink(row),
          },
          {
            key: 'percent',
            header: '%',
            render: (row) => row.percent,
          },
          {
            key: 'dates',
            header: 'Dates',
            render: (row) => <span className="text-fg-secondary">{formatRange(row)}</span>,
          },
          {
            key: 'status',
            header: 'Status',
            render: (row) => <span className="text-fg-muted">{row.status}</span>,
          },
        ]}
        rows={filteredHistory}
        loading={false}
        pagination={pagination}
        grid={grid}
        noun="allocations"
        empty="No previous allocations."
        rowKey={(row) => row.id}
        onGridChange={setGrid}
      />
    </article>
  );
}
