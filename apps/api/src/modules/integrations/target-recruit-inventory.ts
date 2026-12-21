/**
 * Distillery Salesforce recruiting/time packages:
 * - AVTRRT__* Avature Recruiter (jobs, applicants, placements)
 * - TMS__* timesheets
 * TR1__* (Bullhorn TargetRecruit) is kept as a fallback for other orgs.
 *
 * Sync uses Salesforce REST SOQL (`/services/data/v61.0/query`). Do not invent Apex REST.
 * TR1 OAS is optional and 404s when the TR1 package is not installed.
 */

export const SALESFORCE_API_VERSION = 'v61.0';

export const TR1_OAS_PATH = '/services/apexrest/TR1/api/v1/specifications/oas3';

export const DOCUMENTED_TR1_REST_PATHS = [
  TR1_OAS_PATH,
  '/services/apexrest/TR1/api/v1/contacts/{contactId}/documents',
  '/services/apexrest/TR1/api/v1/contact-documents/{documentId}/public-url',
] as const;

export const TARGET_RECRUIT_OBJECTS = {
  Account: { qrew: 'CRM Account', sync: true },
  AVTRRT__Job__c: { qrew: 'Recruiting job + delivery project', sync: true },
  AVTRRT__Placement__c: { qrew: 'Allocation / placement', sync: true },
  TMS__Timesheet__c: { qrew: 'Timesheet hours', sync: true },
  AVTRRT__Job_Applicant__c: { qrew: 'Job applicant / submission', sync: true },
  Contact: { qrew: 'Contact (via placement/job lookups)', sync: false },
  TR1__Job__c: { qrew: 'Delivery project (TR1 orgs)', sync: true },
  TR1__Closing_Report__c: { qrew: 'Allocation (TR1 orgs)', sync: true },
} as const;

export const ACCOUNT_CORE_SOQL_FIELDS = ['Id', 'Name', 'LastModifiedDate'] as const;
export const OPTIONAL_ACCOUNT_FIELDS = [
  'Website',
  'Phone',
  'Fax',
  'Industry',
  'Type',
  'AccountNumber',
  'Site',
  'Description',
  'BillingStreet',
  'BillingCity',
  'BillingState',
  'BillingPostalCode',
  'BillingCountry',
  'ShippingCountry',
  'NumberOfEmployees',
  'AnnualRevenue',
  'AccountSource',
  'Rating',
  'Sic',
  'ParentId',
] as const;

