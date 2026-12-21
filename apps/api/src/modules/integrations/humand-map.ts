import { ROLE_KEYS } from '@qrew/types';
import { normalizeCountryCode } from '../timesheets/holiday-country.js';

export type HumandTalentDraft = {
  email: string;
  personalEmail: string | null;
  firstName: string;
  lastName: string;
  hireDate: string | null;
  country: string | null;
  location: string | null;
  timezone: string | null;
  department: string | null;
  employmentType: 'FULL_TIME' | 'CONTRACT';
  status: 'ACTIVE' | 'TERMINATED';
  holidayCalendarHint: string | null;
  jobTitle: string | null;
  seniority: string | null;
  isManager: boolean;
  managerInternalId: string | null;
  humandUserId: number | null;
  employeeInternalId: string | null;
  salaryAmount: number | null;
  salaryPeriod: 'MONTHLY';
  currency: string | null;
};

const NOT_MANAGER = new Set([
  'NO',
  'FALSE',
  '0',
  'N',
  'NONE',
  'NA',
  'IC',
  'INDIVIDUAL',
  'INDIVIDUALCONTRIBUTOR',
  'EMPLOYEE',
  'NOTMANAGER',
]);

export type HumandTimeOffDraft = {
  email: string;
  startDate: string;
  endDate: string;
  type: string;
  minutes: number;
  requestId: number | null;
};

type HolidayCalendarRow = { id: string; name: string; countries: string[] };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  const text = asString(value);
  if (!text) {
    return null;
  }
  const parsed = Number(text.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function asEmail(value: unknown): string | null {
  const text = asString(value)?.toLowerCase();
  return text?.includes('@') ? text : null;
}

function normalizeFieldKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function fieldDisplayName(row: Record<string, unknown>): string {
  return asString(row.name) ?? asString(row.label) ?? asString(row.title) ?? asString(row.sharedId) ?? '';
}

function fieldBag(user: Record<string, unknown>): unknown[] {
  const fields = Array.isArray(user.fields) ? user.fields : [];
  const profile = Array.isArray(user.profileFields) ? user.profileFields : [];
  return [...fields, ...profile];
}

/** Same as Invoice Hub: match custom field names, unwrap string or string[]. */
function extractFieldByName(fields: unknown, names: string[]): string | null {
  if (!Array.isArray(fields)) {
    return null;
  }
  const wanted = new Set(names.map(normalizeFieldKey));
  for (const item of fields) {
    const row = asRecord(item);
    if (!row) {
      continue;
    }
    const name = fieldDisplayName(row);
    if (!name || !wanted.has(normalizeFieldKey(name))) {
      continue;
    }
    return asString(row.value);
  }
  return null;
}

function looksLikePersonalEmailField(name: string): boolean {
  const folded = fold(name);
  if (!folded) {
    return false;
  }
  const isMail = folded.includes('EMAIL') || folded.includes('MAIL') || folded.includes('CORREO');
  if (!isMail) {
    return false;
  }
  if (
    folded === 'EMAIL' ||
    folded === 'MAIL' ||
    folded === 'CORREO' ||
    folded === 'CORREOELECTRONICO' ||
    folded.includes('WORK') ||
    folded.includes('COMPANY') ||
    folded.includes('CORPORATE') ||
    folded.includes('EMPRESA') ||
    folded.includes('LABORAL')
  ) {
    return false;
  }
  return (
    folded.includes('PERSONAL') ||
    folded.includes('SECONDARY') ||
    folded.includes('SECUND') ||
    folded.includes('ALTERNATIVE') ||
    folded.includes('ALTERNATE') ||
    folded.includes('PRIVATE') ||
    folded.includes('HOME') ||
    folded.includes('PARTICULAR') ||
    folded.endsWith('EMAIL2') ||
    folded.endsWith('MAIL2') ||
    folded.endsWith('CORREO2')
  );
}

function emailsFromUnknown(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => emailsFromUnknown(item));
  }
  const row = asRecord(value);
  if (row) {
    const typed = fold(asString(row.type) ?? asString(row.kind) ?? asString(row.label) ?? '');
    const email = asEmail(row.email) ?? asEmail(row.value) ?? asEmail(row.address);
    if (email && (!typed || looksLikePersonalEmailField(typed) || typed === 'PERSONAL' || typed === 'SECONDARY')) {
      return [email];
    }
    return email ? [email] : [];
  }
  const single = asEmail(value);
  return single ? [single] : [];
}

