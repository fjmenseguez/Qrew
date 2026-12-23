/** Prisma jsonb may store numeric counters as numbers; progress keys must survive that round-trip. */
export function asStringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') {
      result[key] = item;
    } else if (typeof item === 'number' && Number.isFinite(item)) {
      result[key] = String(item);
    } else if (typeof item === 'boolean') {
      result[key] = item ? 'true' : 'false';
    }
  }
  return result;
}

const FORM_SETTING_KEYS = new Set([
  'baseUrl',
  'instanceUrl',
  'clientId',
  'webhookUrl',
  'jobEmployeesEnabled',
  'jobTimeOffEnabled',
]);

export function isFormSettingKey(key: string): boolean {
  return FORM_SETTING_KEYS.has(key);
}

export function keepCount(preferred: string | undefined, fallback: string | undefined): string {
  const next = (preferred ?? '').trim();
  if (next !== '') {
    return next;
  }
  return (fallback ?? '').trim();
}