export const OPTIONAL_CLOSING_REPORT_FIELDS = [
  'AVTRRT__Job__c',
  'AVTRRT__Account__c',
  'AVTRRT__Contact__c',
  'AVTRRT__Candidate__c',
  'AVTRRT__Start_Date__c',
  'AVTRRT__End_Date__c',
  'AVTRRT__Employee_Start_Date__c',
  'AVTRRT__Status__c',
  'AVTRRT__Placement_Status__c',
  'AVTRRT__Bill_Rate__c',
  'AVTRRT__Pay_Rate__c',
  'AVTRRT__Salary__c',
  'AVTRRT__Percent__c',
  'AVTRRT__Percent_Allocated__c',
  'Email',
  'AVTRRT__Email__c',
  'AVTRRT__Candidate_Email__c',
  'AVTRRT__Work_Email__c',
  'AVTRRT__Applicant__c',
  'AVTRRT__Applicant__r.Email',
  'AVTRRT__Applicant__r.AVTRRT__Email__c',
  'AVTRRT__Applicant__r.FirstName',
  'AVTRRT__Applicant__r.LastName',
  'AVTRRT__Job_Applicant__c',
  'AVTRRT__Job_Applicant__r.Email',
  'AVTRRT__Job_Applicant__r.AVTRRT__Email__c',
  'AVTRRT__Job_Applicant__r.AVTRRT__Candidate_Email__c',
  'AVTRRT__Job_Applicant__r.AVTRRT__Home_Email__c',
  'AVTRRT__Job_Applicant__r.AVTRRT__Contact_Candidate__r.Email',
  'AVTRRT__Job_Applicant__r.AVTRRT__Contact_Candidate__r.AVTRRT__Email__c',
  'AVTRRT__Job_Applicant__r.AVTRRT__Contact_Candidate__r.AVTRRT__Home_Email__c',
  'AVTRRT__Candidate__r.AVTRRT__Email__c',
  'AVTRRT__Contact__r.Email',
  'AVTRRT__Contact__r.FirstName',
  'AVTRRT__Contact__r.LastName',
  'AVTRRT__Contact__r.Name',
  'AVTRRT__Contact_Candidate__r.Email',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Home_Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Work_Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__New_Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Other_Emails__c',
  'AVTRRT__Contact_Candidate__r.DaScoopComposer__Email_2__c',
  'AVTRRT__Contact_Candidate__r.FirstName',
  'AVTRRT__Contact_Candidate__r.LastName',
  'AVTRRT__Candidate__r.Email',
  'AVTRRT__Candidate__r.FirstName',
  'AVTRRT__Candidate__r.LastName',
  'TR1__Job__c',
  'TR1__Account__c',
  'TR1__Candidate__c',
  'TR1__Person_Placed__c',
  'TR1__Start_Date__c',
  'TR1__End_Date__c',
  'TR1__Status__c',
  'TR1__Bill_Rate__c',
  'TR1__Pay_Rate__c',
  'TR1__Percent_Allocated__c',
  'TR1__Candidate__r.Email',
  'TR1__Person_Placed__r.Email',
  'Contact__r.Email',
  'Contact__r.FirstName',
  'Contact__r.LastName',
] as const;

export const CLOSING_REPORT_CORE_SOQL_FIELDS = ['Id', 'Name', 'LastModifiedDate'] as const;

export const JOB_SOBJECT_CANDIDATES = [
  'AVTRRT__Job__c',
  'TR1__Job__c',
  'Job__c',
  'TR1__Vacancy__c',
] as const;

export const APPLICANT_SOBJECT_CANDIDATES = [
  'AVTRRT__Job_Applicant__c',
  'TR1__Application__c',
  'Application__c',
  'TR1__Job_Applicant__c',
] as const;

export const OPTIONAL_APPLICANT_FIELDS = [
  'AVTRRT__Job__c',
  'AVTRRT__Contact__c',
  'AVTRRT__Candidate__c',
  'AVTRRT__Applicant__c',
  'AVTRRT__Status__c',
  'AVTRRT__Stage__c',
  'AVTRRT__Email__c',
  'AVTRRT__Home_Email__c',
  'AVTRRT__Work_Email__c',
  'Email',
  'AVTRRT__Contact__r.Email',
  'AVTRRT__Contact__r.FirstName',
  'AVTRRT__Contact__r.LastName',
  'AVTRRT__Contact_Candidate__r.Email',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Home_Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Work_Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__New_Email__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Other_Emails__c',
  'AVTRRT__Contact_Candidate__r.AVTRRT__Personal_Email__c',
  'AVTRRT__Contact_Candidate__r.DaScoopComposer__Email_2__c',
  'AVTRRT__Contact_Candidate__r.npe01__HomeEmail__c',
  'AVTRRT__Contact_Candidate__r.npe01__WorkEmail__c',
  'AVTRRT__Contact_Candidate__r.FirstName',
  'AVTRRT__Contact_Candidate__r.LastName',
  'AVTRRT__Applicant_Deal_Sheet__r.Email',
  'AVTRRT__Applicant_Deal_Sheet__r.AVTRRT__Email__c',
  'AVTRRT__Candidate__r.Email',
  'AVTRRT__Candidate__r.AVTRRT__Email__c',
  'AVTRRT__Candidate__r.FirstName',
  'AVTRRT__Candidate__r.LastName',
  'AVTRRT__Applicant__r.Email',
  'TR1__Job__c',
  'TR1__Applicant__c',
  'TR1__Candidate__c',
  'TR1__Status__c',
  'TR1__Applicant__r.Email',
  'TR1__Candidate__r.Email',
] as const;