function personalEmailFromUser(user: Record<string, unknown>, workEmail: string): string | null {
  const fields = fieldBag(user);
  const named = extractFieldByName(fields, [
    'Personal Email',
    'Secondary Email',
    'Secondary e-mail',
    'Private Email',
    'Alternative Email',
    'Home Email',
    'Email personal',
    'Correo personal',
    'Correo secundario',
  ]);
  const candidates: Array<string | null> = [
    asEmail(named),
    asEmail(user.personalEmail),
    asEmail(user.secondaryEmail),
    asEmail(user.privateEmail),
    asEmail(user.alternativeEmail),
    asEmail(user.alternateEmail),
    asEmail(user.homeEmail),
    asEmail(user.personal_email),
    asEmail(user.secondary_email),
  ];
  for (const raw of fields) {
    const row = asRecord(raw);
    if (!row || !looksLikePersonalEmailField(fieldDisplayName(row))) {
      continue;
    }
    candidates.push(asEmail(row.value));
  }
  candidates.push(...emailsFromUnknown(user.emails));
  for (const email of candidates) {
    if (email && email !== workEmail) {
      return email;
    }
  }
  return null;
}

function asString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const inner = asString(item);
      if (inner) {
        return inner;
      }
    }
    return null;
  }
  const row = asRecord(value);
  if (!row) {
    return null;
  }
  return (
    asString(row.name) ?? asString(row.label) ?? asString(row.title) ?? asString(row.item) ?? asString(row.value)
  );
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function fieldValue(fields: unknown, name: string): unknown {
  if (!Array.isArray(fields)) {
    return undefined;
  }
  const wanted = fold(name);
  for (const raw of fields) {
    const row = asRecord(raw);
    if (!row) continue;
    if (fold(fieldDisplayName(row)) === wanted) {
      return row.value;
    }
  }
  return undefined;
}

function segmentationItem(segmentations: unknown, group: string): string | null {
  if (!Array.isArray(segmentations)) {
    return null;
  }
  const wanted = fold(group);
  for (const raw of segmentations) {
    const row = asRecord(raw);
    if (!row) continue;
    if (fold(asString(row.group) ?? '') !== wanted) {
      continue;
    }
    const item = asString(row.item);
    if (!item) {
      continue;
    }
    const colon = item.indexOf(':');
    return colon >= 0 ? item.slice(colon + 1).trim() || item : item;
  }
  return null;
}

export function humandIsManager(value: unknown): boolean {
  const text = asString(value);
  if (!text) {
    return false;
  }
  return !NOT_MANAGER.has(fold(text));
}

export function membershipStatusFromHumand(status: 'ACTIVE' | 'TERMINATED'): 'ACTIVE' | 'DISABLED' {
  return status === 'TERMINATED' ? 'DISABLED' : 'ACTIVE';
}

/** Additive membership keys for Humand employees. Never removes existing roles. */
export function mergeHumandMembershipRoles(current: string[], isManager: boolean): string[] {
  const next = new Set(current.map((key) => key.trim().toLowerCase()).filter(Boolean));
  next.add(ROLE_KEYS.EMPLOYEE);
  if (isManager) {
    next.add(ROLE_KEYS.MANAGER);
  }
  return [...next];
}

