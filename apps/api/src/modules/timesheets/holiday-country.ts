const ALIASES: Record<string, string> = {
  AR: 'AR',
  ARGENTINA: 'AR',
  MX: 'MX',
  MEXICO: 'MX',
  PE: 'PE',
  PERU: 'PE',
  US: 'US',
  USA: 'US',
  UNITEDSTATES: 'US',
};

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function normalizeCountryCode(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return null;
  }
  const folded = fold(trimmed);
  if (ALIASES[folded]) {
    return ALIASES[folded];
  }
  if (/^(AR|MX|PE|US)$/.test(folded)) {
    return folded;
  }
  if (folded.includes('PERU')) {
    return 'PE';
  }
  if (folded.includes('ARGENTINA')) {
    return 'AR';
  }
  if (folded.includes('MEXICO')) {
    return 'MX';
  }
  if (folded.includes('UNITEDSTATES') || folded.endsWith('USA')) {
    return 'US';
  }
  if (/^[A-Z]{2}$/.test(folded)) {
    return folded;
  }
  return null;
}

export function normalizeCountryList(values: string[] | undefined): string[] {
  return [...new Set((values ?? []).map((value) => normalizeCountryCode(value)).filter((value): value is string => Boolean(value)))];
}

export function holidaySourceCountries(input: {
  employeeCountry?: string | null;
  location?: string | null;
  assigned?: { name: string; countries: string[]; memberCountries: string[] } | null;
  calendars: Array<{ name: string; countries: string[]; memberCountries: string[] }>;
}): string[] {
  if (input.assigned && input.assigned.countries.length > 0) {
    return normalizeCountryList(input.assigned.countries);
  }
  const employee =
    normalizeCountryCode(input.employeeCountry) ?? normalizeCountryCode(input.location);
  if (!employee) {
    return [];
  }
  const match = input.calendars.find((calendar) => {
    const members = normalizeCountryList(calendar.memberCountries);
    if (members.includes(employee)) {
      return true;
    }
    return normalizeCountryCode(calendar.name) === employee;
  });
  if (match?.countries.length) {
    return normalizeCountryList(match.countries);
  }
  return [employee];
}
