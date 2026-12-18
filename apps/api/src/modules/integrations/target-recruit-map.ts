import {
  ACCOUNT_CORE_SOQL_FIELDS,
  CLOSING_REPORT_SOBJECT_CANDIDATES,
  CLOSING_REPORT_CORE_SOQL_FIELDS,
  CONTACT_CORE_SOQL_FIELDS,
  DOCUMENTED_TR1_REST_PATHS,
  JOB_CORE_SOQL_FIELDS,
  JOB_SOBJECT_CANDIDATES,
  OPTIONAL_ACCOUNT_FIELDS,
  OPTIONAL_CLOSING_REPORT_FIELDS,
  OPTIONAL_CONTACT_FIELDS,
  OPTIONAL_TIMESHEET_HOUR_FIELDS,
  OPTIONAL_TR1_JOB_FIELDS,
  TARGET_RECRUIT_OBJECTS,
  TIMESHEET_HOUR_CORE_SOQL_FIELDS,
  TIMESHEET_SOBJECT_CANDIDATES,
} from './target-recruit-inventory.js';

export type TargetRecruitOasSummary = {
  fetchedAt: string;
  paths: string[];
  objects: string[];
  fieldsByObject: Record<string, string[]>;
};

export type TargetRecruitJobDraft = {
  externalId: string;
  title: string;
  description: string | null;
  status: 'DRAFT' | 'OPEN' | 'ON_HOLD' | 'CLOSED';
  employmentType: 'FULL_TIME' | 'CONTRACT';
  openings: number;
  location: string | null;
  compensationMin: number | null;
  compensationMax: number | null;
};

export type TargetRecruitCandidateDraft = {
  externalId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  location: string | null;
  currentTitle: string | null;
  linkedinUrl: string | null;
  source: 'TARGET_RECRUIT';
};

export type TargetRecruitAccountDraft = {
  externalId: string;
  name: string;
  website: string | null;
  phone: string | null;
  industry: string | null;
  country: string | null;
  accountType: string | null;
  accountCode: string | null;
  shortName: string | null;
  billingAddress: string | null;
  notes: string | null;
  employeeCount: number | null;
  annualRevenue: number | null;
  size: string | null;
  clientStatus: string | null;
  leadChannel: string | null;
  salesRegion: string | null;
};

export type TargetRecruitDeliveryJobDraft = {
  externalId: string;
  name: string;
  description: string | null;
  accountExternalId: string | null;
  status: 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';
  startDate: string | null;
  endDate: string | null;
};

export type TargetRecruitAllocationDraft = {
  externalId: string;
  jobExternalId: string | null;
  accountExternalId: string | null;
  talentEmail: string | null;
  startDate: string;
  endDate: string | null;
  percent: number;
  billingRate: number | null;
  costRate: number | null;
  status: 'ACTIVE' | 'ENDED';
};

export type TargetRecruitHourDraft = {
  externalId: string;
  workDate: string;
  minutes: number;
  jobExternalId: string | null;
  talentEmail: string | null;
  description: string | null;
};

export function normalizeSalesforceInstanceUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    throw new Error('Save a Salesforce instance URL first.');
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error('Salesforce instance URL is invalid.');
  }
  if (!parsed.hostname) {
    throw new Error('Salesforce instance URL is invalid.');
  }
  return `https://${parsed.hostname.toLowerCase()}`;
}

export function salesforceAuthorizationHeader(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Save a Salesforce API key first.');
  }
  if (/^bearer\s+/i.test(trimmed)) {
    return trimmed;
  }
  return `Bearer ${trimmed}`;
}

export function redactSecret(text: string, secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) {
    return text;
  }
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(escaped, 'g'), '[redacted]');
}

