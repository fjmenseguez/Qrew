/**
 * TargetRecruit / Bullhorn Recruitment Cloud (BH4SF) object and REST inventory.
 *
 * Jobs and Candidates are synced with Salesforce REST SOQL (`/services/data/v61.0/query`)
 * against the objects below. Do not invent extra TR1 Apex REST routes.
 *
 * Documented TR1 Apex REST only:
 * - GET /services/apexrest/TR1/api/v1/specifications/oas3
 * - GET /services/apexrest/TR1/api/v1/contacts/{contactId}/documents
 * - GET /services/apexrest/TR1/api/v1/contact-documents/{documentId}/public-url
 *
 * Object map (this milestone does not sync Account or Closing Report):
 * - Account → CRM Account
 * - Contact (candidate record type vs client) → Recruiting Candidate vs CRM Contact
 * - TR1__Job__c → Recruiting Job
 * - TR1__Closing_Report__c → Placement (not synced in this milestone)
 */

export const SALESFORCE_API_VERSION = 'v61.0';

export const TR1_OAS_PATH = '/services/apexrest/TR1/api/v1/specifications/oas3';

export const DOCUMENTED_TR1_REST_PATHS = [
  TR1_OAS_PATH,
  '/services/apexrest/TR1/api/v1/contacts/{contactId}/documents',
  '/services/apexrest/TR1/api/v1/contact-documents/{documentId}/public-url',
] as const;

export const TARGET_RECRUIT_OBJECTS = {
  Account: { qrew: 'CRM Account', sync: false },
  Contact: { qrew: 'Recruiting Candidate vs CRM Contact', sync: true },
  TR1__Job__c: { qrew: 'Recruiting Job', sync: true },
  TR1__Closing_Report__c: { qrew: 'Placement', sync: false },
} as const;

export type TargetRecruitObjectName = keyof typeof TARGET_RECRUIT_OBJECTS;

/** Always safe on Salesforce sObjects. */
export const STANDARD_SALESFORCE_FIELDS = [
  'Id',
  'Name',
  'Email',
  'FirstName',
  'LastName',
  'Phone',
  'Title',
  'LastModifiedDate',
] as const;

/**
 * Well-known TR1__Job__c fields (optional/try). Included in SOQL when present in
 * a stored OAS summary, or attempted and dropped if Salesforce returns INVALID_FIELD.
 */
export const OPTIONAL_TR1_JOB_FIELDS = [
  'TR1__Status__c',
  'TR1__Account__c',
  'TR1__Job_Title__c',
  'TR1__External_Job_Title__c',
  'TR1__Job_Description__c',
  'TR1__City__c',
  'TR1__State_Area__c',
  'TR1__Country__c',
  'TR1__Number_of_Openings__c',
  'TR1__Open_Date__c',
  'TR1__Closed_Date__c',
  'TR1__Minimum_Salary__c',
  'TR1__Maximum_Salary__c',
  'TR1__Job_Type__c',
] as const;

/** Optional Contact fields tried the same way. RecordType.Name distinguishes candidate vs client. */
export const OPTIONAL_CONTACT_FIELDS = [
  'MailingCity',
  'MailingCountry',
  'RecordType.Name',
  'TR1__Candidate_Status__c',
  'TR1__LinkedIn__c',
] as const;

export const JOB_CORE_SOQL_FIELDS = ['Id', 'Name', 'LastModifiedDate'] as const;
export const CONTACT_CORE_SOQL_FIELDS = [
  'Id',
  'Name',
  'FirstName',
  'LastName',
  'Email',
  'Phone',
  'Title',
  'LastModifiedDate',
] as const;