export const APPLICANT_CORE_SOQL_FIELDS = ['Id', 'Name', 'LastModifiedDate'] as const;

export const CLOSING_REPORT_SOBJECT_CANDIDATES = [
  'AVTRRT__Placement__c',
  'TR1__Closing_Report__c',
  'Closing_Report__c',
  'TR1__Placement__c',
] as const;

export const TIMESHEET_SOBJECT_CANDIDATES = [
  'TMS__Timesheet__c',
  'TR1__Timesheet_Hours__c',
  'TR1__Timesheet_Entry__c',
  'TR1__Time_Entry__c',
  'TR1__Timesheet__c',
] as const;

export const OPTIONAL_TIMESHEET_HOUR_FIELDS = [
  'TMS__Week_Start_Date__c',
  'TMS__Week_End_Date__c',
  'TMS__Start_Date__c',
  'TMS__End_Date__c',
  'TMS__Date__c',
  'TMS__Total_Hours__c',
  'TMS__Regular_Hours__c',
  'TMS__OT_Hours__c',
  'TMS__Overtime_Hours__c',
  'TMS__Hours__c',
  'TMS__Status__c',
  'TMS__Comments__c',
  'TMS__Notes__c',
  'TMS__Job__c',
  'TMS__Placement__c',
  'TMS__Contact__c',
  'TMS__Employee__c',
  'TMS__Consultant__c',
  'TMS__Contact__r.Email',
  'TMS__Contact__r.FirstName',
  'TMS__Contact__r.LastName',
  'TMS__Employee__r.Email',
  'TMS__Consultant__r.Email',
  'AVTRRT__Job__c',
  'TR1__Date__c',
  'Date__c',
  'Work_Date__c',
  'TR1__Hours__c',
  'Hours__c',
  'TR1__Total_Hours__c',
  'TR1__Job__c',
  'TR1__Comments__c',
  'TR1__Notes__c',
  'TR1__Candidate__r.Email',
  'TR1__Contact__r.Email',
  'TR1__Employee__r.Email',
  'TR1__Consultant__r.Email',
  'TR1__Person__r.Email',
] as const;

export const TIMESHEET_HOUR_CORE_SOQL_FIELDS = ['Id', 'Name', 'LastModifiedDate'] as const;

export type TargetRecruitObjectName = keyof typeof TARGET_RECRUIT_OBJECTS;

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

export const OPTIONAL_TR1_JOB_FIELDS = [
  'AVTRRT__Job_Title__c',
  'AVTRRT__Job_Name__c',
  'AVTRRT__Account__c',
  'AVTRRT__Account_Job__c',
  'AVTRRT__Contact__c',
  'AVTRRT__Job_Description__c',
  'AVTRRT__Description__c',
  'AVTRRT__Job_Status__c',
  'AVTRRT__Status__c',
  'AVTRRT__City__c',
  'AVTRRT__State__c',
  'AVTRRT__Country__c',
  'AVTRRT__Postal_Code__c',
  'AVTRRT__Job_Type__c',
  'AVTRRT__Employment_Type__c',
  'AVTRRT__Number_of_Openings__c',
  'AVTRRT__Openings__c',
  'AVTRRT__Min_Pay_Rate__c',
  'AVTRRT__Max_Pay_Rate__c',
  'AVTRRT__Pay_Rate__c',
  'AVTRRT__Min_Bill_Rate__c',
  'AVTRRT__Max_Bill_Rate__c',
  'AVTRRT__Bill_Rate__c',
  'AVTRRT__Start_Date__c',
  'AVTRRT__Open_Date__c',
  'AVTRRT__Close_Date__c',
  'AVTRRT__End_Date__c',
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

export const OPTIONAL_CONTACT_FIELDS = [
  'MailingCity',
  'MailingCountry',
  'RecordType.Name',
  'TR1__Candidate_Status__c',
  'TR1__LinkedIn__c',
  'AVTRRT__LinkedIn__c',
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