export function parseOasSummary(raw: string | undefined): TargetRecruitOasSummary | null {
  if (!raw?.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const row = parsed as Record<string, unknown>;
    return {
      fetchedAt: typeof row.fetchedAt === 'string' ? row.fetchedAt : '',
      paths: Array.isArray(row.paths) ? row.paths.filter((item): item is string => typeof item === 'string') : [],
      objects: Array.isArray(row.objects)
        ? row.objects.filter((item): item is string => typeof item === 'string')
        : [],
      fieldsByObject: asStringArrayMap(row.fieldsByObject),
    };
  } catch {
    return null;
  }
}

export function summarizeOas(raw: unknown, fetchedAt = new Date().toISOString()): TargetRecruitOasSummary {
  const row = asRecord(raw);
  const paths: string[] = [];
  const objects = new Set<string>(Object.keys(TARGET_RECRUIT_OBJECTS));
  const fieldsByObject: Record<string, string[]> = {};

  const pathMap = asRecord(row?.paths);
  if (pathMap) {
    for (const path of Object.keys(pathMap)) {
      paths.push(path);
    }
  }

  const schemas = asRecord(asRecord(row?.components)?.schemas) ?? asRecord(row?.definitions);
  if (schemas) {
    for (const [name, schema] of Object.entries(schemas)) {
      objects.add(name);
      const props = asRecord(asRecord(schema)?.properties);
      if (props) {
        fieldsByObject[name] = Object.keys(props).slice(0, 100);
      }
    }
  }

  return mergeDiscoveredPaths({
    fetchedAt,
    paths: unique(paths).slice(0, 200),
    objects: [...objects].slice(0, 100),
    fieldsByObject,
  });
}

/** Union documented TR1 paths with OAS-discovered paths. Never invent extra Apex routes. */
export function mergeDiscoveredPaths(summary: TargetRecruitOasSummary): TargetRecruitOasSummary {
  return {
    ...summary,
    paths: unique([...DOCUMENTED_TR1_REST_PATHS, ...summary.paths]),
    objects: unique([...Object.keys(TARGET_RECRUIT_OBJECTS), ...summary.objects]),
  };
}

export function soqlFieldsForJob(
  summary: TargetRecruitOasSummary | null,
  sobject = 'TR1__Job__c',
): string[] {
  return selectSoqlFields([...JOB_CORE_SOQL_FIELDS], OPTIONAL_TR1_JOB_FIELDS, summary, sobject);
}

export function soqlFieldsForContact(summary: TargetRecruitOasSummary | null): string[] {
  return selectSoqlFields([...CONTACT_CORE_SOQL_FIELDS], OPTIONAL_CONTACT_FIELDS, summary, 'Contact');
}

export function soqlFieldsForAccount(summary: TargetRecruitOasSummary | null): string[] {
  return selectSoqlFields([...ACCOUNT_CORE_SOQL_FIELDS], OPTIONAL_ACCOUNT_FIELDS, summary, 'Account');
}

export function soqlFieldsForClosingReport(
  summary: TargetRecruitOasSummary | null,
  sobject = 'TR1__Closing_Report__c',
): string[] {
  return selectSoqlFields(
    [...CLOSING_REPORT_CORE_SOQL_FIELDS],
    OPTIONAL_CLOSING_REPORT_FIELDS,
    summary,
    sobject,
  );
}

export function soqlFieldsForTimesheetHours(
  summary: TargetRecruitOasSummary | null,
  sobject: string,
): string[] {
  return selectSoqlFields(
    [...TIMESHEET_HOUR_CORE_SOQL_FIELDS],
    OPTIONAL_TIMESHEET_HOUR_FIELDS,
    summary,
    sobject,
  );
}

export function timesheetHourSobjects(summary: TargetRecruitOasSummary | null): string[] {
  const fromOas = (summary?.objects ?? []).filter((name) =>
    /timesheet|timecard|time.?entry|hours/i.test(name),
  );
  return unique([...fromOas, ...TIMESHEET_SOBJECT_CANDIDATES]);
}

function isJobLikeSobject(name: string): boolean {
  if (/timesheet|hour|entry|closing|contact|account/i.test(name)) {
    return false;
  }
  return /job|vacanc|opening|requisition/i.test(name);
}

