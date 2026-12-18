export const DEFAULT_HOURS_PER_WORKDAY = 8;

export function isoDateUtc(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function clampHoursPerWorkday(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) {
    return DEFAULT_HOURS_PER_WORKDAY;
  }
  return Math.max(1, Math.min(24, Math.round(value)));
}

export function countWorkingDays(startIso: string, endIso: string, holidayIsos: Iterable<string> = []): number {
  const holidays = new Set(holidayIsos);
  let workingDays = 0;
  const cursor = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  while (cursor.getTime() <= end.getTime()) {
    const dow = cursor.getUTCDay();
    const iso = isoDateUtc(cursor);
    if (dow >= 1 && dow <= 5 && !holidays.has(iso)) {
      workingDays += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return workingDays;
}

export function periodTargetMinutes(
  workingDays: number,
  hoursPerWorkday: number | null | undefined,
): number {
  return Math.round(workingDays * clampHoursPerWorkday(hoursPerWorkday) * 60);
}

export function accountTargetMinutes(periodTargetMinutesValue: number, allocationPercent: number): number {
  const percent = Number.isFinite(allocationPercent) ? Math.max(0, allocationPercent) : 0;
  return Math.round((periodTargetMinutesValue * percent) / 100);
}
