export type MigrationSkipItem = {
  email?: string;
  externalId?: string;
  reason: string;
};

export function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function migrationSkipCsv(
  provider: string,
  rows: Array<{ createdAt: string; section: string; message: string; payload: unknown }>,
): string {
  const header = ['when', 'provider', 'step', 'email', 'external_id', 'what_happened'];
  const lines = [header.join(',')];
  for (const row of rows) {
    const payload = row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {};
    const step = row.section.replace(/^migration\.(humand|target-recruit)\.?/i, '') || row.section;
    const email = typeof payload.email === 'string' ? payload.email : '';
    const externalId = typeof payload.externalId === 'string' ? payload.externalId : '';
    lines.push(
      [
        csvCell(row.createdAt),
        csvCell(provider),
        csvCell(step),
        csvCell(email),
        csvCell(externalId),
        csvCell(row.message),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}