function firstNamedString(
  fields: unknown,
  segmentations: unknown,
  names: string[],
): string | null {
  for (const name of names) {
    const fromField = asString(fieldValue(fields, name));
    if (fromField) {
      return fromField;
    }
    const fromSeg = segmentationItem(segmentations, name);
    if (fromSeg) {
      return fromSeg;
    }
  }
  return null;
}

const JOB_TITLE_FIELD_FOLDS = new Set([
  'JOBTITLE',
  'JOBPOSITION',
  'JOBPOSITIONS',
  'POSITION',
  'POSITIONTITLE',
  'CURRENTTITLE',
  'CURRENTPOSITION',
  'ROLE',
  'ROLETITLE',
  'TITLE',
  'JOB',
  'PUESTO',
  'PUESTODETRABAJO',
  'CARGO',
  'TITULO',
  'TITULODELCARGO',
]);

function isJobTitleFieldName(name: string): boolean {
  const folded = fold(name);
  if (folded.includes('MANAGEMENT') || folded.includes('EMERGENCY')) {
    return false;
  }
  return JOB_TITLE_FIELD_FOLDS.has(folded);
}

/** Distillery Humand users often omit Job Title; scan any similarly named field/segmentation. */
function jobTitleFromUser(
  fields: unknown,
  segmentations: unknown,
  user: Record<string, unknown>,
): string | null {
  const named = firstNamedString(fields, segmentations, [
    'Job Title',
    'Job Position',
    'Job Positions',
    'Position Title',
    'Current Title',
    'Current Position',
    'Title',
    'Position',
    'Role',
    'Role Title',
    'Job',
    'Puesto',
    'Puesto de trabajo',
    'Cargo',
    'Titulo',
    'Título',
  ]);
  if (named) {
    return named;
  }
  if (Array.isArray(fields)) {
    for (const raw of fields) {
      const row = asRecord(raw);
      if (!row) continue;
      const name = asString(row.name);
      if (!name || !isJobTitleFieldName(name)) continue;
      const value = asString(row.value);
      if (value) {
        return value;
      }
    }
  }
  if (Array.isArray(segmentations)) {
    for (const raw of segmentations) {
      const row = asRecord(raw);
      if (!row) continue;
      const group = asString(row.group);
      if (!group || !isJobTitleFieldName(group)) continue;
      const item = segmentationItem([row], group);
      if (item) {
        return item;
      }
    }
  }
  return (
    asString(user.jobPosition) ??
    asString(user.jobPositions) ??
    asString(user.position) ??
    asString(user.positions)
  );
}

function isoDate(value: unknown): string | null {
  const text = asString(value);
  if (!text) {
    return null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match?.[1] ?? null;
}

function identityFromValue(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const inner = identityFromValue(item);
      if (inner) {
        return inner;
      }
    }
    return null;
  }
  const nested = asRecord(value);
  const email = asString(nested?.email)?.toLowerCase();
  if (email?.includes('@')) {
    return email;
  }
  const internal =
    asString(nested?.employeeInternalId)?.toLowerCase() ??
    asString(nested?.id)?.toLowerCase();
  if (internal) {
    return internal;
  }
  const text = asString(value)?.toLowerCase();
  return text || null;
}

/** Direct boss from Humand `relationships` (BOSS) or Manager/Boss fields. */
export function humandBossInternalId(raw: unknown): string | null {
  const user = asRecord(raw);
  if (!user) {
    return null;
  }
  const relationships = Array.isArray(user.relationships) ? user.relationships : [];
  for (const item of relationships) {
    const row = asRecord(item);
    if (!row) {
      continue;
    }
    const kind = fold(asString(row.name) ?? '');
    if (kind !== 'BOSS' && kind !== 'MANAGER' && kind !== 'SUPERVISOR' && kind !== 'DIRECTBOSS') {
      continue;
    }
    const id = identityFromValue(row) ?? identityFromValue(row.user);
    if (id) {
      return id;
    }
  }
  for (const name of [
    'Boss',
    'Direct Boss',
    'Manager',
    'Supervisor',
    'Reports To',
    'Jefe',
    'Jefe directo',
  ]) {
    const fromField = identityFromValue(fieldValue(user.fields, name));
    if (fromField) {
      return fromField;
    }
    const fromSeg = segmentationItem(user.segmentations, name);
    if (fromSeg) {
      return fromSeg.toLowerCase();
    }
  }
  return (
    identityFromValue(user.manager) ??
    identityFromValue(user.boss) ??
    identityFromValue(user.supervisor) ??
    asString(user.managerEmployeeInternalId)?.toLowerCase() ??
    null
  );
}