function isClosingReportLikeSobject(name: string): boolean {
  return /closing.?report|placement|assignment/i.test(name) && !/timesheet/i.test(name);
}

function sobjectsAvailableInOrg(candidates: string[], described: string[]): string[] {
  if (described.length === 0) {
    return candidates;
  }
  const allowed = new Set(described);
  return candidates.filter((name) => allowed.has(name));
}

export function jobSobjects(summary: TargetRecruitOasSummary | null, described: string[] = []): string[] {
  const fromDescribed = described.filter(isJobLikeSobject);
  const fromOas = (summary?.objects ?? []).filter(isJobLikeSobject);
  const merged = unique([...fromDescribed, ...fromOas, ...JOB_SOBJECT_CANDIDATES]);
  const available = sobjectsAvailableInOrg(merged, described);
  return available.length > 0 ? available : fromDescribed;
}

export function closingReportSobjects(
  summary: TargetRecruitOasSummary | null,
  described: string[] = [],
): string[] {
  const fromDescribed = described.filter(isClosingReportLikeSobject);
  const fromOas = (summary?.objects ?? []).filter(isClosingReportLikeSobject);
  const merged = unique([...fromDescribed, ...fromOas, ...CLOSING_REPORT_SOBJECT_CANDIDATES]);
  const available = sobjectsAvailableInOrg(merged, described);
  return available.length > 0 ? available : fromDescribed;
}

function selectSoqlFields(
  core: string[],
  optional: readonly string[],
  summary: TargetRecruitOasSummary | null,
  objectName: string,
): string[] {
  const known = new Set([
    ...(summary?.fieldsByObject[objectName] ?? []),
    ...(summary?.fieldsByObject[objectName.replace('__c', '')] ?? []),
  ]);
  const extra = optional.filter((field) => {
    if (known.size === 0) {
      return true;
    }
    const leaf = field.includes('.') ? field.slice(field.lastIndexOf('.') + 1) : field;
    return known.has(field) || known.has(leaf);
  });
  return unique([...core, ...extra]);
}

export function stripInvalidSoqlField(fields: string[], errorMessage: string): string[] | null {
  const match = errorMessage.match(/No such column '([^']+)'/i) ?? errorMessage.match(/INVALID_FIELD[\s\S]*?(\w+__c)/i);
  const field = match?.[1];
  if (!field) {
    return null;
  }
  const next = fields.filter((item) => item !== field && !item.endsWith(`.${field}`));
  return next.length < fields.length ? next : null;
}

export function mapTargetRecruitJob(raw: unknown): TargetRecruitJobDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = asString(row.Id);
  const title =
    asString(row.TR1__Job_Title__c) ??
    asString(row.TR1__External_Job_Title__c) ??
    asString(row.Name);
  if (!externalId || !title) {
    return null;
  }
  const city = asString(row.TR1__City__c);
  const region = asString(row.TR1__State_Area__c);
  const country = asString(row.TR1__Country__c);
  const location = [city, region, country].filter(Boolean).join(', ') || null;
  return {
    externalId,
    title,
    description: asString(row.TR1__Job_Description__c),
    status: mapJobStatus(asString(row.TR1__Status__c)),
    employmentType: mapEmploymentType(asString(row.TR1__Job_Type__c)),
    openings: asPositiveInt(row.TR1__Number_of_Openings__c) ?? 1,
    location,
    compensationMin: asPositiveInt(row.TR1__Minimum_Salary__c),
    compensationMax: asPositiveInt(row.TR1__Maximum_Salary__c),
  };
}

