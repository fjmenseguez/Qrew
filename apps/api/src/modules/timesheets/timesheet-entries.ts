export function isoUtcDate(value: Date | string): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

export function matchesHoursCell(
  entry: {
    workDate: Date | string;
    projectId: string | null;
    description: string | null;
    locked?: boolean;
  },
  workDate: string,
  projectId: string | null,
  description: string | null,
): boolean {
  if (entry.locked) {
    return false;
  }
  return (
    isoUtcDate(entry.workDate) === workDate &&
    (entry.projectId ?? null) === (projectId ?? null) &&
    (entry.description ?? '') === (description ?? '')
  );
}
