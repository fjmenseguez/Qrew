import {
  ACCOUNT_CORE_SOQL_FIELDS,
  APPLICANT_CORE_SOQL_FIELDS,
  APPLICANT_SOBJECT_CANDIDATES,
  CLOSING_REPORT_SOBJECT_CANDIDATES,
  CLOSING_REPORT_CORE_SOQL_FIELDS,
  CONTACT_CORE_SOQL_FIELDS,
  DOCUMENTED_TR1_REST_PATHS,
  JOB_CORE_SOQL_FIELDS,
  JOB_SOBJECT_CANDIDATES,
  OPTIONAL_APPLICANT_FIELDS,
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
  accountExternalId: string | null;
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
  billRate: number | null;
};

export type TargetRecruitAllocationDraft = {
  externalId: string;
  jobExternalId: string | null;
  accountExternalId: string | null;
  talentEmail: string | null;
  talentFirstName: string | null;
  talentLastName: string | null;
  startDate: string;
  endDate: string | null;
  percent: number;
  billingRate: number | null;
  costRate: number | null;
  status: 'ACTIVE' | 'ENDED';
};

export type TargetRecruitApplicantDraft = {
  externalId: string;
  jobExternalId: string | null;
  stageKey: string;
  candidate: TargetRecruitCandidateDraft;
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

export function soqlFieldsForApplicant(
  summary: TargetRecruitOasSummary | null,
  sobject = 'AVTRRT__Job_Applicant__c',
): string[] {
  return selectSoqlFields([...APPLICANT_CORE_SOQL_FIELDS], OPTIONAL_APPLICANT_FIELDS, summary, sobject);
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

export function timesheetHourSobjects(
  summary: TargetRecruitOasSummary | null,
  described: string[] = [],
): string[] {
  const fromDescribed = described.filter(
    (name) => /timesheet/i.test(name) && !isNoiseSobject(name) && !/CustomSettings/i.test(name),
  );
  const fromOas = (summary?.objects ?? []).filter(
    (name) => /timesheet|timecard|time.?entry|hours/i.test(name) && !isNoiseSobject(name),
  );
  const merged = unique([...TIMESHEET_SOBJECT_CANDIDATES, ...fromDescribed, ...fromOas]);
  const available = sobjectsAvailableInOrg(merged, described);
  return available.length > 0 ? available : fromDescribed;
}

export function isNoiseSobject(name: string): boolean {
  return (
    /__(Feed|History|Share|ChangeEvent)$/i.test(name) ||
    name.endsWith('__mdt') ||
    /BatchJob|AsyncApexJob|CronJob|Document_Job|Mass_Update|Additional_Button|Broadcast|Opportunity_To_Job|Sales_Opportunity|AutoSyncJob|JobFieldsAndV|Job_State_Automation|Access_To_Import|Import_Timesheet/i.test(
      name,
    )
  );
}

function isJobLikeSobject(name: string): boolean {
  if (isNoiseSobject(name)) {
    return false;
  }
  if (/timesheet|hour|entry|closing|contact|account|applicant|placement|search/i.test(name)) {
    return false;
  }
  return (
    name === 'AVTRRT__Job__c' ||
    name === 'TR1__Job__c' ||
    name === 'Job__c' ||
    name === 'TR1__Vacancy__c' ||
    /__Job__c$/i.test(name)
  );
}

function isApplicantLikeSobject(name: string): boolean {
  if (isNoiseSobject(name) || /timesheet|placement|closing/i.test(name)) {
    return false;
  }
  return (
    name === 'AVTRRT__Job_Applicant__c' ||
    /job.?applicant|__Application__c$/i.test(name)
  );
}

function isClosingReportLikeSobject(name: string): boolean {
  if (isNoiseSobject(name) || /timesheet/i.test(name)) {
    return false;
  }
  return (
    name === 'AVTRRT__Placement__c' ||
    /closing.?report|__Placement__c$/i.test(name)
  );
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
  const merged = unique([...JOB_SOBJECT_CANDIDATES, ...fromDescribed, ...fromOas]);
  const available = sobjectsAvailableInOrg(merged, described);
  return available.length > 0 ? available : fromDescribed;
}

export function applicantSobjects(
  summary: TargetRecruitOasSummary | null,
  described: string[] = [],
): string[] {
  const fromDescribed = described.filter(isApplicantLikeSobject);
  const fromOas = (summary?.objects ?? []).filter(isApplicantLikeSobject);
  const merged = unique([...APPLICANT_SOBJECT_CANDIDATES, ...fromDescribed, ...fromOas]);
  const available = sobjectsAvailableInOrg(merged, described);
  return available.length > 0 ? available : fromDescribed;
}

export function closingReportSobjects(
  summary: TargetRecruitOasSummary | null,
  described: string[] = [],
): string[] {
  const fromDescribed = described.filter(isClosingReportLikeSobject);
  const fromOas = (summary?.objects ?? []).filter(isClosingReportLikeSobject);
  const merged = unique([...CLOSING_REPORT_SOBJECT_CANDIDATES, ...fromDescribed, ...fromOas]);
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

export type SalesforceDescribeLite = {
  fields: string[];
  relationshipNames?: string[];
  lookups?: Array<{ name: string; relationshipName: string; referenceTo: string[] }>;
};

export function filterSoqlFieldsForDescribedObject(
  fields: string[],
  described: SalesforceDescribeLite,
): string[] {
  if (described.fields.length === 0) {
    return fields;
  }
  const fieldSet = new Set(described.fields);
  const lookups = described.lookups ?? [];
  const relationshipByLookup = new Map(lookups.map((item) => [item.name, item.relationshipName]));
  const relationshipSet = new Set([
    ...(described.relationshipNames ?? []),
    ...lookups.map((item) => item.relationshipName),
  ]);
  const rewritten = fields.flatMap((field) => {
    if (!field.includes('.')) {
      return fieldSet.has(field) ? [field] : [];
    }
    const dot = field.indexOf('.');
    const relationship = field.slice(0, dot);
    const rest = field.slice(dot + 1);
    const lookup = relationship.endsWith('__r') ? `${relationship.slice(0, -3)}__c` : `${relationship}Id`;
    const actual = relationshipByLookup.get(lookup) ?? relationshipByLookup.get(relationship);
    if (actual) {
      return [`${actual}.${rest}`];
    }
    if (relationshipSet.has(relationship) || fieldSet.has(lookup)) {
      return [field];
    }
    return [];
  });
  const extras: string[] = [];
  for (const lookup of lookups) {
    if (!isPersonLookup(lookup.referenceTo, lookup.name, lookup.relationshipName)) {
      continue;
    }
    extras.push(
      `${lookup.relationshipName}.Email`,
      `${lookup.relationshipName}.AVTRRT__Email__c`,
      `${lookup.relationshipName}.FirstName`,
      `${lookup.relationshipName}.LastName`,
      `${lookup.relationshipName}.Name`,
    );
  }
  return unique([...rewritten, ...extras]);
}

export async function expandRelatedPersonEmailFields(
  client: { describeSobject: (name: string) => Promise<SalesforceDescribeLite> },
  fields: string[],
  described: SalesforceDescribeLite,
): Promise<string[]> {
  const extras: string[] = pickRelatedEmailFields(described.fields);
  const emailFieldsByObject = new Map<string, string[]>();
  for (const lookup of described.lookups ?? []) {
    if (!isPersonLookup(lookup.referenceTo, lookup.name, lookup.relationshipName)) {
      continue;
    }
    const target = lookup.referenceTo[0];
    if (target && !emailFieldsByObject.has(target)) {
      try {
        const related = await client.describeSobject(target);
        emailFieldsByObject.set(target, pickRelatedEmailFields(related.fields));
      } catch {
        emailFieldsByObject.set(target, ['Email', 'AVTRRT__Email__c']);
      }
    }
    const relatedEmails = (target ? emailFieldsByObject.get(target) : null) ?? [
      'Email',
      'AVTRRT__Email__c',
    ];
    if (relatedEmails.length === 0) {
      relatedEmails.push('Email', 'AVTRRT__Email__c');
    }
    for (const name of relatedEmails) {
      extras.push(`${lookup.relationshipName}.${name}`);
    }
    const lookupNames = `${lookup.name} ${lookup.relationshipName}`;
    if (/job.?applicant|\bapplicant__/i.test(lookupNames) && !/deal.?sheet/i.test(lookupNames)) {
      extras.push(
        `${lookup.relationshipName}.AVTRRT__Candidate_Email__c`,
        `${lookup.relationshipName}.AVTRRT__Home_Email__c`,
        `${lookup.relationshipName}.AVTRRT__Contact_Candidate__r.Email`,
        `${lookup.relationshipName}.AVTRRT__Contact_Candidate__r.AVTRRT__Email__c`,
        `${lookup.relationshipName}.AVTRRT__Contact_Candidate__r.AVTRRT__Home_Email__c`,
        `${lookup.relationshipName}.AVTRRT__Contact_Candidate__r.AVTRRT__Work_Email__c`,
      );
    }
  }
  return unique([...fields, ...extras]);
}

const PREFERRED_EMAIL_FIELDS = [
  'Email',
  'AVTRRT__Email__c',
  'AVTRRT__Home_Email__c',
  'AVTRRT__Work_Email__c',
  'AVTRRT__Personal_Email__c',
  'AVTRRT__Candidate_Email__c',
  'AVTRRT__New_Email__c',
  'AVTRRT__Other_Emails__c',
  'DaScoopComposer__Email_2__c',
  'npe01__HomeEmail__c',
  'npe01__WorkEmail__c',
  'npe01__AlternateEmail__c',
  'FCMS__Profile_Manager_Email__c',
] as const;

export function pickRelatedEmailFields(fields: string[]): string[] {
  const available = new Set(fields);
  const preferred = PREFERRED_EMAIL_FIELDS.filter((name) => available.has(name));
  const rest = fields.filter((name) => isLikelyEmailAddressField(name) && !preferred.includes(name as (typeof PREFERRED_EMAIL_FIELDS)[number]));
  return unique([...preferred, ...rest]).slice(0, 16);
}

export function isLikelyEmailAddressField(name: string): boolean {
  if (!/e-?mail/i.test(name)) {
    return false;
  }
  if (
    /bounce|opted.?out|opt.?out|sent|reason|status|template|package|domain|alert|datetime|(^|_)date|_date_|counter|count|valid|outbound|groove|login|recruiter|hiring.?manager/i.test(
      name,
    )
  ) {
    return false;
  }
  return name === 'Email' || /e-?mails?(_\d+)?__(c|r)$/i.test(name) || /e-?mail/i.test(name);
}

function isPersonLookup(referenceTo: string[], fieldName: string, relationshipName: string): boolean {
  const names = `${fieldName} ${relationshipName}`;
  if (/owner|createdby|lastmodified|recruiter|hiring.?manager/i.test(names)) {
    return false;
  }
  if (referenceTo.some((item) => /^(Contact)$/i.test(item) || /candidate|applicant|employee|consultant|talent/i.test(item))) {
    return true;
  }
  if (referenceTo.some((item) => /^User$/i.test(item)) && /candidate|applicant|employee|consultant|talent|person/i.test(names)) {
    return true;
  }
  return /contact|candidate|applicant|employee|consultant|person|talent|worker/i.test(names);
}

export function stripInvalidSoqlField(fields: string[], errorMessage: string): string[] | null {
  const relationship = errorMessage.match(/Didn't understand relationship '([^']+)'/i)?.[1];
  const column =
    errorMessage.match(/No such column '([^']+)'/i)?.[1] ??
    errorMessage.match(/INVALID_FIELD[\s\S]*?'([^']+)'/i)?.[1] ??
    errorMessage.match(/INVALID_FIELD[\s\S]*?(\w+__c)/i)?.[1];
  const token = relationship ?? column;
  if (!token) {
    return null;
  }
  const next = fields.filter((item) => {
    if (relationship) {
      return item !== token && !item.startsWith(`${token}.`);
    }
    return item !== token && !item.endsWith(`.${token}`);
  });
  return next.length < fields.length ? next : null;
}

export function mapTargetRecruitJob(raw: unknown): TargetRecruitJobDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = asString(row.Id);
  const title = firstString(row, [
    'AVTRRT__Job_Title__c',
    'AVTRRT__Job_Name__c',
    'TR1__Job_Title__c',
    'TR1__External_Job_Title__c',
    'Name',
  ]);
  if (!externalId || !title) {
    return null;
  }
  const city = firstString(row, ['AVTRRT__City__c', 'TR1__City__c']);
  const region = firstString(row, ['AVTRRT__State__c', 'TR1__State_Area__c']);
  const country = firstString(row, ['AVTRRT__Country__c', 'TR1__Country__c']);
  const location = [city, region, country].filter(Boolean).join(', ') || null;
  return {
    externalId,
    title,
    description: firstString(row, ['AVTRRT__Job_Description__c', 'AVTRRT__Description__c', 'TR1__Job_Description__c']),
    status: mapJobStatus(firstString(row, ['AVTRRT__Job_Status__c', 'AVTRRT__Status__c', 'TR1__Status__c'])),
    employmentType: mapEmploymentType(firstString(row, ['AVTRRT__Employment_Type__c', 'AVTRRT__Job_Type__c', 'TR1__Job_Type__c'])),
    openings: firstPositiveInt(row, ['AVTRRT__Number_of_Openings__c', 'AVTRRT__Openings__c', 'TR1__Number_of_Openings__c']) ?? 1,
    location,
    compensationMin: firstPositiveInt(row, ['AVTRRT__Min_Pay_Rate__c', 'AVTRRT__Min_Bill_Rate__c', 'TR1__Minimum_Salary__c']),
    compensationMax: firstPositiveInt(row, ['AVTRRT__Max_Pay_Rate__c', 'AVTRRT__Max_Bill_Rate__c', 'AVTRRT__Pay_Rate__c', 'TR1__Maximum_Salary__c']),
    accountExternalId: salesforceId(row.AVTRRT__Account__c) ?? salesforceId(row.AVTRRT__Account_Job__c) ?? salesforceId(row.TR1__Account__c),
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
  const email = emailFromRecord(row)?.toLowerCase() ?? asString(row.Email)?.toLowerCase() ?? null;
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
    linkedinUrl: firstString(row, ['AVTRRT__LinkedIn__c', 'TR1__LinkedIn__c']),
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
    accountExternalId: job.accountExternalId,
    status: mapDeliveryStatus(job.status),
    startDate: firstIsoDate(row, ['AVTRRT__Start_Date__c', 'AVTRRT__Open_Date__c', 'TR1__Open_Date__c']),
    endDate: firstIsoDate(row, ['AVTRRT__Close_Date__c', 'AVTRRT__End_Date__c', 'TR1__Closed_Date__c']),
    billRate: firstPositiveInt(row, ['AVTRRT__Bill_Rate__c', 'AVTRRT__Max_Bill_Rate__c', 'TR1__Maximum_Salary__c']),
  };
}

export function mapTargetRecruitApplicant(raw: unknown): TargetRecruitApplicantDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const fromContact = mapTargetRecruitCandidate(raw);
  const related = relatedPerson(row, [
    'AVTRRT__Contact_Candidate__r',
    'AVTRRT__Contact__r',
    'AVTRRT__Candidate__r',
    'AVTRRT__Applicant__r',
    'AVTRRT__Applicant_Deal_Sheet__r',
    'TR1__Applicant__r',
    'TR1__Candidate__r',
    'Contact__r',
  ]);
  const email = emailFromRecord(row) ?? fromContact?.email ?? related.email;
  const externalId = salesforceId(row.Id) ?? asString(row.Id);
  if (!externalId || !email?.includes('@')) {
    return null;
  }
  const name = asString(row.Name) ?? '';
  const [fallbackFirst, ...rest] = name.split(/\s+/);
  return {
    externalId,
    jobExternalId: salesforceId(row.AVTRRT__Job__c) ?? salesforceId(row.TR1__Job__c),
    stageKey: mapApplicantStage(firstString(row, ['AVTRRT__Status__c', 'AVTRRT__Stage__c', 'TR1__Status__c'])),
    candidate: {
      externalId:
        salesforceId(row.AVTRRT__Contact__c) ??
        salesforceId(row.AVTRRT__Candidate__c) ??
        fromContact?.externalId ??
        externalId,
      firstName: fromContact?.firstName ?? related.firstName ?? fallbackFirst ?? 'Unknown',
      lastName: fromContact?.lastName ?? related.lastName ?? (rest.join(' ') || 'Candidate'),
      email,
      phone: fromContact?.phone ?? null,
      location: fromContact?.location ?? null,
      currentTitle: fromContact?.currentTitle ?? null,
      linkedinUrl: fromContact?.linkedinUrl ?? null,
      source: 'TARGET_RECRUIT',
    },
  };
}

function mapApplicantStage(status: string | null): string {
  const folded = fold(status ?? '');
  if (/HIRE|PLACED|ACCEPT/.test(folded)) {
    return 'HIRED';
  }
  if (/REJECT|DECLIN/.test(folded)) {
    return 'REJECTED';
  }
  if (/WITHDRAW/.test(folded)) {
    return 'WITHDRAWN';
  }
  if (/OFFER/.test(folded)) {
    return 'OFFER';
  }
  if (/INTERVIEW/.test(folded)) {
    return 'INTERVIEW';
  }
  if (/SUBMIT/.test(folded)) {
    return 'SUBMITTED';
  }
  if (/SCREEN/.test(folded)) {
    return 'SCREENING';
  }
  return 'SOURCED';
}

export function mapTargetRecruitAllocation(raw: unknown): TargetRecruitAllocationDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = salesforceId(row.Id) ?? asString(row.Id);
  const startDate =
    firstIsoDate(row, ['AVTRRT__Start_Date__c', 'AVTRRT__Employee_Start_Date__c', 'TR1__Start_Date__c']) ??
    isoDate(row.LastModifiedDate)?.slice(0, 10);
  if (!externalId || !startDate) {
    return null;
  }
  const endDate = firstIsoDate(row, ['AVTRRT__End_Date__c', 'TR1__End_Date__c']);
  const statusFold = fold(firstString(row, ['AVTRRT__Placement_Status__c', 'AVTRRT__Status__c', 'TR1__Status__c']) ?? '');
  const ended =
    Boolean(endDate && endDate < new Date().toISOString().slice(0, 10)) ||
    statusFold.includes('END') ||
    statusFold.includes('CLOSE') ||
    statusFold.includes('INACTIVE') ||
    statusFold.includes('TERMINAT');
  const related = relatedPerson(row, [
    'AVTRRT__Contact_Candidate__r',
    'AVTRRT__Contact__r',
    'AVTRRT__Candidate__r',
    'AVTRRT__Job_Applicant__r',
    'AVTRRT__Applicant__r',
    'AVTRRT__Applicant_Deal_Sheet__r',
    'TR1__Candidate__r',
    'TR1__Person_Placed__r',
    'Contact__r',
  ]);
  return {
    externalId,
    jobExternalId: salesforceId(row.AVTRRT__Job__c) ?? salesforceId(row.TR1__Job__c),
    accountExternalId: salesforceId(row.AVTRRT__Account__c) ?? salesforceId(row.TR1__Account__c),
    talentEmail: related.email,
    talentFirstName: related.firstName,
    talentLastName: related.lastName,
    startDate,
    endDate,
    percent: clampPercent(firstPositiveInt(row, ['AVTRRT__Percent_Allocated__c', 'AVTRRT__Percent__c', 'TR1__Percent_Allocated__c']) ?? 100),
    billingRate: firstPositiveInt(row, ['AVTRRT__Bill_Rate__c', 'TR1__Bill_Rate__c']),
    costRate: firstPositiveInt(row, ['AVTRRT__Pay_Rate__c', 'AVTRRT__Salary__c', 'TR1__Pay_Rate__c']),
    status: ended ? 'ENDED' : 'ACTIVE',
  };
}