export function mapTargetRecruitCandidate(raw: unknown): TargetRecruitCandidateDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const recordType = recordTypeName(row);
  if (isClientContactRecordType(recordType)) {
    return null;
  }
  const externalId = asString(row.Id);
  const email = asString(row.Email)?.toLowerCase() ?? null;
  if (!externalId || !email || !email.includes('@')) {
    return null;
  }
  const name = asString(row.Name) ?? '';
  const [fallbackFirst, ...rest] = name.split(/\s+/);
  return {
    externalId,
    firstName: asString(row.FirstName) ?? fallbackFirst ?? 'Unknown',
    lastName: asString(row.LastName) ?? (rest.join(' ') || 'Candidate'),
    email,
    phone: asString(row.Phone),
    location: [asString(row.MailingCity), asString(row.MailingCountry)].filter(Boolean).join(', ') || null,
    currentTitle: asString(row.Title),
    linkedinUrl: asString(row.TR1__LinkedIn__c),
    source: 'TARGET_RECRUIT',
  };
}

export function mapTargetRecruitAccount(raw: unknown): TargetRecruitAccountDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = salesforceId(row.Id) ?? asString(row.Id);
  const name = asString(row.Name);
  if (!externalId || !name) {
    return null;
  }
  const street = asString(row.BillingStreet);
  const city = asString(row.BillingCity);
  const state = asString(row.BillingState);
  const zip = asString(row.BillingPostalCode);
  const billingAddress = [street, city, state, zip].filter(Boolean).join(', ') || null;
  const employees = asPositiveInt(row.NumberOfEmployees);
  return {
    externalId,
    name,
    website: asString(row.Website),
    phone: asString(row.Phone),
    industry: asString(row.Industry),
    country: asString(row.BillingCountry) ?? asString(row.ShippingCountry),
    accountType: asString(row.Type),
    accountCode: asString(row.AccountNumber),
    shortName: asString(row.Site),
    billingAddress,
    notes: asString(row.Description),
    employeeCount: employees,
    annualRevenue: asNumber(row.AnnualRevenue),
    size: employees != null ? String(employees) : asString(row.Sic),
    clientStatus: asString(row.Rating),
    leadChannel: asString(row.AccountSource),
    salesRegion: state,
  };
}

export function mapTargetRecruitDeliveryJob(raw: unknown): TargetRecruitDeliveryJobDraft | null {
  const job = mapTargetRecruitJob(raw);
  if (!job) {
    return null;
  }
  const row = asRecord(raw) ?? {};
  return {
    externalId: job.externalId,
    name: job.title,
    description: job.description,
    accountExternalId: salesforceId(row.TR1__Account__c),
    status: mapDeliveryStatus(job.status),
    startDate: isoDate(row.TR1__Open_Date__c),
    endDate: isoDate(row.TR1__Closed_Date__c),
  };
}

export function mapTargetRecruitAllocation(raw: unknown): TargetRecruitAllocationDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = salesforceId(row.Id) ?? asString(row.Id);
  const startDate = isoDate(row.TR1__Start_Date__c) ?? isoDate(row.LastModifiedDate)?.slice(0, 10);
  if (!externalId || !startDate) {
    return null;
  }
  const endDate = isoDate(row.TR1__End_Date__c);
  const statusFold = fold(asString(row.TR1__Status__c) ?? '');
  const ended =
    Boolean(endDate && endDate < new Date().toISOString().slice(0, 10)) ||
    statusFold.includes('END') ||
    statusFold.includes('CLOSE') ||
    statusFold.includes('INACTIVE');
  return {
    externalId,
    jobExternalId: salesforceId(row.TR1__Job__c),
    accountExternalId: salesforceId(row.TR1__Account__c),
    talentEmail: relatedEmail(row, [
      'TR1__Candidate__r',
      'TR1__Person_Placed__r',
    ]),
    startDate,
    endDate,
    percent: clampPercent(asPositiveInt(row.TR1__Percent_Allocated__c) ?? 100),
    billingRate: asPositiveInt(row.TR1__Bill_Rate__c),
    costRate: asPositiveInt(row.TR1__Pay_Rate__c),
    status: ended ? 'ENDED' : 'ACTIVE',
  };
}

