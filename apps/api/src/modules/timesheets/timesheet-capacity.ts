export const DEFAULT_HOURS_PER_WORKDAY = 8;

export function isoDateUtc(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function utcTodayIso(now = new Date()): string {
  return isoDateUtc(now);
}

export function isFridayUtc(now = new Date()): boolean {
  return now.getUTCDay() === 5;
}

export function clampHoursPerWorkday(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) {
    return DEFAULT_HOURS_PER_WORKDAY;
  }
  return Math.max(1, Math.min(24, Math.round(value)));
}

/** Mon–Fri in the inclusive UTC range, minus weekday holidays. */
export function countWorkingDays(monthStart: Date, monthEnd: Date, holidayIsos: Iterable<string> = []): number {
  const holidays = new Set(holidayIsos);
  let workingDays = 0;
  const cursor = new Date(monthStart);
  while (cursor.getTime() <= monthEnd.getTime()) {
    const dow = cursor.getUTCDay();
    const iso = isoDateUtc(cursor);
    if (dow >= 1 && dow <= 5 && !holidays.has(iso)) {
      workingDays += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return workingDays;
}

export function monthlyTargetMinutes(
  workingDays: number,
  hoursPerWorkday: number | null | undefined,
): number {
  return Math.round(workingDays * clampHoursPerWorkday(hoursPerWorkday) * 60);
}

export function keepOnPartialSubmit(locked: boolean, workDateIso: string, throughIso: string): boolean {
  return locked || workDateIso <= throughIso;
}

export function monthlyHoursCapacity(
  workingDays: number,
  hoursPerWorkday: number | null | undefined,
): number {
  return Math.max(1, workingDays * clampHoursPerWorkday(hoursPerWorkday));
}

export function accountTargetMinutes(periodTargetMinutes: number, allocationPercent: number): number {
  const percent = Number.isFinite(allocationPercent) ? Math.max(0, allocationPercent) : 0;
  return Math.round((periodTargetMinutes * percent) / 100);
}