export function mapTargetRecruitHour(raw: unknown): TargetRecruitHourDraft | null {
  const row = asRecord(raw);
  if (!row) {
    return null;
  }
  const externalId = salesforceId(row.Id) ?? asString(row.Id);
  const workDate = firstIsoDate(row, [
    'TMS__Week_Start_Date__c',
    'TMS__Start_Date__c',
    'TMS__Date__c',
    'TMS__Week_End_Date__c',
    'TR1__Date__c',
    'Date__c',
    'Work_Date__c',
  ]);
  const hours =
    firstNumber(row, [
      'TMS__Total_Hours__c',
      'TMS__Regular_Hours__c',
      'TMS__Hours__c',
      'TR1__Hours__c',
      'Hours__c',
      'TR1__Total_Hours__c',
    ]) ?? 0;
  const overtime = firstNumber(row, ['TMS__OT_Hours__c', 'TMS__Overtime_Hours__c']) ?? 0;
  const totalHours = hours + overtime;
  if (!externalId || !workDate || totalHours <= 0) {
    return null;
  }
  return {
    externalId,
    workDate,
    minutes: Math.round(totalHours * 60),
    jobExternalId: salesforceId(row.TMS__Job__c) ?? salesforceId(row.AVTRRT__Job__c) ?? salesforceId(row.TR1__Job__c),
    talentEmail: relatedPerson(row, [
      'TMS__Contact__r',
      'TMS__Employee__r',
      'TMS__Consultant__r',
      'TR1__Candidate__r',
      'TR1__Contact__r',
      'TR1__Employee__r',
      'TR1__Consultant__r',
      'TR1__Person__r',
    ]).email,
    description: firstString(row, ['TMS__Comments__c', 'TMS__Notes__c', 'TR1__Comments__c', 'TR1__Notes__c', 'Name']),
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

function relatedPerson(
  row: Record<string, unknown>,
  keys: string[],
): { email: string | null; firstName: string | null; lastName: string | null } {
  for (const key of keys) {
    if (/recruiter|hiring.?manager/i.test(key)) {
      continue;
    }
    const fromKey = personFromValue(row[key], asString(row[`${key}.Email`]));
    if (fromKey.email) {
      return {
        email: fromKey.email,
        firstName: fromKey.firstName ?? asString(row[`${key}.FirstName`]),
        lastName: fromKey.lastName ?? asString(row[`${key}.LastName`]),
      };
    }
  }
  for (const [key, value] of Object.entries(row)) {
    if (key === 'attributes' || keys.includes(key) || /recruiter|hiring.?manager/i.test(key)) {
      continue;
    }
    const nested = personFromValue(value, null);
    if (nested.email) {
      return nested;
    }
    if (/email/i.test(key)) {
      const email = asString(value)?.toLowerCase();
      if (email?.includes('@')) {
        return { email, firstName: null, lastName: null };
      }
    }
  }
  return { email: null, firstName: null, lastName: null };
}

export function describeMissingTalentEmail(raw: unknown): string {
  const row = asRecord(raw);
  if (!row) {
    return 'Placement has no talent email (unreadable Salesforce row).';
  }
  const id = asString(row.Id) ?? '?';
  const keys = Object.keys(row).filter((key) => key !== 'attributes');
  const clues: string[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (
      key === 'attributes' ||
      !/email|contact|candidate|applicant|employee|consultant|person|talent|__r$/i.test(key)
    ) {
      continue;
    }
    const nested = asRecord(value);
    if (nested) {
      const nestedKeys = Object.keys(nested).filter((item) => item !== 'attributes');
      const emailFields = nestedKeys
        .filter((item) => /email/i.test(item))
        .map((item) => {
          const text = asString(nested[item]);
          if (!text) {
            return `${item}=empty`;
          }
          return `${item}=${text.includes('@') ? text.slice(0, 40) : 'no-@'}`;
        });
      clues.push(
        `${key}{${emailFields.join(', ') || nestedKeys.join(', ') || 'empty'}}`,
      );
      continue;
    }
    if (value == null || value === '') {
      clues.push(`${key}=empty`);
      continue;
    }
    clues.push(`${key}=${String(value).slice(0, 18)}`);
  }
  if (clues.length === 0) {
    return `Placement ${id} has no talent email. SELECT had no person/email fields (keys: ${keys.slice(0, 24).join(', ') || 'none'}).`;
  }
  return `Placement ${id} has no talent email. ${clues.slice(0, 12).join('; ')}`;
}

function personFromValue(
  value: unknown,
  fallbackEmail: string | null,
): { email: string | null; firstName: string | null; lastName: string | null } {
  const nested = asRecord(value);
  const email = (emailFromRecord(nested) ?? fallbackEmail)?.toLowerCase() ?? null;
  if (!email?.includes('@')) {
    return { email: null, firstName: null, lastName: null };
  }
  return {
    email,
    firstName: asString(nested?.FirstName) ?? asString(nested?.Name),
    lastName: asString(nested?.LastName),
  };
}

function firstEmailToken(value: unknown): string | null {
  const text = asString(value);
  if (!text) {
    return null;
  }
  const match = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match?.[0] ?? (text.includes('@') ? text : null);
}

function emailFromRecord(row: Record<string, unknown> | null): string | null {
  if (!row) {
    return null;
  }
  for (const key of PREFERRED_EMAIL_FIELDS) {
    const email = firstEmailToken(row[key]);
    if (email) {
      return email;
    }
  }
  for (const [key, value] of Object.entries(row)) {
    if (!isLikelyEmailAddressField(key)) {
      continue;
    }
    const email = firstEmailToken(value);
    if (email) {
      return email;
    }
  }
  return null;
}

function firstString(row: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = asString(row[key]);
    if (value) {
      return value;
    }
  }
  return null;
}

function firstNumber(row: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = asNumber(row[key]);
    if (value != null) {
      return value;
    }
  }
  return null;
}

function firstPositiveInt(row: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = asPositiveInt(row[key]);
    if (value != null) {
      return value;
    }
  }
  return null;
}

function firstIsoDate(row: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = isoDate(row[key]);
    if (value) {
      return value;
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