export function mapTargetRecruitHour(raw: unknown): TargetRecruitHourDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = salesforceId(row.Id) ?? asString(row.Id);
  const workDate =
    isoDate(row.TR1__Date__c) ?? isoDate(row.Date__c) ?? isoDate(row.Work_Date__c);
  const hours =
    asNumber(row.TR1__Hours__c) ?? asNumber(row.Hours__c) ?? asNumber(row.TR1__Total_Hours__c);
  if (!externalId || !workDate || hours == null || hours <= 0) {
    return null;
  }
  return {
    externalId,
    workDate,
    minutes: Math.round(hours * 60),
    jobExternalId: salesforceId(row.TR1__Job__c),
    talentEmail: relatedEmail(row, [
      'TR1__Candidate__r',
      'TR1__Contact__r',
      'TR1__Employee__r',
      'TR1__Consultant__r',
      'TR1__Person__r',
    ]),
    description: asString(row.TR1__Comments__c) ?? asString(row.TR1__Notes__c) ?? asString(row.Name),
  };
}

export function mapDeliveryStatus(
  status: TargetRecruitJobDraft['status'],
): TargetRecruitDeliveryJobDraft['status'] {
  if (status === 'ON_HOLD') {
    return 'ON_HOLD';
  }
  if (status === 'CLOSED') {
    return 'COMPLETED';
  }
  if (status === 'DRAFT') {
    return 'PLANNED';
  }
  return 'ACTIVE';
}

export function isClientContactRecordType(name: string | null): boolean {
  if (!name) {
    return false;
  }
  const folded = fold(name);
  if (folded.includes('CANDIDATE') || folded.includes('APPLICANT') || folded.includes('RECRUIT')) {
    return false;
  }
  return (
    folded.includes('CLIENT') ||
    folded.includes('HIRINGMANAGER') ||
    folded.includes('ACCOUNTCONTACT') ||
    folded === 'CONTACT'
  );
}

function mapJobStatus(raw: string | null): TargetRecruitJobDraft['status'] {
  const folded = fold(raw ?? '');
  if (!folded) {
    return 'OPEN';
  }
  if (folded.includes('HOLD') || folded.includes('PAUSE')) {
    return 'ON_HOLD';
  }
  if (
    folded.includes('CLOSE') ||
    folded.includes('FILL') ||
    folded.includes('INACTIVE') ||
    folded.includes('CANCEL')
  ) {
    return 'CLOSED';
  }
  if (folded.includes('DRAFT') || folded.includes('PENDING')) {
    return 'DRAFT';
  }
  return 'OPEN';
}

function mapEmploymentType(raw: string | null): 'FULL_TIME' | 'CONTRACT' {
  const folded = fold(raw ?? '');
  if (folded.includes('CONTRACT') || folded.includes('TEMP') || folded.includes('C2H')) {
    return 'CONTRACT';
  }
  return 'FULL_TIME';
}

function recordTypeName(row: Record<string, unknown>): string | null {
  const nested = asRecord(row.RecordType);
  return asString(nested?.Name) ?? asString(row['RecordType.Name']);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asStringArrayMap(value: unknown): Record<string, string[]> {
  const row = asRecord(value);
  if (!row) {
    return {};
  }
  const result: Record<string, string[]> = {};
  for (const [key, item] of Object.entries(row)) {
    if (Array.isArray(item)) {
      result[key] = item.filter((entry): entry is string => typeof entry === 'string');
    }
  }
  return result;
}

function salesforceId(value: unknown): string | null {
  const text = asString(value);
  if (text) {
    return text;
  }
  const nested = asRecord(value);
  return nested ? asString(nested.Id) : null;
}

function relatedEmail(row: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const nested = asRecord(row[key]);
    const email = asString(nested?.Email)?.toLowerCase();
    if (email?.includes('@')) {
      return email;
    }
    const dotted = asString(row[`${key}.Email`])?.toLowerCase();
    if (dotted?.includes('@')) {
      return dotted;
    }
  }
  return null;
}

function isoDate(value: unknown): string | null {
  const text = asString(value);
  if (!text) {
    return null;
  }
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(1, value));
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

function asString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  const text = asString(value);
  if (!text) {
    return null;
  }
  const parsed = Number(text.replace(/,/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}
