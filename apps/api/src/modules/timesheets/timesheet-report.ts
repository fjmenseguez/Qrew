export type DecimalLike = { toNumber(): number } | number | null | undefined;

export function moneyNumber(value: DecimalLike): number | null {
  if (value == null) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const next = value.toNumber();
  return Number.isFinite(next) ? next : null;
}

export function hourlyBillRate(input: {
  taskBillRate?: DecimalLike;
  projectBillRate?: DecimalLike;
  projectBillRatePeriod?: string | null;
  talentBillRate?: DecimalLike;
  allocationBillingRate?: number | null;
  monthlyHoursCapacity?: number | null;
}): number | null {
  const capacity = Math.max(1, input.monthlyHoursCapacity ?? 160);
  const task = moneyNumber(input.taskBillRate);
  if (task != null && task > 0) {
    return input.projectBillRatePeriod === 'MONTHLY' ? task / capacity : task;
  }
  const project = moneyNumber(input.projectBillRate);
  if (project != null && project > 0) {
    return input.projectBillRatePeriod === 'MONTHLY' ? project / capacity : project;
  }
  const talent = moneyNumber(input.talentBillRate);
  if (talent != null && talent > 0) {
    return talent;
  }
  if (input.allocationBillingRate != null && input.allocationBillingRate > 0) {
    return input.allocationBillingRate > 10_000
      ? input.allocationBillingRate / 100
      : input.allocationBillingRate;
  }
  return null;
}

export function monthBounds(month: string): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})$/.exec(month.trim());
  if (!match) {
    throw new Error('month must use YYYY-MM format.');
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) {
    throw new Error('month must use YYYY-MM format.');
  }
  const start = new Date(Date.UTC(year, monthIndex, 1));
  const end = new Date(Date.UTC(year, monthIndex + 1, 0));
  return { start, end };
}
