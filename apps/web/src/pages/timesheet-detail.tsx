import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  TimesheetMonthGrid,
  TimesheetMonthSummary,
  TimesheetProjectOption,
  TimesheetQuickWeekResult,
  TimesheetRecord,
} from '@qrew/types';
import { FEATURE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GENERAL_KEY = '__general__';
const HOLIDAY_ROW = '__holiday__';
const BASIC_PREFIX = 'basic:';
const TASK_SEP = '::task::';
const REGULAR_TASK = '1.Regular';

function parseProjectRowKey(rowKey: string): { projectId: string; taskName: string | null } {
  const idx = rowKey.indexOf(TASK_SEP);
  if (idx >= 0) {
    return { projectId: rowKey.slice(0, idx), taskName: rowKey.slice(idx + TASK_SEP.length) };
  }
  return { projectId: rowKey, taskName: null };
}

function defaultTaskName(project?: TimesheetProjectOption | null): string {
  const tasks = project?.tasks ?? [];
  const regular = tasks.find((task) => /regular/i.test(task.name));
  return regular?.name ?? tasks[0]?.name ?? REGULAR_TASK;
}

function projectTaskRowKey(projectId: string, taskName: string): string {
  return `${projectId}${TASK_SEP}${taskName}`;
}

function looksLikeProjectLabel(description: string, project?: TimesheetProjectOption | null): boolean {
  if (!project) {
    return false;
  }
  const trimmed = description.trim();
  if (trimmed === project.name) {
    return true;
  }
  if (project.accountName && trimmed.startsWith(`${project.accountName} · ${project.name}`)) {
    return true;
  }
  return trimmed.startsWith(`${project.name} (`);
}

function entryRowKey(
  entry: { projectId: string | null; description: string | null; locked?: boolean },
  basicItems: string[],
  projects: TimesheetProjectOption[],
): string {
  if (entry.locked) {
    return HOLIDAY_ROW;
  }
  if (entry.projectId) {
    const project = projects.find((item) => item.id === entry.projectId);
    const regular = defaultTaskName(project);
    const description = entry.description?.trim() ?? '';
    if (!description || description === regular || looksLikeProjectLabel(description, project)) {
      return projectTaskRowKey(entry.projectId, regular);
    }
    return projectTaskRowKey(entry.projectId, description);
  }
  if (entry.description && basicItems.includes(entry.description)) {
    return `${BASIC_PREFIX}${entry.description}`;
  }
  return GENERAL_KEY;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function startOfWeekIso(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(isoDate, diff);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftMonth(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) {
    return isoDate;
  }
  const next = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next.toISOString().slice(0, 10);
}

function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

function ModuleSkeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-[16px] border border-border bg-surface ${className}`} />;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) {
    return ym;
  }
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function TimesheetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useSession();
  const canApprove =
    (session?.permissions.includes(PERMISSIONS.TIMESHEETS_APPROVE) ?? false) &&
    (session?.features.includes(FEATURE_KEYS.TIMESHEETS_APPROVAL) ?? false);
  const canAdminEdit =
    (session?.permissions.includes(PERMISSIONS.TIMESHEETS_APPROVE) ?? false) &&
    (session?.permissions.includes(PERMISSIONS.TIMESHEETS_WRITE) ?? false);
  const [sheet, setSheet] = useState<TimesheetRecord | null>(null);
  const [monthSummary, setMonthSummary] = useState<TimesheetMonthSummary | null>(null);
  const [monthGrid, setMonthGrid] = useState<TimesheetMonthGrid | null>(null);
  const [projects, setProjects] = useState<TimesheetProjectOption[]>([]);
  const [basicItems, setBasicItems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickSkipped, setQuickSkipped] = useState<TimesheetQuickWeekResult['skipped']>([]);
  const [switchingWeek, setSwitchingWeek] = useState(false);
  const [runningAction, setRunningAction] = useState(false);
  const [sheetLoading, setSheetLoading] = useState(true);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [monthLoading, setMonthLoading] = useState(false);
  const [monthStale, setMonthStale] = useState(true);
  const [submitPrompt, setSubmitPrompt] = useState(false);

  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('week');
  const [selectedDay, setSelectedDay] = useState<string>('');
  const [extraRows, setExtraRows] = useState<string[]>([]);
  const [dismissedRowKeys, setDismissedRowKeys] = useState<string[]>([]);
  const [addProjectId, setAddProjectId] = useState<string>('');
  const [addTaskName, setAddTaskName] = useState<string>('');
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [cellDrafts, setCellDrafts] = useState<Record<string, string>>({});

  const [dayForm, setDayForm] = useState({ projectId: '', hours: '8', description: '' });
  const [copyLastWeek, setCopyLastWeek] = useState(false);

  async function loadMonth(nextSheet: TimesheetRecord, ym: string) {
    setMonthLoading(true);
    try {
      const view = await api.getTimesheetMonthView(nextSheet.talentProfileId, ym);
      setMonthSummary(view.summary);
      setMonthGrid(view.grid);
      setMonthStale(false);
    } catch {
      setMonthSummary(null);
      setMonthGrid(null);
    } finally {
      setMonthStale(false);
      setMonthLoading(false);
    }
  }

  function markMonthStale() {
    setMonthStale(true);
  }

  async function load() {
    if (!id) {
      return;
    }
    setSheetLoading(true);
    setOptionsLoading(true);
    setMonthSummary(null);
    setMonthGrid(null);
    setMonthStale(true);
    try {
      const loaded = await api.getTimesheet(id);
      setSheet(loaded);
      setSelectedDay((prev) =>
        prev && prev >= loaded.periodStart && prev <= loaded.periodEnd ? prev : loaded.periodStart,
      );
      setCellDrafts({});
      setError(null);
      setSheetLoading(false);
      const opts = await api.getTimesheetOptions(loaded.talentProfileId, loaded.periodStart);
      setProjects(opts.projects);
      setBasicItems(opts.basicItems);
      setCopyLastWeek(opts.copyLastWeek);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load timesheet.');
    } finally {
      setSheetLoading(false);
      setOptionsLoading(false);
    }
  }

  useEffect(() => {
    setExtraRows([]);
    setDismissedRowKeys([]);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (viewMode !== 'month' || !sheet || monthLoading) {
      return;
    }
    const ym = (selectedDay || sheet.periodStart).slice(0, 7);
    if (monthGrid?.month === ym && monthSummary?.month === ym && !monthStale) {
      return;
    }
    void loadMonth(sheet, ym);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, sheet?.id, selectedDay, monthStale]);

  const weekDays = useMemo(() => {
    if (!sheet) {
      return [];
    }
    return DAY_LABELS.map((label, index) => {
      const date = addDays(sheet.periodStart, index);
      return { label, date, dayNum: date.slice(8, 10) };
    });
  }, [sheet]);

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      const clientPrefix = p.accountName ? `${p.accountName} · ` : '';
      const pctSuffix = p.allocationPercent != null ? ` (${p.allocationPercent}%)` : '';
      map.set(p.id, `${clientPrefix}${p.name}${pctSuffix}`);
    }
    return map;
  }, [projects]);

  const rowKeys = useMemo(() => {
    const keys = new Set<string>();
    const dismissed = new Set(dismissedRowKeys);
    if (sheet?.entries.some((entry) => entry.locked)) {
      keys.add(HOLIDAY_ROW);
    }
    for (const project of projects) {
      const key = projectTaskRowKey(project.id, defaultTaskName(project));
      if (!dismissed.has(key)) {
        keys.add(key);
      }
    }
    if (sheet) {
      for (const entry of sheet.entries) {
        const key = entryRowKey(entry, basicItems, projects);
        if (!dismissed.has(key)) {
          keys.add(key);
        }
      }
    }
    for (const key of extraRows) {
      keys.add(key);
    }
    if (keys.size === 0) {
      keys.add(basicItems[0] ? `${BASIC_PREFIX}${basicItems[0]}` : GENERAL_KEY);
    }
    return Array.from(keys);
  }, [sheet, extraRows, dismissedRowKeys, projects, basicItems]);

  async function goToWeek(targetPeriodStart: string) {
    if (!sheet || switchingWeek) {
      return;
    }
    if (targetPeriodStart === sheet.periodStart) {
      return;
    }
    setSwitchingWeek(true);
    setError(null);
    try {
      const opened = await api.openMyTimesheetWeek(targetPeriodStart, sheet.talentProfileId);
      navigate(`/timesheets/${opened.id}`);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to switch week.');
    } finally {
      setSwitchingWeek(false);
    }
  }

  function applyDateSelection(isoDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || !sheet) {
      return;
    }
    setSelectedDay(isoDate);
    if (viewMode === 'month') {
      setMonthStale(true);
    }
    void goToWeek(startOfWeekIso(isoDate));
  }

  async function commitCell(rowKey: string, workDate: string, rawHours: string) {
    if (!sheet) {
      return;
    }
    if (rowKey === HOLIDAY_ROW) {
      return;
    }
    const cellId = `${rowKey}:${workDate}`;
    const trimmed = rawHours.trim();
    const parsedHours = trimmed === '' ? 0 : Number(trimmed);
    if (Number.isNaN(parsedHours) || parsedHours < 0 || parsedHours > 12) {
      setError('Hours must be between 0 and 12.');
      return;
    }
    const targetMinutes = Math.round(parsedHours * 60);
    const matchingEntries = sheet.entries.filter(
      (e) => entryRowKey(e, basicItems, projects) === rowKey && e.workDate === workDate,
    );
    const currentMinutes = matchingEntries.reduce((sum, e) => sum + e.minutes, 0);
    if (targetMinutes === currentMinutes) {
      setCellDrafts((prev) => {
        const next = { ...prev };
        delete next[cellId];
        return next;
      });
      return;
    }

    setSavingCell(cellId);
    setError(null);
    try {
      const isBasic = rowKey.startsWith(BASIC_PREFIX);
      const parsed = !isBasic && rowKey !== GENERAL_KEY ? parseProjectRowKey(rowKey) : null;
      const project = parsed ? projects.find((item) => item.id === parsed.projectId) : undefined;
      const description = isBasic
        ? rowKey.slice(BASIC_PREFIX.length)
        : rowKey === GENERAL_KEY
          ? 'General work'
          : (parsed?.taskName ?? defaultTaskName(project));
      const updated = await api.replaceTimesheetHours(sheet.id, {
        workDate,
        minutes: targetMinutes,
        description,
        entryIds: matchingEntries.map((entry) => entry.id),
        ...(parsed ? { projectId: parsed.projectId } : {}),
      });
      setSheet(updated);
      setCellDrafts((prev) => {
        const next = { ...prev };
        delete next[cellId];
        return next;
      });
      markMonthStale();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save hours.');
    } finally {
      setSavingCell(null);
    }
  }

  async function onDeleteRow(rowKey: string) {
    if (!sheet || !editable || rowKey === HOLIDAY_ROW) return;
    setError(null);
    try {
      const matchingEntries = sheet.entries.filter((e) => entryRowKey(e, basicItems, projects) === rowKey);
      const updated = await api.removeTimesheetEntries(
        sheet.id,
        matchingEntries.map((entry) => entry.id),
      );
      setSheet(updated);
      setExtraRows((prev) => prev.filter((k) => k !== rowKey));
      setDismissedRowKeys((prev) => (prev.includes(rowKey) ? prev : [...prev, rowKey]));
      setCellDrafts((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          if (k.startsWith(`${rowKey}:`)) delete next[k];
        }
        return next;
      });
      markMonthStale();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to delete row.');
    }
  }

  async function onAddDayEntry(event: FormEvent) {
    event.preventDefault();
    if (!sheet || !selectedDay) {
      return;
    }
    const hours = Number(dayForm.hours);
    if (Number.isNaN(hours) || hours <= 0 || hours > 12) {
      setError('Hours must be between 0.1 and 12.');
      return;
    }
    setError(null);
    try {
      const updated = await api.addTimesheetEntry(sheet.id, {
        workDate: selectedDay,
        minutes: Math.round(hours * 60),
        description: dayForm.description.trim() || 'Work logged',
        ...(dayForm.projectId ? { projectId: dayForm.projectId } : {}),
      });
      setSheet(updated);
      setDayForm((current) => ({ ...current, description: '' }));
      markMonthStale();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to add entry.');
    }
  }

  async function onRemoveEntry(entryId: string) {
    if (!sheet) {
      return;
    }
    try {
      const updated = await api.removeTimesheetEntry(sheet.id, entryId);
      setSheet(updated);
      markMonthStale();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to remove entry.');
    }
  }

  async function submitWeek(mode: 'partial' | 'total') {
    if (!sheet) {
      return;
    }
    setSubmitPrompt(false);
    setRunningAction(true);
    setError(null);
    try {
      const updated = await api.submitTimesheet(sheet.id, { mode });
      setSheet(updated);
      setNotice(
        mode === 'partial' ? 'Timesheet submitted through today.' : 'Timesheet submitted for approval.',
      );
      markMonthStale();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to submit.');
    } finally {
      setRunningAction(false);
    }
  }

  function onSubmitClick() {
    if (new Date().getUTCDay() === 5) {
      void submitWeek('total');
      return;
    }
    setSubmitPrompt(true);
  }

  if (!sheet && error) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }
  if (!sheet) {
    return (
      <div>
        <Link to="/timesheets" className="text-[13px] text-fg-secondary hover:text-fg">
          ← Timesheets
        </Link>
        <ModuleSkeleton className="mt-3 h-16" />
        <ModuleSkeleton className="mt-4 h-72" />
      </div>
    );
  }

  const editable = sheet.status === 'DRAFT' || sheet.status === 'REJECTED' || canAdminEdit;
  const isNormalDraft = sheet.status === 'DRAFT' || sheet.status === 'REJECTED';
  const monthPct =
    monthSummary && monthSummary.targetMinutes > 0
      ? Math.min(100, Math.round((monthSummary.loggedMinutes / monthSummary.targetMinutes) * 100))
      : 0;
  const dayEntries = sheet.entries.filter((e) => e.workDate === selectedDay);

  async function onQuickWeek() {
    if (!sheet) return;
    setRunningAction(true);
    setError(null);
    setNotice(null);
    setQuickSkipped([]);
    try {
      const res = await api.quickWeekTimesheet(sheet.id);
      setSheet(res.timesheet);
      setQuickSkipped(res.skipped);
      setNotice(
        res.copiedCount > 0
          ? `Quick Week copied ${res.copiedCount} ${res.copiedCount === 1 ? 'entry' : 'entries'} from last week.`
          : 'No new entries were copied from last week.',
      );
      markMonthStale();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to run Quick Week.');
    } finally {
      setRunningAction(false);
    }
  }

  async function onUnsubmit() {
    if (!sheet) return;
    setRunningAction(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.unsubmitTimesheet(sheet.id);
      setSheet(updated);
      setNotice('Timesheet unsubmitted and returned to DRAFT.');
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to unsubmit timesheet.');
    } finally {
      setRunningAction(false);
    }
  }

  return (
    <div className="relative">
      {submitPrompt ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-canvas"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-week-title"
        >
          <article className="mx-4 w-full max-w-md rounded-[16px] border border-border bg-surface p-5">
            <h2 id="submit-week-title" className="text-[16px] font-semibold text-fg">
              Submit this week?
            </h2>
            <p className="mt-2 text-[13px] text-fg-secondary">
              Today is not Friday. Submit hours through today (later unlocked days stay off this
              submit), or submit the full week. Holiday rows stay locked either way.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" onClick={() => void submitWeek('partial')}>
                Submit through today
              </Button>
              <Button type="button" variant="secondary" onClick={() => void submitWeek('total')}>
                Submit full week
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSubmitPrompt(false)}>
                Cancel
              </Button>
            </div>
          </article>
        </div>
      ) : null}
      <div className={submitPrompt ? 'pointer-events-none' : undefined}>
      <Link to="/timesheets" className="text-[13px] text-fg-secondary hover:text-fg">
        ← Timesheets
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">{sheet.talentName}</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            {sheet.periodStart} – {sheet.periodEnd} · <span className="font-medium text-fg">{sheet.status}</span> ·{' '}
            {formatHours(sheet.totalMinutes)} this week
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-8 items-center gap-2 rounded-[10px] border border-border bg-surface px-2.5 text-[13px] text-fg-secondary">
            <span className="sr-only">Go to date</span>
            <input
              type="date"
              value={selectedDay || sheet.periodStart}
              disabled={switchingWeek}
              onChange={(event) => applyDateSelection(event.target.value)}
              className="h-7 bg-transparent text-[13px] text-fg focus:outline-none"
              aria-label={
                viewMode === 'day'
                  ? 'Select a day'
                  : viewMode === 'month'
                    ? 'Select a month'
                    : 'Select a week'
              }
            />
          </label>

          <div className="inline-flex items-center rounded-[10px] border border-border bg-surface p-0.5 text-[13px]">
            <button
              type="button"
              disabled={switchingWeek}
              onClick={() => {
                const current = selectedDay || sheet.periodStart;
                if (viewMode === 'day') {
                  applyDateSelection(addDays(current, -1));
                } else if (viewMode === 'month') {
                  applyDateSelection(shiftMonth(current, -1));
                } else {
                  void goToWeek(addDays(sheet.periodStart, -7));
                }
              }}
              className="flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-fg-secondary hover:bg-muted hover:text-fg disabled:opacity-50"
              aria-label={
                viewMode === 'day' ? 'Previous day' : viewMode === 'month' ? 'Previous month' : 'Previous week'
              }
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <button
              type="button"
              disabled={switchingWeek}
              onClick={() => applyDateSelection(todayIso())}
              className="h-8 rounded-[8px] px-2.5 text-fg-secondary hover:bg-muted hover:text-fg disabled:opacity-50"
            >
              Today
            </button>
            <button
              type="button"
              disabled={switchingWeek}
              onClick={() => {
                const current = selectedDay || sheet.periodStart;
                if (viewMode === 'day') {
                  applyDateSelection(addDays(current, 1));
                } else if (viewMode === 'month') {
                  applyDateSelection(shiftMonth(current, 1));
                } else {
                  void goToWeek(addDays(sheet.periodStart, 7));
                }
              }}
              className="flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-fg-secondary hover:bg-muted hover:text-fg disabled:opacity-50"
              aria-label={viewMode === 'day' ? 'Next day' : viewMode === 'month' ? 'Next month' : 'Next week'}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="inline-flex rounded-[10px] border border-border bg-surface p-0.5 text-[13px]">
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`h-8 rounded-[8px] px-3 font-medium ${
                viewMode === 'day' ? 'bg-brand text-on-brand' : 'text-fg-secondary hover:text-fg'
              }`}
            >
              Day
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`h-8 rounded-[8px] px-3 font-medium ${
                viewMode === 'week' ? 'bg-brand text-on-brand' : 'text-fg-secondary hover:text-fg'
              }`}
            >
              Week
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`h-8 rounded-[8px] px-3 font-medium ${
                viewMode === 'month' ? 'bg-brand text-on-brand' : 'text-fg-secondary hover:text-fg'
              }`}
            >
              Month
            </button>
          </div>

          {editable ? (
            <>
              <label className="flex items-center gap-2 text-[12px] text-fg-secondary">
                <input
                  type="checkbox"
                  checked={copyLastWeek}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setCopyLastWeek(enabled);
                    void api.saveTimesheetPreferences({ copyLastWeek: enabled }).catch(() => undefined);
                  }}
                />
                Friday copy last week
              </label>
              <Button
                type="button"
                variant="secondary"
                disabled={runningAction}
                onClick={() => void onQuickWeek()}
              >
                Quick week
              </Button>
            </>
          ) : null}
          {isNormalDraft ? (
            <Button disabled={runningAction} onClick={() => onSubmitClick()}>
              Submit week
            </Button>
          ) : null}
          {sheet.status === 'SUBMITTED' ? (
            <Button
              type="button"
              variant="secondary"
              disabled={runningAction}
              onClick={() => void onUnsubmit()}
            >
              Unsubmit
            </Button>
          ) : null}
          {canApprove && sheet.status === 'SUBMITTED' ? (
            <>
              <Button onClick={() => void api.approveTimesheet(sheet.id).then(setSheet)}>Approve</Button>
              <Button
                variant="secondary"
                onClick={() => void api.rejectTimesheet(sheet.id, 'Needs correction').then(setSheet)}
              >
                Reject
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {canAdminEdit && (sheet.status === 'SUBMITTED' || sheet.status === 'APPROVED') ? (
        <p className="mt-3 rounded-[10px] border border-border bg-muted/40 px-3 py-2 text-[12px] text-fg-secondary">
          Admin edit mode active: you can adjust hours on this {sheet.status.toLowerCase()} timesheet. Changes are
          recorded in the approval history.
        </p>
      ) : null}

      {copyLastWeek &&
      editable &&
      !sheet.entries.some((entry) => !entry.locked && (entry.projectId || entry.description)) ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border bg-surface px-3 py-2">
          <p className="text-[13px] text-fg">
            Copy last week&apos;s hours into this week? You confirm before anything is saved.
          </p>
          <Button type="button" disabled={runningAction} onClick={() => void onQuickWeek()}>
            Confirm copy
          </Button>
        </div>
      ) : null}

      {notice ? (
        <div className="mt-3 rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg">
          <p>{notice}</p>
          {quickSkipped.length > 0 ? (
            <ul className="mt-1.5 list-disc pl-5 text-[12px] text-fg-secondary">
              {quickSkipped.map((item, idx) => (
                <li key={`${item.workDate}-${idx}`}>
                  {item.workDate} · {item.label}: {item.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {projects.length === 0 ? (
        <p className="mt-3 rounded-[12px] border border-border bg-surface px-4 py-2.5 text-[13px] text-fg-secondary">
          No projects assigned yet. You can log hours under basic items (e.g. {basicItems.slice(0, 3).join(', ')}).
        </p>
      ) : null}

      {viewMode === 'month' ? (
        <div className="mt-4 space-y-4">
          {monthLoading && !monthSummary ? (
            <ModuleSkeleton className="h-28" />
          ) : monthSummary ? (
            <article className="rounded-[16px] border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[12px] font-medium uppercase tracking-wide text-fg-muted">
                    Monthly capacity · {formatMonthLabel(monthSummary.month)}
                  </p>
                  <p className="mt-1 text-[13px] text-fg-secondary">
                    {monthSummary.workingDays} working days · {monthSummary.hoursPerWorkday}h / day ·{' '}
                    {formatHours(monthSummary.targetMinutes)} target
                  </p>
                </div>
                <div className="flex items-center gap-6 text-right">
                  <div>
                    <p className="text-[12px] text-fg-muted">Logged</p>
                    <p className="text-[20px] font-semibold text-fg">{formatHours(monthSummary.loggedMinutes)}</p>
                  </div>
                  <div>
                    <p className="text-[12px] text-fg-muted">Remaining in month</p>
                    <p
                      className={`text-[20px] font-semibold ${
                        monthSummary.remainingMinutes === 0 ? 'text-success' : 'text-brand'
                      }`}
                    >
                      {formatHours(monthSummary.remainingMinutes)}
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${monthPct}%` }} />
              </div>
            </article>
          ) : null}
        <article className="rounded-[16px] border border-border bg-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-fg">
              {monthGrid ? formatMonthLabel(monthGrid.month) : 'Monthly view'}
            </h2>
            <p className="text-[12px] text-fg-muted">Click any day to jump to that week</p>
          </div>
          {monthLoading || !monthGrid ? (
            <div className="h-48 animate-pulse rounded-[12px] bg-muted" />
          ) : (
            <div className="grid grid-cols-7 gap-2">
              {DAY_LABELS.map((lbl) => (
                <div key={lbl} className="px-2 py-1 text-center text-[11px] font-medium uppercase text-fg-muted">
                  {lbl}
                </div>
              ))}
              {(() => {
                const firstDow = new Date(`${monthGrid.days[0]?.date ?? `${monthGrid.month}-01`}T00:00:00Z`).getUTCDay();
                const pad = firstDow === 0 ? 6 : firstDow - 1;
                return Array.from({ length: pad }).map((_, idx) => <div key={`pad-${idx}`} />);
              })()}
              {monthGrid.days.map((day) => {
                const isCurrentWeek = day.date >= sheet.periodStart && day.date <= sheet.periodEnd;
                const d = new Date(`${day.date}T00:00:00Z`);
                const dow = d.getUTCDay();
                const isWeekend = dow === 0 || dow === 6;
                const diff = dow === 0 ? -6 : 1 - dow;
                const weekStart = addDays(day.date, diff);
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => {
                      setSelectedDay(day.date);
                      setViewMode('week');
                      if (weekStart !== sheet.periodStart) {
                        void goToWeek(weekStart);
                      }
                    }}
                    className={`flex min-h-[76px] flex-col justify-between rounded-[12px] border p-2 text-left transition-colors ${
                      isCurrentWeek
                        ? 'border-brand bg-brand/5'
                        : isWeekend
                          ? 'border-border bg-muted/30'
                          : 'border-border bg-surface hover:border-brand/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-fg">{day.date.slice(8, 10)}</span>
                      {day.minutes > 0 ? (
                        <span className="text-[12px] font-semibold text-brand">{formatHours(day.minutes)}</span>
                      ) : null}
                    </div>
                    <div className="space-y-0.5">
                      {day.holidayName ? (
                        <span className="block truncate rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-fg-secondary">
                          {day.holidayName}
                        </span>
                      ) : null}
                      {day.hasPto ? (
                        <span className="block truncate rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-medium text-brand">
                          PTO / Leave
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </article>
        </div>
      ) : viewMode === 'week' ? (
        sheetLoading || switchingWeek ? (
          <ModuleSkeleton className="mt-4 h-72" />
        ) : (
        <article className="mt-4 overflow-x-auto rounded-[16px] border border-border bg-surface">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-[12px] font-medium text-fg-secondary">
                <th className="px-4 py-3">Project / Activity</th>
                {weekDays.map((day) => (
                  <th key={day.date} className="px-2 py-3 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDay(day.date);
                        setViewMode('day');
                      }}
                      className="inline-flex flex-col items-center rounded-[8px] px-2 py-1 hover:bg-muted"
                    >
                      <span>{day.label}</span>
                      <span className="text-[11px] text-fg-muted">{day.dayNum}</span>
                    </button>
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Total</th>
                {editable ? <th className="px-3 py-3 text-right" /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rowKeys.map((rowKey) => {
                const isHolidayRow = rowKey === HOLIDAY_ROW;
                const isBasic = rowKey.startsWith(BASIC_PREFIX);
                const parsed = !isBasic && rowKey !== GENERAL_KEY && !isHolidayRow ? parseProjectRowKey(rowKey) : null;
                const rowLabel = isHolidayRow
                  ? 'Holiday'
                  : isBasic
                    ? rowKey.slice(BASIC_PREFIX.length)
                    : rowKey === GENERAL_KEY
                      ? 'General'
                      : (projectMap.get(parsed?.projectId ?? rowKey) ?? `Project ${(parsed?.projectId ?? rowKey).slice(0, 6)}`);
                const rowTask = parsed?.taskName ?? null;
                const rowMinutes = sheet.entries
                  .filter((e) => entryRowKey(e, basicItems, projects) === rowKey)
                  .reduce((sum, e) => sum + e.minutes, 0);

                return (
                  <tr key={rowKey} className={isHolidayRow ? 'bg-muted/40' : undefined}>
                    <td className="px-4 py-3 font-medium text-fg">
                      <span>{rowLabel}</span>
                      {rowTask && rowTask !== rowLabel ? (
                        <span className="ml-2 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-normal text-fg-secondary">
                          {rowTask}
                        </span>
                      ) : null}
                      {isHolidayRow ? (
                        <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[10px] uppercase text-fg-muted">
                          Locked
                        </span>
                      ) : null}
                      {isBasic ? (
                        <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[10px] uppercase text-fg-muted">
                          Basic
                        </span>
                      ) : null}
                    </td>
                    {weekDays.map((day) => {
                      const cellId = `${rowKey}:${day.date}`;
                      const cellEntries = sheet.entries.filter(
                        (e) => entryRowKey(e, basicItems, projects) === rowKey && e.workDate === day.date,
                      );
                      const cellMinutes = cellEntries.reduce((sum, e) => sum + e.minutes, 0);
                      const holidayTitle = cellEntries[0]?.description ?? undefined;
                      const displayValue =
                        cellDrafts[cellId] !== undefined
                          ? cellDrafts[cellId]
                          : cellMinutes > 0
                            ? String(Number((cellMinutes / 60).toFixed(2)))
                            : '';

                      return (
                        <td key={day.date} className="px-2 py-2 text-center">
                          {editable && !isHolidayRow ? (
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="12"
                              placeholder="0"
                              disabled={savingCell === cellId}
                              aria-label={`${rowLabel} ${day.date} hours`}
                              value={displayValue}
                              onChange={(event) =>
                                setCellDrafts((prev) => ({ ...prev, [cellId]: event.target.value }))
                              }
                              onBlur={(event) => void commitCell(rowKey, day.date, event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.currentTarget.blur();
                                }
                              }}
                              className="h-9 w-16 rounded-[8px] border border-border bg-surface text-center text-[13px] text-fg focus:border-brand focus:outline-none"
                            />
                          ) : (
                            <span
                              className="text-fg-secondary"
                              title={isHolidayRow ? holidayTitle : undefined}
                            >
                              {cellMinutes > 0 ? formatHours(cellMinutes) : '—'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-semibold text-fg">{formatHours(rowMinutes)}</td>
                    {editable ? (
                      <td className="px-3 py-3 text-right">
                        {isHolidayRow ? (
                          <span className="text-[12px] text-fg-muted">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onDeleteRow(rowKey)}
                            className="text-[12px] text-danger hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-muted/40 font-semibold">
                <td className="px-4 py-3 text-fg-secondary">Daily total</td>
                {weekDays.map((day) => {
                  const totalMin = sheet.entries
                    .filter((e) => e.workDate === day.date)
                    .reduce((sum, e) => sum + e.minutes, 0);
                  return (
                    <td key={day.date} className="px-2 py-3 text-center text-fg">
                      {formatHours(totalMin)}
                    </td>
                  );
                })}
                <td className="px-4 py-3 text-right text-brand">{formatHours(sheet.totalMinutes)}</td>
                {editable ? <td /> : null}
              </tr>
            </tfoot>
          </table>

          {editable && optionsLoading ? (
            <div className="h-12 animate-pulse border-t border-border bg-muted" />
          ) : null}
          {editable && !optionsLoading && (projects.length > 0 || basicItems.length > 0) ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
              <select
                value={addProjectId}
                onChange={(event) => {
                  const val = event.target.value;
                  setAddProjectId(val);
                  const proj = projects.find((p) => p.id === val);
                  setAddTaskName(proj ? defaultTaskName(proj) : '');
                }}
                className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
              >
                <option value="">Add project or basic item…</option>
                {projects.length > 0 ? (
                  <optgroup label="Projects">
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {basicItems.filter((item) => !rowKeys.includes(`${BASIC_PREFIX}${item}`)).length > 0 ? (
                  <optgroup label="Basic items">
                    {basicItems
                      .filter((item) => !rowKeys.includes(`${BASIC_PREFIX}${item}`))
                      .map((item) => (
                        <option key={item} value={`${BASIC_PREFIX}${item}`}>
                          {item}
                        </option>
                      ))}
                  </optgroup>
                ) : null}
              </select>
              {addProjectId && !addProjectId.startsWith(BASIC_PREFIX) ? (
                <select
                  value={addTaskName}
                  onChange={(event) => setAddTaskName(event.target.value)}
                  className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                >
                  {(projects.find((p) => p.id === addProjectId)?.tasks ?? []).map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                disabled={!addProjectId}
                onClick={() => {
                  if (!addProjectId) return;
                  const nextKey =
                    !addProjectId.startsWith(BASIC_PREFIX) && addTaskName
                      ? projectTaskRowKey(addProjectId, addTaskName)
                      : addProjectId;
                  setExtraRows((prev) => (prev.includes(nextKey) ? prev : [...prev, nextKey]));
                  setDismissedRowKeys((prev) => prev.filter((key) => key !== nextKey));
                  setAddProjectId('');
                  setAddTaskName('');
                }}
              >
                + Add row
              </Button>
            </div>
          ) : null}
        </article>
        )
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-7 gap-2">
            {weekDays.map((day) => {
              const dayMin = sheet.entries
                .filter((e) => e.workDate === day.date)
                .reduce((sum, e) => sum + e.minutes, 0);
              const active = selectedDay === day.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDay(day.date)}
                  className={`rounded-[12px] border p-2.5 text-center transition-colors ${
                    active
                      ? 'border-brand bg-brand/10 text-fg'
                      : 'border-border bg-surface text-fg-secondary hover:bg-muted'
                  }`}
                >
                  <div className="text-[12px] font-medium">{day.label}</div>
                  <div className="text-[11px] text-fg-muted">{day.dayNum}</div>
                  <div className="mt-1 text-[13px] font-semibold text-fg">{formatHours(dayMin)}</div>
                </button>
              );
            })}
          </div>

          {editable ? (
            <form
              onSubmit={onAddDayEntry}
              className="grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-4"
            >
              {projects.length > 0 ? (
                <select
                  value={dayForm.projectId}
                  onChange={(event) => setDayForm((current) => ({ ...current, projectId: event.target.value }))}
                  className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                >
                  <option value="">General (no project)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <input
                required
                type="number"
                step="0.25"
                min="0.25"
                max="12"
                placeholder="Hours (e.g. 8)"
                value={dayForm.hours}
                onChange={(event) => setDayForm((current) => ({ ...current, hours: event.target.value }))}
                className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
              />
              <input
                required
                placeholder={`What did you work on (${selectedDay})?`}
                value={dayForm.description}
                onChange={(event) => setDayForm((current) => ({ ...current, description: event.target.value }))}
                className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg md:col-span-2"
              />
              <Button type="submit" className="w-fit">
                Log time
              </Button>
            </form>
          ) : null}

          <article className="rounded-[16px] border border-border bg-surface">
            <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
              Entries for {selectedDay}
            </div>
            {dayEntries.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">No entries for this day.</p>
            ) : (
              <ul className="divide-y divide-border">
                {dayEntries.map((row) => (
                  <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                    <span>
                      <span className="font-semibold text-fg">{formatHours(row.minutes)}</span>
                      {row.projectId ? (
                        <span className="ml-2 text-fg-muted">
                          · {projectMap.get(row.projectId) ?? 'Project'}
                        </span>
                      ) : null}
                      {row.locked ? (
                        <>
                          <span className="ml-2 text-fg-secondary">· Holiday</span>
                          {row.description && row.description !== 'Holiday' ? (
                            <span className="ml-2 text-fg-muted">· {row.description}</span>
                          ) : null}
                        </>
                      ) : (
                        <span className="ml-2 text-fg-secondary">· {row.description}</span>
                      )}
                    </span>
                    {editable && !row.locked ? (
                      <button type="button" className="text-danger" onClick={() => void onRemoveEntry(row.id)}>
                        Remove
                      </button>
                    ) : row.locked ? (
                      <span className="text-[12px] text-fg-muted">Locked</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      )}

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Approval history</div>
        {sheet.history.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">No decisions yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {sheet.history.map((row) => (
              <li key={row.id} className="px-5 py-3 text-[13px] text-fg-secondary">
                {row.action} · {row.createdAt.slice(0, 10)}
                {row.note ? ` · ${row.note}` : ''}
              </li>
            ))}
          </ul>
        )}
      </article>
      </div>
    </div>
  );
}