export function parseStringMap(raw: string | undefined): Record<string, string> {
  if (!raw?.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.trim()) {
        result[key.toLowerCase()] = value.trim().toLowerCase();
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function extractHumandUserItems(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  const record = asRecord(payload);
  if (!record) {
    return [];
  }
  if (Array.isArray(record.users)) {
    return record.users;
  }
  if (Array.isArray(record.items)) {
    return record.items;
  }
  if (Array.isArray(record.content)) {
    return record.content;
  }
  if (Array.isArray(record.data)) {
    return record.data;
  }
  return [];
}

export function mapHumandUser(raw: unknown): HumandTalentDraft | null {
  const user = asRecord(raw);
  if (!user) {
    return null;
  }
  const email = asEmail(user.email) ?? asEmail(user.employeeInternalId);
  if (!email) {
    return null;
  }
  const fields = fieldBag(user);
  const firstName = asString(user.firstName) ?? 'Unknown';
  const lastName = asString(user.lastName) ?? 'Employee';
  const deleted = user.deleted === true;
  const statusRaw = asString(user.status)?.toUpperCase() ?? '';
  const country =
    normalizeCountryCode(asString(fieldValue(fields, 'Address (Country)'))) ??
    normalizeCountryCode(segmentationItem(user.segmentations, 'Location')) ??
    normalizeCountryCode(asString(fieldValue(fields, 'Applicable Holidays')));
  const location =
    asString(fieldValue(fields, 'Address (City)')) ??
    segmentationItem(user.segmentations, 'Office') ??
    segmentationItem(user.segmentations, 'Location');
  const engagement = fold(asString(fieldValue(fields, 'Engagement type')) ?? '');
  const monthly =
    asNumber(fieldValue(fields, 'Monthy Salary 1')) ??
    asNumber(fieldValue(fields, 'Monthly Salary 1'));
  const annual = asNumber(fieldValue(fields, 'Annual Salary (USD)'));
  const salaryAmount = monthly ?? (annual !== null ? Math.round((annual / 12) * 100) / 100 : null);
  return {
    email,
    personalEmail: personalEmailFromUser(user, email),
    firstName,
    lastName,
    hireDate: isoDate(user.hiringDate) ?? isoDate(fieldValue(fields, 'First Hire Date')),
    country,
    location,
    timezone: asString(fieldValue(fields, 'TimeZone')),
    department: segmentationItem(user.segmentations, 'Department'),
    employmentType: engagement.includes('CONTRACT') ? 'CONTRACT' : 'FULL_TIME',
    status: deleted || (statusRaw && statusRaw !== 'ACTIVE') ? 'TERMINATED' : 'ACTIVE',
    holidayCalendarHint:
      asString(fieldValue(fields, 'Applicable Holidays')) ??
      segmentationItem(user.segmentations, 'Applicable Holidays'),
    // Distillery /users payloads often omit Job Title; we only copy a real title-like field.
    jobTitle: jobTitleFromUser(fields, user.segmentations, user),
    seniority: firstNamedString(fields, user.segmentations, ['Seniority']),
    isManager: humandIsManager(
      firstNamedString(fields, user.segmentations, [
        'Management Position',
        'Is Manager',
        'People Manager',
      ]),
    ),
    managerInternalId: humandBossInternalId(user),
    humandUserId: typeof user.id === 'number' ? user.id : null,
    employeeInternalId: asString(user.employeeInternalId)?.toLowerCase() ?? email,
    salaryAmount,
    salaryPeriod: 'MONTHLY',
    currency: asString(fieldValue(fields, 'Currency 1')) ?? (annual !== null ? 'USD' : null),
  };
}

export function matchHolidayCalendarId(
  hint: string | null,
  country: string | null,
  calendars: HolidayCalendarRow[],
): string | null {
  if (calendars.length === 0) {
    return null;
  }
  const hintFold = hint ? fold(hint) : '';
  const countryCode = country ?? (hint ? normalizeCountryCode(hint) : null);
  const scored = calendars
    .map((calendar) => {
      const nameFold = fold(calendar.name);
      let score = 0;
      if (hintFold && (nameFold.includes(hintFold) || hintFold.includes(nameFold))) {
        score += 4;
      }
      if (countryCode && calendar.countries.includes(countryCode)) {
        score += 3;
      }
      if (countryCode && nameFold.includes(countryCode)) {
        score += 2;
      }
      if (hintFold.includes('ARGENTINA') && (nameFold.includes('ARGENTINA') || calendar.countries.includes('AR'))) {
        score += 3;
      }
      if (hintFold.includes('MEXICO') && (nameFold.includes('MEXICO') || calendar.countries.includes('MX'))) {
        score += 3;
      }
      if (
        (hintFold.includes('UNITEDSTATES') || hintFold === 'USHOLIDAYS' || hintFold.endsWith('USHOLIDAYS')) &&
        (nameFold.includes('US') || calendar.countries.includes('US'))
      ) {
        score += 3;
      }
      return { id: calendar.id, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored[0]?.id ?? null;
}

export function mapHumandTimeOff(raw: unknown): HumandTimeOffDraft | null {
  const item = asRecord(raw);
  if (!item) {
    return null;
  }
  const state = (asString(item.state) ?? '').toUpperCase();
  if (state && state !== 'APPROVED') {
    return null;
  }
  const creator = asRecord(item.creator);
  const issuer = asRecord(item.issuer);
  const email =
    asString(creator?.email)?.toLowerCase() ??
    asString(creator?.employeeInternalId)?.toLowerCase() ??
    asString(issuer?.email)?.toLowerCase() ??
    asString(issuer?.employeeInternalId)?.toLowerCase();
  if (!email || !email.includes('@')) {
    return null;
  }
  const from = asRecord(item.from);
  const to = asRecord(item.to);
  const startDate = isoDate(from?.date);
  const endDate = isoDate(to?.date) ?? startDate;
  if (!startDate || !endDate) {
    return null;
  }
  const policy = asRecord(item.policyType);
  const category = (asString(policy?.category) ?? '').toUpperCase();
  const policyName = asString(policy?.name);
  const type =
    category === 'ILLNESS' || /sick|medical/i.test(policyName ?? '')
      ? 'Sick Leave'
      : category === 'VACATION' || /vacation|pto|annual/i.test(policyName ?? '')
        ? 'PTO / Vacation'
        : policyName || 'PTO / Vacation';
  const fromType = (asString(from?.consumptionType) ?? 'FULL_DAY').toUpperCase();
  const toType = (asString(to?.consumptionType) ?? fromType).toUpperCase();
  const half = fromType.includes('HALF') || toType.includes('HALF');
  return {
    email,
    startDate,
    endDate,
    type,
    minutes: half ? 240 : 480,
    requestId: typeof item.id === 'number' ? item.id : null,
  };
}

export function timeOffIsStale(entry: HumandTimeOffDraft, cutoffIso: string): boolean {
  return entry.endDate < cutoffIso && entry.startDate < cutoffIso;
}
