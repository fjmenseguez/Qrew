export const QUEUE_HEALTH = 'health';
export const QUEUE_DOMAIN_EVENTS = 'domain-events';
export const QUEUE_EMAIL = 'email';
export const QUEUE_MAINTENANCE = 'maintenance';
export const JOB_HEARTBEAT = 'heartbeat';
export const JOB_DOMAIN_EVENT = 'domain.event';
export const JOB_SEND_EMAIL = 'email.send';
export const JOB_MILESTONE_SCAN = 'delivery.milestone-scan';
export const JOB_MAINTENANCE_CLEANUP = 'maintenance.cleanup';
export const WORKER_HEARTBEAT_KEY = 'qrew:worker:heartbeat';
export const SESSION_COOKIE = 'qrew_session';

export const AUTH_PROVIDERS = {
  PASSWORD: 'password',
  GOOGLE: 'google',
  MICROSOFT: 'microsoft',
} as const;

export type AuthProvider = (typeof AUTH_PROVIDERS)[keyof typeof AUTH_PROVIDERS];

export interface AuthProviderStatus {
  password: boolean;
  google: boolean;
  microsoft: boolean;
  loginMode?: 'ALL' | 'PASSWORD_ONLY' | 'SSO_ONLY';
  tenantName?: string;
  tenantLogoUrl?: string | null;
}

export const MODULE_KEYS = {
  CORE: 'CORE',
  CRM: 'CRM',
  RECRUITING: 'RECRUITING',
  TALENT: 'TALENT',
  STAFFING: 'STAFFING',
  DELIVERY: 'DELIVERY',
  TIMESHEETS: 'TIMESHEETS',
  FINANCE: 'FINANCE',
  AUTOMATION: 'AUTOMATION',
  ANALYTICS: 'ANALYTICS',
  AI: 'AI',
} as const;

export type ModuleKey = (typeof MODULE_KEYS)[keyof typeof MODULE_KEYS];

export const OPTIONAL_MODULE_KEYS = [
  MODULE_KEYS.CRM,
  MODULE_KEYS.RECRUITING,
  MODULE_KEYS.TALENT,
  MODULE_KEYS.STAFFING,
  MODULE_KEYS.DELIVERY,
  MODULE_KEYS.TIMESHEETS,
  MODULE_KEYS.FINANCE,
  MODULE_KEYS.AUTOMATION,
  MODULE_KEYS.ANALYTICS,
  MODULE_KEYS.AI,
] as const;

export const FEATURE_KEYS = {
  RECRUITING_ASSESSMENTS: 'recruiting.assessments',
  RECRUITING_CANDIDATE_PORTAL: 'recruiting.candidate_portal',
  RECRUITING_AI_MATCHING: 'recruiting.ai_matching',
  TALENT_SKILLS: 'talent.skills',
  TALENT_ASSESSMENTS: 'talent.assessments',
  TALENT_CAREER: 'talent.career',
  TALENT_PERFORMANCE: 'talent.performance',
  STAFFING_MATCHING: 'staffing.matching',
  STAFFING_BENCH: 'staffing.bench',
  STAFFING_FORECAST: 'staffing.forecast',
  STAFFING_AI_RECOMMENDATIONS: 'staffing.ai_recommendations',
  DELIVERY_MILESTONES: 'delivery.milestones',
  DELIVERY_HEALTH: 'delivery.health',
  TIMESHEETS_APPROVAL: 'timesheets.approval',
  FINANCE_FORECAST: 'finance.forecast',
  FINANCE_ACTUALS: 'finance.actuals',
  AUTOMATION_WEBHOOKS: 'automation.webhooks',
  ANALYTICS_EXPORT: 'analytics.export',
  ANALYTICS_SAVED_REPORTS: 'analytics.saved_reports',
} as const;

export const TALENT_FEATURE_KEYS = [
  FEATURE_KEYS.TALENT_SKILLS,
  FEATURE_KEYS.TALENT_ASSESSMENTS,
  FEATURE_KEYS.TALENT_CAREER,
  FEATURE_KEYS.TALENT_PERFORMANCE,
] as const;

export const STAFFING_FEATURE_KEYS = [
  FEATURE_KEYS.STAFFING_MATCHING,
  FEATURE_KEYS.STAFFING_BENCH,
  FEATURE_KEYS.STAFFING_FORECAST,
] as const;

export const DELIVERY_FEATURE_KEYS = [FEATURE_KEYS.DELIVERY_MILESTONES, FEATURE_KEYS.DELIVERY_HEALTH] as const;

export const TIMESHEET_FEATURE_KEYS = [FEATURE_KEYS.TIMESHEETS_APPROVAL] as const;

export const FINANCE_FEATURE_KEYS = [FEATURE_KEYS.FINANCE_FORECAST, FEATURE_KEYS.FINANCE_ACTUALS] as const;

export const AUTOMATION_FEATURE_KEYS = [FEATURE_KEYS.AUTOMATION_WEBHOOKS] as const;

export const ANALYTICS_FEATURE_KEYS = [FEATURE_KEYS.ANALYTICS_EXPORT, FEATURE_KEYS.ANALYTICS_SAVED_REPORTS] as const;

export const ANALYTICS_SOURCES = {
  RECRUITING: 'recruiting',
  CRM: 'crm',
  TALENT: 'talent',
  STAFFING: 'staffing',
  DELIVERY: 'delivery',
  FINANCE: 'finance',
} as const;

export const PERMISSIONS = {
  SETTINGS_READ: 'settings.read',
  SETTINGS_UPDATE: 'settings.update',
  SETTINGS_ROLES_MANAGE: 'settings.roles.manage',
  SETTINGS_MODULES_MANAGE: 'settings.modules.manage',
  SETTINGS_STORAGE_MANAGE: 'settings.storage.manage',
  MEMBERSHIP_READ: 'membership.read',
  MEMBERSHIP_INVITE: 'membership.invite',
  MEMBERSHIP_UPDATE: 'membership.update',
  AUDIT_READ: 'audit.read',
  ERROR_LOGS_READ: 'error_logs.read',
  CANDIDATES_READ: 'recruiting.candidates.read',
  CANDIDATES_WRITE: 'recruiting.candidates.write',
  JOBS_READ: 'recruiting.jobs.read',
  JOBS_WRITE: 'recruiting.jobs.write',
  SUBMISSIONS_READ: 'recruiting.submissions.read',
  SUBMISSIONS_WRITE: 'recruiting.submissions.write',
  PIPELINE_MANAGE: 'recruiting.pipeline.manage',
  INTERVIEWS_READ: 'recruiting.interviews.read',
  INTERVIEWS_WRITE: 'recruiting.interviews.write',
  OFFERS_READ: 'recruiting.offers.read',
  OFFERS_WRITE: 'recruiting.offers.write',
  OFFERS_SENSITIVE: 'recruiting.offers.sensitive',
  PLACEMENTS_READ: 'recruiting.placements.read',
  PLACEMENTS_WRITE: 'recruiting.placements.write',
  ACCOUNTS_READ: 'crm.accounts.read',
  ACCOUNTS_WRITE: 'crm.accounts.write',
  CONTACTS_READ: 'crm.contacts.read',
  CONTACTS_WRITE: 'crm.contacts.write',
  LEADS_READ: 'crm.leads.read',
  LEADS_WRITE: 'crm.leads.write',
  OPPORTUNITIES_READ: 'crm.opportunities.read',
  OPPORTUNITIES_WRITE: 'crm.opportunities.write',
  CRM_PIPELINE_MANAGE: 'crm.pipeline.manage',
  FORECAST_SENSITIVE: 'crm.forecast.sensitive',
  TALENT_READ: 'talent.profiles.read',
  TALENT_WRITE: 'talent.profiles.write',
  TALENT_PERFORMANCE_MANAGE: 'talent.performance.manage',
  STAFFING_READ: 'staffing.read',
  STAFFING_WRITE: 'staffing.write',
  STAFFING_OVERRIDE: 'staffing.allocations.override',
  SETTINGS_API_KEYS: 'settings.api_keys.manage',
  DELIVERY_READ: 'delivery.read',
  DELIVERY_WRITE: 'delivery.write',
  TIMESHEETS_READ: 'timesheets.read',
  TIMESHEETS_WRITE: 'timesheets.write',
  TIMESHEETS_APPROVE: 'timesheets.approve',
  TIMESHEETS_EMPLOYEE_LOADER: 'timesheets.employee_loader',
  FINANCE_READ: 'finance.read',
  FINANCE_WRITE: 'finance.write',
  FINANCE_MARGIN_READ: 'finance.margin.read',
  AUTOMATION_READ: 'automation.read',
  AUTOMATION_WRITE: 'automation.write',
  ANALYTICS_READ: 'analytics.read',
  ANALYTICS_EXPORT: 'analytics.export',
  ANALYTICS_REPORTS_WRITE: 'analytics.reports.write',
} as const;

export const ROLE_KEYS = {
  ADMIN: 'admin',
  SALES: 'sales',
  ACCOUNT_MANAGER: 'account_manager',
  MANAGER: 'manager',
  RECRUITER: 'recruiter',
  EMPLOYEE: 'employee',
} as const;

/** Highest weight first. Header chip and membership sort use this order. */
export const ROLE_WEIGHT_ORDER = [
  ROLE_KEYS.ADMIN,
  ROLE_KEYS.SALES,
  ROLE_KEYS.ACCOUNT_MANAGER,
  ROLE_KEYS.MANAGER,
  ROLE_KEYS.RECRUITER,
  ROLE_KEYS.EMPLOYEE,
] as const;

export const ADMIN_PERMISSIONS = Object.values(PERMISSIONS);

export const RECRUITER_PERMISSIONS = [
  PERMISSIONS.MEMBERSHIP_READ,
  PERMISSIONS.SETTINGS_READ,
  PERMISSIONS.CANDIDATES_READ,
  PERMISSIONS.CANDIDATES_WRITE,
  PERMISSIONS.JOBS_READ,
  PERMISSIONS.JOBS_WRITE,
  PERMISSIONS.SUBMISSIONS_READ,
  PERMISSIONS.SUBMISSIONS_WRITE,
  PERMISSIONS.INTERVIEWS_READ,
  PERMISSIONS.INTERVIEWS_WRITE,
  PERMISSIONS.OFFERS_READ,
  PERMISSIONS.OFFERS_WRITE,
  PERMISSIONS.PLACEMENTS_READ,
  PERMISSIONS.PLACEMENTS_WRITE,
  PERMISSIONS.ACCOUNTS_READ,
  PERMISSIONS.ACCOUNTS_WRITE,
  PERMISSIONS.CONTACTS_READ,
  PERMISSIONS.CONTACTS_WRITE,
  PERMISSIONS.LEADS_READ,
  PERMISSIONS.LEADS_WRITE,
  PERMISSIONS.OPPORTUNITIES_READ,
  PERMISSIONS.OPPORTUNITIES_WRITE,
  PERMISSIONS.TALENT_READ,
  PERMISSIONS.STAFFING_READ,
  PERMISSIONS.DELIVERY_READ,
  PERMISSIONS.TIMESHEETS_READ,
  PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
  PERMISSIONS.ANALYTICS_READ,
  PERMISSIONS.ANALYTICS_EXPORT,
];

export const SALES_PERMISSIONS = [
  PERMISSIONS.MEMBERSHIP_READ,
  PERMISSIONS.SETTINGS_READ,
  PERMISSIONS.ACCOUNTS_READ,
  PERMISSIONS.ACCOUNTS_WRITE,
  PERMISSIONS.CONTACTS_READ,
  PERMISSIONS.CONTACTS_WRITE,
  PERMISSIONS.LEADS_READ,
  PERMISSIONS.LEADS_WRITE,
  PERMISSIONS.OPPORTUNITIES_READ,
  PERMISSIONS.OPPORTUNITIES_WRITE,
  PERMISSIONS.FORECAST_SENSITIVE,
  PERMISSIONS.DELIVERY_READ,
  PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
  PERMISSIONS.ANALYTICS_READ,
];

/** Same CRM write as Sales for accounts and opportunities. Not account ownership. */
export const ACCOUNT_MANAGER_PERMISSIONS = [
  PERMISSIONS.MEMBERSHIP_READ,
  PERMISSIONS.SETTINGS_READ,
  PERMISSIONS.ACCOUNTS_READ,
  PERMISSIONS.ACCOUNTS_WRITE,
  PERMISSIONS.CONTACTS_READ,
  PERMISSIONS.CONTACTS_WRITE,
  PERMISSIONS.OPPORTUNITIES_READ,
  PERMISSIONS.OPPORTUNITIES_WRITE,
  PERMISSIONS.DELIVERY_READ,
  PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
  PERMISSIONS.ANALYTICS_READ,
];

export const MANAGER_PERMISSIONS = [
  PERMISSIONS.MEMBERSHIP_READ,
  PERMISSIONS.SETTINGS_READ,
  PERMISSIONS.TALENT_READ,
  PERMISSIONS.TALENT_WRITE,
  PERMISSIONS.TALENT_PERFORMANCE_MANAGE,
  PERMISSIONS.STAFFING_READ,
  PERMISSIONS.STAFFING_WRITE,
  PERMISSIONS.STAFFING_OVERRIDE,
  PERMISSIONS.DELIVERY_READ,
  PERMISSIONS.DELIVERY_WRITE,
  PERMISSIONS.TIMESHEETS_READ,
  PERMISSIONS.TIMESHEETS_WRITE,
  PERMISSIONS.TIMESHEETS_APPROVE,
  PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
  PERMISSIONS.FINANCE_READ,
  PERMISSIONS.FINANCE_MARGIN_READ,
  PERMISSIONS.AUTOMATION_READ,
  PERMISSIONS.ANALYTICS_READ,
  PERMISSIONS.ANALYTICS_EXPORT,
  PERMISSIONS.ANALYTICS_REPORTS_WRITE,
];

export const EMPLOYEE_PERMISSIONS = [
  PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
];

export function canViewTalentCompensation(roles: string[] | undefined): boolean {
  const set = new Set((roles ?? []).map((role) => role.trim().toLowerCase()));
  return set.has(ROLE_KEYS.ADMIN) || set.has(ROLE_KEYS.MANAGER) || set.has(ROLE_KEYS.RECRUITER);
}

/** Account owners are Sales (Admin may assign themselves). Account Manager role is not required to be named AM on an account. */
export function memberCanOwnAccount(roles: string[] | undefined): boolean {
  const set = new Set((roles ?? []).map((role) => role.trim().toLowerCase()));
  return set.has(ROLE_KEYS.ADMIN) || set.has(ROLE_KEYS.SALES);
}

export const SUBMISSION_RAILS = {
  INFO: 'info',
  PURPLE: 'purple',
  SUCCESS: 'success',
  DANGER: 'danger',
  MUTED: 'muted',
} as const;

export type SubmissionRail = (typeof SUBMISSION_RAILS)[keyof typeof SUBMISSION_RAILS];

export const DEFAULT_SUBMISSION_STAGES = [
  { key: 'SOURCED', name: 'Sourced', sortOrder: 0, rail: SUBMISSION_RAILS.INFO },
  { key: 'SCREENING', name: 'Screening', sortOrder: 1, rail: SUBMISSION_RAILS.INFO },
  { key: 'SUBMITTED', name: 'Submitted', sortOrder: 2, rail: SUBMISSION_RAILS.PURPLE },
  { key: 'CLIENT_REVIEW', name: 'Client review', sortOrder: 3, rail: SUBMISSION_RAILS.PURPLE },
  { key: 'INTERVIEW', name: 'Interview', sortOrder: 4, rail: SUBMISSION_RAILS.PURPLE },
  { key: 'OFFER', name: 'Offer', sortOrder: 5, rail: SUBMISSION_RAILS.SUCCESS },
  { key: 'HIRED', name: 'Hired', sortOrder: 6, rail: SUBMISSION_RAILS.SUCCESS },
  { key: 'REJECTED', name: 'Rejected', sortOrder: 7, rail: SUBMISSION_RAILS.DANGER },
  { key: 'WITHDRAWN', name: 'Withdrawn', sortOrder: 8, rail: SUBMISSION_RAILS.MUTED },
] as const;

export const OPPORTUNITY_OUTCOMES = {
  OPEN: 'OPEN',
  WON: 'WON',
  LOST: 'LOST',
} as const;

export type OpportunityOutcome = (typeof OPPORTUNITY_OUTCOMES)[keyof typeof OPPORTUNITY_OUTCOMES];

export const DEFAULT_OPPORTUNITY_STAGES = [
  { key: 'QUALIFYING', name: 'Qualifying', sortOrder: 0, rail: SUBMISSION_RAILS.INFO, outcome: OPPORTUNITY_OUTCOMES.OPEN },
  { key: 'DISCOVERY', name: 'Discovery', sortOrder: 1, rail: SUBMISSION_RAILS.INFO, outcome: OPPORTUNITY_OUTCOMES.OPEN },
  { key: 'PROPOSAL', name: 'Proposal', sortOrder: 2, rail: SUBMISSION_RAILS.PURPLE, outcome: OPPORTUNITY_OUTCOMES.OPEN },
  { key: 'NEGOTIATION', name: 'Negotiation', sortOrder: 3, rail: SUBMISSION_RAILS.PURPLE, outcome: OPPORTUNITY_OUTCOMES.OPEN },
  { key: 'WON', name: 'Won', sortOrder: 4, rail: SUBMISSION_RAILS.SUCCESS, outcome: OPPORTUNITY_OUTCOMES.WON },
  { key: 'LOST', name: 'Lost', sortOrder: 5, rail: SUBMISSION_RAILS.DANGER, outcome: OPPORTUNITY_OUTCOMES.LOST },
] as const;

export const TALENT_STATUSES = {
  ACTIVE: 'ACTIVE',
  BENCH: 'BENCH',
  LEAVE: 'LEAVE',
  TERMINATED: 'TERMINATED',
} as const;

export const EMPLOYMENT_TYPES = {
  FULL_TIME: 'FULL_TIME',
  CONTRACT: 'CONTRACT',
} as const;

export const CAREER_GOAL_STATUSES = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  ACHIEVED: 'ACHIEVED',
  DROPPED: 'DROPPED',
} as const;

export const CAREER_EVENT_TYPES = {
  PROMOTION: 'PROMOTION',
  ROLE_CHANGE: 'ROLE_CHANGE',
  PLAN: 'PLAN',
} as const;

export const PERFORMANCE_CYCLE_STATUSES = {
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
} as const;

export const PERFORMANCE_REVIEW_STATUSES = {
  NOT_STARTED: 'NOT_STARTED',
  SELF_REVIEW: 'SELF_REVIEW',
  MANAGER_REVIEW: 'MANAGER_REVIEW',
  CALIBRATION: 'CALIBRATION',
  COMPLETED: 'COMPLETED',
} as const;

export const AVAILABILITY_STATUSES = {
  AVAILABLE: 'AVAILABLE',
  PARTIAL: 'PARTIAL',
  ALLOCATED: 'ALLOCATED',
  BENCH: 'BENCH',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;

export const STAFFING_REQUEST_STATUSES = {
  OPEN: 'OPEN',
  FULFILLED: 'FULFILLED',
  CANCELLED: 'CANCELLED',
} as const;

export const STAFFING_SOURCES = {
  MANUAL: 'MANUAL',
  OPPORTUNITY: 'OPPORTUNITY',
  JOB: 'JOB',
  PROJECT: 'PROJECT',
} as const;

export const ALLOCATION_STATUSES = {
  ACTIVE: 'ACTIVE',
  ENDED: 'ENDED',
} as const;

export const LEAD_STATUSES = {
  NEW: 'NEW',
  CONTACTED: 'CONTACTED',
  QUALIFIED: 'QUALIFIED',
  UNQUALIFIED: 'UNQUALIFIED',
  CONVERTED: 'CONVERTED',
} as const;

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type ListQueryParams = {
  q?: string;
  page?: string;
  pageSize?: string;
  sort?: string;
  order?: string;
} & Record<string, string | undefined>;

export interface CandidateListItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  currentTitle: string | null;
  currentCompany: string | null;
  status: string;
  ownerUserId: string | null;
  updatedAt: string;
}

export interface CandidateExperienceRecord {
  id: string;
  company: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  current: boolean;
  summary: string | null;
}

export interface CandidateEducationRecord {
  id: string;
  school: string;
  degree: string | null;
  field: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface CandidateSkillRecord {
  id: string;
  skillId: string;
  name: string;
  level: string;
  years: number | null;
  lastUsed: string | null;
  verificationState: string;
}

export interface CandidateResumeRecord {
  id: string;
  fileName: string;
  mimeType: string;
  textContent: string | null;
  isPrimary: boolean;
  /** True when the original file is stored in the organization's file storage. */
  hasFile: boolean;
  sizeBytes: number | null;
  createdAt: string;
}

export const STORAGE_PROVIDERS = {
  S3: 'S3',
  AZURE_BLOB: 'AZURE_BLOB',
  GOOGLE_DRIVE: 'GOOGLE_DRIVE',
} as const;

export type StorageProviderKey = (typeof STORAGE_PROVIDERS)[keyof typeof STORAGE_PROVIDERS];

/** Public view of an organization's storage configuration. Secrets are never included. */
export interface StorageConfigRecord {
  provider: StorageProviderKey;
  settings: Record<string, string>;
  hasCredentials: true;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  updatedAt: string;
}

export interface StorageConfigInput {
  provider: StorageProviderKey;
  settings: Record<string, string | undefined>;
  /** Required on first save and when the provider changes. Omit to keep stored credentials. */
  credentials?: Record<string, string | undefined>;
}

export interface StorageTestResult {
  ok: boolean;
  testedAt: string;
  message: string;
}

export interface CandidateRecord extends CandidateListItem {
  phone: string | null;
  location: string | null;
  timezone: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  seniority: string | null;
  englishLevel: string | null;
  compensationExpectation: string | null;
  currency: string | null;
  availability: string | null;
  source: string | null;
  experiences: CandidateExperienceRecord[];
  education: CandidateEducationRecord[];
  skills: CandidateSkillRecord[];
  resumes: CandidateResumeRecord[];
}

export interface JobListItem {
  id: string;
  title: string;
  status: string;
  employmentType: string;
  location: string | null;
  remoteType: string;
  openings: number;
  ownerUserId: string | null;
  accountId: string | null;
  isPublished: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PublicCareersJob {
  id: string;
  title: string;
  description: string | null;
  employmentType: string;
  location: string | null;
  remoteType: string;
  openings: number;
  compensationMin: number | null;
  compensationMax: number | null;
  currency: string | null;
  publishedAt: string | null;
  requirements: Array<{ name: string; priority: string }>;
}

export interface PublicCareersResponse {
  organization: {
    name: string;
    slug: string;
  };
  jobs: PublicCareersJob[];
}

export interface JobRequirementRecord {
  id: string;
  skillId: string;
  name: string;
  priority: string;
  minLevel: string | null;
  minYears: number | null;
  weight: number;
}

export interface JobRecord extends JobListItem {
  description: string | null;
  compensationMin: number | null;
  compensationMax: number | null;
  currency: string | null;
  priority: string;
  requirements: JobRequirementRecord[];
}

export interface PipelineStageRecord {
  key: string;
  name: string;
  sortOrder: number;
  rail: SubmissionRail;
}

export interface SubmissionRecord {
  id: string;
  candidateId: string;
  candidateName: string;
  jobId: string;
  jobTitle: string;
  stageKey: string;
  ownerUserId: string | null;
  updatedAt: string;
}

export interface SavedViewRecord {
  id: string;
  name: string;
  filters: { q?: string; status?: string };
}

export interface ScorecardCriterion {
  key: string;
  label: string;
  maxScore: number;
}

export interface InterviewTemplateRecord {
  id: string;
  name: string;
  interviewType: string;
  durationMinutes: number;
  criteria: ScorecardCriterion[];
}

export interface InterviewFeedbackRecord {
  id: string;
  reviewerUserId: string;
  scores: Record<string, number>;
  strengths: string | null;
  weaknesses: string | null;
  notes: string | null;
  recommendation: string;
  createdAt: string;
}

export interface InterviewRecord {
  id: string;
  submissionId: string;
  candidateName: string;
  jobTitle: string;
  templateId: string | null;
  interviewType: string;
  scheduledAt: string;
  durationMinutes: number;
  meetingUrl: string | null;
  status: string;
  interviewerUserIds: string[];
  feedback: InterviewFeedbackRecord[];
}

export interface OfferRecord {
  id: string;
  submissionId: string;
  candidateName: string;
  jobTitle: string;
  status: string;
  compensationAmount: number | null;
  compensationCurrency: string | null;
  startDate: string | null;
  employmentType: string | null;
  notes: string | null;
  expiresAt: string | null;
  updatedAt: string;
}

export interface PlacementRecord {
  id: string;
  submissionId: string;
  offerId: string | null;
  candidateId: string;
  candidateName: string;
  jobId: string;
  jobTitle: string;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

export interface OpportunityStageRecord {
  key: string;
  name: string;
  sortOrder: number;
  rail: SubmissionRail;
  outcome: OpportunityOutcome;
}

export interface AccountContractAdmin {
  ndaType?: string | null;
  msaType?: string | null;
  contractType?: string | null;
  autoRenewal?: boolean | null;
  contractEffectiveDate?: string | null;
  contractTerminationDate?: string | null;
  contractSigner?: string | null;
  signatureDate?: string | null;
  terminationNoticeDays?: number | null;
  conversionAgreementPct?: number | null;
  deviationClauses?: string | null;
  contractNotes?: string | null;
  paymentTerms?: string | null;
  otherPaymentTerms?: string | null;
  accountsPayableContact?: string | null;
  discountTerms?: string | null;
}

export interface AccountListItem {
  id: string;
  name: string;
  shortName?: string | null;
  accountCode?: string | null;
  industry: string | null;
  country: string | null;
  status: string;
  clientStatus?: string | null;
  ownerUserId: string | null;
  accountManagerUserId?: string | null;
  updatedAt: string;
}

export interface AccountRecord extends AccountListItem {
  parentAccountId?: string | null;
  website: string | null;
  domainName?: string | null;
  phone?: string | null;
  size: string | null;
  salesRegion?: string | null;
  accountType?: string | null;
  billingAddress?: string | null;
  annualRevenue?: number | null;
  employeeCount?: number | null;
  competitor?: string | null;
  resourceTableLink?: string | null;
  source: string | null;
  leadChannel?: string | null;
  sdrUserId?: string | null;
  prospectingCampaign?: string | null;
  referringEmployee?: string | null;
  contractAdmin?: AccountContractAdmin | null;
  notes: string | null;
}

export interface AccountSummaryResponse {
  opportunitySummary: {
    opportunityCount: number;
    combinedAmount: number;
    wonCount: number;
    combinedWonAmount: number;
    wonThisYearAmount: number;
    firstClosedWonAt: string | null;
  };
  counts: {
    contacts: number;
    openJobs: number;
    closedJobs: number;
    applicants: number;
    interviews: number;
    activePlacements: number;
    totalPlacements: number;
    projects: number;
  };
  history: Array<{
    id: string;
    action: string;
    actorName: string | null;
    createdAt: string;
  }>;
  submissions: Array<{
    id: string;
    candidateId: string;
    candidateName: string;
    jobId: string;
    jobTitle: string;
    stageKey: string;
    createdAt: string;
  }>;
  interviews: Array<{
    id: string;
    candidateId: string;
    candidateName: string;
    jobId: string;
    jobTitle: string;
    scheduledAt: string;
    status: string;
  }>;
  placements: Array<{
    id: string;
    candidateId: string;
    candidateName: string;
    jobId: string;
    jobTitle: string;
    startDate: string | null;
    endDate: string | null;
    status: string;
    billRate: number | null;
    currency: string | null;
  }>;
  projects: Array<{
    id: string;
    name: string;
    status: string;
    startDate: string | null;
    endDate: string | null;
  }>;
}

export interface ContactListItem {
  id: string;
  accountId: string;
  accountName: string;
  firstName: string;
  lastName: string;
  email: string;
  title: string | null;
  status: string;
  updatedAt: string;
}

export interface ContactRecord extends ContactListItem {
  phone: string | null;
  linkedinUrl: string | null;
  ownerUserId: string | null;
  notes: string | null;
}

export interface LeadListItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  companyName: string | null;
  status: string;
  ownerUserId: string | null;
  updatedAt: string;
}

export interface LeadRecord extends LeadListItem {
  phone: string | null;
  title: string | null;
  source: string | null;
  notes: string | null;
  convertedAccountId: string | null;
  convertedContactId: string | null;
  convertedOpportunityId: string | null;
  convertedAt: string | null;
}

export interface OpportunityListItem {
  id: string;
  accountId: string;
  accountName: string;
  name: string;
  type: string;
  amount: number | null;
  currency: string | null;
  probability: number;
  expectedCloseDate: string | null;
  stageKey: string;
  ownerUserId: string | null;
  updatedAt: string;
}

export interface OpportunityRecord extends OpportunityListItem {
  lossReason: string | null;
  closedAt: string | null;
}

export interface CrmActivityRecord {
  id: string;
  subjectType: string;
  subjectId: string;
  type: string;
  title: string;
  body: string | null;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface LeadConversionRecord {
  lead: LeadRecord;
  account: AccountRecord;
  contact: ContactRecord;
  opportunity: OpportunityRecord | null;
}

export interface ForecastRecord {
  openCount: number;
  wonCount: number;
  lostCount: number;
  pipelineValue: number | null;
  weightedPipeline: number | null;
  winRate: number | null;
  averageDealSize: number | null;
  averageSalesCycleDays: number | null;
  closingSoon: OpportunityListItem[];
}

export interface DomainEventJob {
  organizationId: string;
  actorUserId?: string | null;
  name: string;
  resourceType: string;
  resourceId: string;
}

export interface TalentListItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  personalEmail: string | null;
  jobTitle: string | null;
  department: string | null;
  status: string;
  employmentType: string;
  hireDate: string | null;
  updatedAt: string;
}

export interface TalentSkillRecord {
  id: string;
  skillId: string;
  name: string;
  level: string;
  years: number | null;
  verified: boolean;
  verifierUserId: string | null;
  lastUsed: string | null;
  latestAssessment: SkillAssessmentRecord | null;
}

export interface SkillAssessmentRecord {
  id: string;
  talentSkillId: string;
  selfScore: number | null;
  managerScore: number | null;
  formalScore: number | null;
  finalScore: number | null;
  notes: string | null;
  assessedAt: string;
}

export interface CertificationRecord {
  id: string;
  name: string;
  issuer: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  credentialUrl: string | null;
}

export interface CareerGoalRecord {
  id: string;
  title: string;
  description: string | null;
  targetDate: string | null;
  status: string;
  notes: string | null;
}

export interface CareerEventRecord {
  id: string;
  type: string;
  title: string;
  occurredAt: string;
  notes: string | null;
}

export interface PerformanceReviewRecord {
  id: string;
  cycleId: string;
  cycleName: string;
  talentProfileId: string;
  talentName: string;
  selfReview: string | null;
  managerReview: string | null;
  peerFeedback: string | null;
  goals: string | null;
  outcome: string | null;
  status: string;
  updatedAt: string;
}

export interface PerformanceCycleRecord {
  id: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  reviewCount: number;
  updatedAt: string;
}

export type SalaryPeriod = 'MONTHLY' | 'HOURLY' | 'WEEKLY';

export interface TalentRecord extends TalentListItem {
  userId: string | null;
  candidateId: string | null;
  placementId: string | null;
  seniority: string | null;
  managerUserId: string | null;
  location: string | null;
  country: string | null;
  region: string | null;
  timezone: string | null;
  monthlyHoursCapacity: number;
  hoursPerWorkday: number;
  clientBillRate: number | null;
  currency: string;
  salaryAmount: number | null;
  salaryPeriod: SalaryPeriod;
  notes: string | null;
  holidayCalendarId: string | null;
  timesheetCopyLastWeek: boolean;
  skills: TalentSkillRecord[];
  certifications: CertificationRecord[];
  careerGoals: CareerGoalRecord[];
  careerEvents: CareerEventRecord[];
  reviews: PerformanceReviewRecord[];
  allocations: AllocationRecord[];
}

export interface TalentMatrixCell {
  skillId: string;
  level: string;
  years: number | null;
  verified: boolean;
  finalScore: number | null;
}

export interface TalentMatrixPerson {
  id: string;
  name: string;
  department: string | null;
  status: string;
  skills: TalentMatrixCell[];
}

export interface TalentMatrixRecord {
  skills: Array<{ id: string; name: string }>;
  people: TalentMatrixPerson[];
}

export interface TalentSnapshot {
  peopleCount: number;
  activeCount: number;
  benchCount: number;
  expiringCertifications: number;
}

export interface AvailabilityRecord {
  talentProfileId: string;
  talentName: string;
  status: string;
  availableFrom: string | null;
  availablePercent: number;
  benchStartedAt: string | null;
  notes: string | null;
  updatedAt: string;
}

export interface StaffingRequirementRecord {
  id: string;
  skillId: string;
  skillName: string;
  priority: 'REQUIRED' | 'PREFERRED';
  minLevel: string | null;
  minYears: number | null;
  weight: number;
}

export interface StaffingRequestListItem {
  id: string;
  title: string;
  sourceType: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  roleCount: number;
  allocationPercent: number;
  updatedAt: string;
}

export interface StaffingRequestRecord extends StaffingRequestListItem {
  sourceId: string | null;
  location: string | null;
  timezone: string | null;
  seniority: string | null;
  englishLevel: string | null;
  budgetAmount: number | null;
  budgetCurrency: string | null;
  notes: string | null;
  requirements: StaffingRequirementRecord[];
  allocations: AllocationRecord[];
}

export interface AllocationRecord {
  id: string;
  talentProfileId: string;
  talentName: string;
  requestId: string | null;
  requestTitle: string | null;
  projectId: string | null;
  projectName: string | null;
  startDate: string;
  endDate: string | null;
  percent: number;
  billingRate: number | null;
  costRate: number | null;
  status: string;
  overrideOverlap: boolean;
  updatedAt: string;
}

export interface DeliveryProjectListItem {
  id: string;
  name: string;
  status: string;
  billingModel: string;
  accountName: string | null;
  startDate: string | null;
  endDate: string | null;
  memberCount: number;
  overallHealth: string | null;
  updatedAt: string;
}

export interface DeliveryMemberRecord {
  id: string;
  talentProfileId: string | null;
  talentName: string;
  role: string;
  allocationPercent?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  source: 'MANUAL' | 'ALLOCATION';
}

export interface DeliveryMilestoneRecord {
  id: string;
  name: string;
  dueDate: string | null;
  ownerName: string | null;
  status: string;
  description: string | null;
}

export interface DeliveryHealthSnapshotRecord {
  id: string;
  capturedAt: string;
  schedule: string;
  budget: string;
  team: string;
  client: string;
  scope: string;
  delivery: string;
  notes: string | null;
}

export interface DeliveryProjectTaskRecord {
  id: string;
  name: string;
  billable: boolean;
  billRate: number | null;
  payRate: number | null;
  sortOrder: number;
}

export interface DeliveryProjectRecord extends DeliveryProjectListItem {
  description: string | null;
  accountId: string | null;
  managerName: string | null;
  billRate?: number | null;
  billRatePeriod?: 'HOURLY' | 'MONTHLY';
  currency?: string;
  notes: string | null;
  members: DeliveryMemberRecord[];
  tasks?: DeliveryProjectTaskRecord[];
  milestones: DeliveryMilestoneRecord[];
  health: DeliveryHealthSnapshotRecord[];
  allocations: AllocationRecord[];
}

export interface DeliverySnapshot {
  activeProjects: number;
  atRiskProjects: number;
  overdueMilestones: number;
  teamMembers: number;
}

export interface TimesheetListItem {
  id: string;
  talentProfileId: string;
  talentName: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  totalMinutes: number;
  updatedAt: string;
}

export interface TimesheetEntryRecord {
  id: string;
  workDate: string;
  projectId: string | null;
  projectName: string | null;
  accountId?: string | null;
  accountName?: string | null;
  minutes: number;
  description: string | null;
  billable: boolean;
  locked: boolean;
}

export interface TimesheetDecisionRecord {
  id: string;
  action: string;
  note: string | null;
  actorUserId: string | null;
  createdAt: string;
}

export interface TimesheetRecord extends TimesheetListItem {
  entries: TimesheetEntryRecord[];
  history: TimesheetDecisionRecord[];
}

export interface TimesheetSnapshot {
  draftCount: number;
  submittedCount: number;
  approvedCount: number;
  rejectedCount: number;
}

export interface TimesheetHoursReportRow {
  hours: number;
  billableHours: number;
  billAmount: number | null;
}

export interface TimesheetHoursPersonSlice extends TimesheetHoursReportRow {
  talentProfileId: string;
  name: string;
}

export interface TimesheetHoursItemSlice extends TimesheetHoursReportRow {
  item: string;
  people: TimesheetHoursPersonSlice[];
}

export interface TimesheetHoursAccountSlice extends TimesheetHoursReportRow {
  accountId: string | null;
  accountName: string;
  people: TimesheetHoursPersonSlice[];
}

export interface TimesheetHoursPersonItemSlice extends TimesheetHoursReportRow {
  item: string;
}

export interface TimesheetHoursPersonAccountSlice extends TimesheetHoursReportRow {
  accountId: string | null;
  accountName: string;
  items: TimesheetHoursPersonItemSlice[];
}

export interface TimesheetHoursAllocatedGap {
  accountId: string;
  accountName: string;
}

export interface TimesheetHoursAccountRow extends TimesheetHoursReportRow {
  accountId: string | null;
  accountName: string;
  items: TimesheetHoursItemSlice[];
}

export interface TimesheetHoursItemRow extends TimesheetHoursReportRow {
  item: string;
  accounts: TimesheetHoursAccountSlice[];
}

export interface TimesheetHoursPersonRow extends TimesheetHoursReportRow {
  talentProfileId: string;
  name: string;
  logged: boolean;
  allocatedWithoutHours: string[];
  allocatedGaps: TimesheetHoursAllocatedGap[];
  accounts: TimesheetHoursPersonAccountSlice[];
}

export interface TimesheetHoursReport {
  month: string;
  includeAmounts: boolean;
  totals: TimesheetHoursReportRow & {
    peopleLogged: number;
    peopleMissing: number;
    allocatedWithoutHours: number;
  };
  accounts: TimesheetHoursAccountRow[];
  items: TimesheetHoursItemRow[];
  people: TimesheetHoursPersonRow[];
}

export interface FinanceRateRecord {
  id: string;
  scopeType: string;
  scopeId: string;
  kind: string;
  amountCents: number;
  currency: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface FinanceForecastBucket {
  period: string;
  revenueCents: number | null;
  costCents: number | null;
  marginCents: number | null;
}

export interface FinanceSnapshot {
  rateCount: number;
  revenueCents: number | null;
  costCents: number | null;
  marginCents: number | null;
}

export interface AutomationWorkflowListItem {
  id: string;
  name: string;
  enabled: boolean;
  triggerType: string;
  triggerEntity: string;
  version: number;
  updatedAt: string;
}

export interface AutomationWorkflowRecord extends AutomationWorkflowListItem {
  conditions: Record<string, unknown>;
  actions: Array<Record<string, unknown>>;
}

export interface AutomationExecutionRecord {
  id: string;
  workflowId: string;
  workflowName: string;
  status: string;
  idempotencyKey: string;
  error: string | null;
  attempt: number;
  createdAt: string;
}

export interface AutomationSnapshot {
  workflowCount: number;
  enabledCount: number;
  succeededCount: number;
  failedCount: number;
}

export interface AnalyticsMetricDefinition {
  key: string;
  source: string;
  name: string;
  definition: string;
}

export interface AnalyticsMetricValue {
  key: string;
  label: string;
  value: number | string | null;
  unit?: string;
}

export interface AnalyticsDashboard {
  source: string;
  metrics: AnalyticsMetricValue[];
}

export interface AnalyticsSnapshot {
  availableSources: string[];
  exportCount: number;
  savedReportCount: number;
}

export interface AnalyticsSavedReportRecord {
  id: string;
  name: string;
  source: string;
  filters: Record<string, unknown>;
  createdAt: string;
}

export interface AnalyticsExportRecord {
  id: string;
  source: string;
  status: string;
  filename: string;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

export interface AnalyticsExportDownload {
  filename: string;
  csv: string;
}

export interface MigrationSkipDownload {
  filename: string;
  csv: string;
  count: number;
}

export interface MatchScoreComponent {
  key: string;
  label: string;
  score: number;
  weight: number;
  reason: string;
}

export interface StaffingMatchRecord {
  talentProfileId: string;
  talentName: string;
  status: string;
  availabilityStatus: string;
  totalScore: number;
  components: MatchScoreComponent[];
  ai: { available: boolean; reason: string } | null;
}

export interface BenchRecord {
  talentProfileId: string;
  talentName: string;
  department: string | null;
  jobTitle: string | null;
  daysOnBench: number | null;
  availableFrom: string | null;
  availablePercent: number;
  skills: string[];
  costRate: number | null;
}

export interface StaffingForecastBucket {
  period: string;
  demandFte: number;
  allocatedFte: number;
  availableFte: number;
}

export interface StaffingSnapshot {
  openRequests: number;
  activeAllocations: number;
  benchCount: number;
  availableCount: number;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  roleKey: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ApiKeyCreatedRecord extends ApiKeyRecord {
  token: string;
}

export const ROLE_TEMPLATES = [
  {
    key: ROLE_KEYS.ADMIN,
    name: 'Admin',
    permissions: ADMIN_PERMISSIONS,
  },
  {
    key: ROLE_KEYS.SALES,
    name: 'Sales',
    permissions: SALES_PERMISSIONS,
  },
  {
    key: ROLE_KEYS.ACCOUNT_MANAGER,
    name: 'Account Manager',
    permissions: ACCOUNT_MANAGER_PERMISSIONS,
  },
  {
    key: ROLE_KEYS.MANAGER,
    name: 'Manager',
    permissions: MANAGER_PERMISSIONS,
  },
  {
    key: ROLE_KEYS.RECRUITER,
    name: 'Recruiter',
    permissions: RECRUITER_PERMISSIONS,
  },
  {
    key: ROLE_KEYS.EMPLOYEE,
    name: 'Employee',
    permissions: EMPLOYEE_PERMISSIONS,
  },
] as const;

export type ServiceHealth = 'up' | 'down' | 'unknown';

export interface HealthServices {
  api: ServiceHealth;
  database: ServiceHealth;
  redis: ServiceHealth;
  worker: ServiceHealth;
}

export interface HealthPayload {
  status: 'ok' | 'degraded';
  version: string;
  services: HealthServices;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}

export interface ApiSuccess<T> {
  data: T;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  emailVerified: boolean;
  avatarUrl: string | null;
}

export interface InvitationPreview {
  email: string;
  organizationName: string;
  roleName: string;
  expiresAt: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  organizationName: string;
  slug?: string;
}

export interface SessionOrganization {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
}

export interface SessionMembership {
  id: string;
  roles: string[];
}

export interface AuthSession {
  user: SessionUser;
  organization: SessionOrganization;
  membership: SessionMembership;
  permissions: string[];
  modules: string[];
  features: string[];
}

/** Directory fields the signed-in employee can see in Settings. Compensation is omitted. */
export interface MyProfileRecord {
  name: string;
  email: string;
  personalEmail: string | null;
  avatarUrl: string | null;
  roles: string[];
  jobTitle: string | null;
  department: string | null;
  seniority: string | null;
  location: string | null;
  country: string | null;
  region: string | null;
  timezone: string | null;
  employmentType: string | null;
  status: string | null;
  hireDate: string | null;
  managerName: string | null;
  holidayGroupName: string | null;
  holidayCountries: string[];
}

export interface MemberRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  personalEmail: string | null;
  status: string;
  roles: string[];
  joinedAt: string;
}

export interface InvitationRecord {
  id: string;
  email: string;
  roleKey: string;
  expiresAt: string;
  acceptedAt: string | null;
}

export interface OrganizationProfile {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  locale: string;
  currency: string;
}

export interface ModuleEntitlement {
  key: string;
  name: string;
  enabled: boolean;
  alwaysOn: boolean;
}

export interface FeatureEntitlement {
  key: string;
  name: string;
  moduleKey: string;
  enabled: boolean;
}

export interface AuditRecord {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: string;
  actorUserId: string | null;
}

export interface ErrorLogRecord {
  id: string;
  section: string;
  message: string;
  payload: unknown;
  requestId: string | null;
  actorUserId: string | null;
  createdAt: string;
}

export type GlobalSearchEntityType =
  | 'candidate'
  | 'job'
  | 'account'
  | 'contact'
  | 'talent'
  | 'project';

export interface GlobalSearchItem {
  id: string;
  type: GlobalSearchEntityType;
  title: string;
  subtitle: string | null;
  href: string;
}

export interface GlobalSearchResult {
  query: string;
  items: GlobalSearchItem[];
}

export interface AiGatewayStatus {
  enabled: boolean;
  provider: string | null;
}

export interface TimesheetMonthSummary {
  month: string;
  talentProfileId: string;
  workingDays: number;
  hoursPerWorkday: number;
  targetMinutes: number;
  loggedMinutes: number;
  remainingMinutes: number;
}

export interface TimesheetAccountCapacity {
  accountId: string | null;
  accountName: string;
  allocationPercent: number;
  targetMinutes: number;
  loggedMinutes: number;
  remainingMinutes: number;
}

export interface TimesheetProjectOption {
  id: string;
  name: string;
  accountName?: string | null;
  allocationPercent?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  tasks?: Array<{ id: string; name: string; billable: boolean }>;
}

export interface TimesheetOptions {
  projects: TimesheetProjectOption[];
  basicItems: string[];
  ownTalentProfileId: string | null;
  copyLastWeek: boolean;
  holidayCalendarId: string | null;
  holidayCalendars: HolidayCalendarRecord[];
  hoursPerWorkday: number;
}

export const INTEGRATION_PROVIDERS = {
  HUMAND: 'HUMAND',
  GOOGLE_SSO: 'GOOGLE_SSO',
  DISTIBOT: 'DISTIBOT',
  TARGET_RECRUIT: 'TARGET_RECRUIT',
} as const;

export type IntegrationProviderKey = (typeof INTEGRATION_PROVIDERS)[keyof typeof INTEGRATION_PROVIDERS];

export interface IntegrationSecretFlags {
  [key: string]: boolean;
}

export interface IntegrationRecord {
  provider: IntegrationProviderKey;
  enabled: boolean;
  settings: Record<string, string>;
  configuredSecrets: IntegrationSecretFlags;
  updatedAt: string | null;
}

export interface IntegrationSaveInput {
  provider: IntegrationProviderKey;
  enabled?: boolean;
  settings?: Record<string, string>;
  secrets?: Record<string, string>;
}

export interface IntegrationTestResult {
  ok: boolean;
  testedAt: string;
  message: string;
}

export type HumandSyncStepKey = 'employees' | 'timeoff';

export interface HumandSyncStepProgress {
  key: HumandSyncStepKey;
  label: string;
  total: number | null;
  upserted: number;
  included?: boolean;
  status: 'pending' | 'running' | 'done' | 'error';
}

export interface HumandSyncResult {
  ok: boolean;
  organizationId: string;
  usersFetched: number;
  usersUpserted: number;
  timeOffFetched: number;
  leaveDaysImported: number;
  affectedTimesheets: number;
  skipped: Array<{ email: string; reason: string }>;
  skipCount: number;
  timedOut: boolean;
  running: boolean;
  cycleDone: boolean;
  currentStep: HumandSyncStepKey;
  steps: HumandSyncStepProgress[];
  message: string;
  log: string[];
}

export interface TargetRecruitInspectObject {
  sobject: string;
  ok: boolean;
  queryable: boolean | null;
  label: string | null;
  fieldCount: number;
  sampleFields: string[];
  recordCount: number | null;
  samples: Array<Record<string, unknown>>;
  error: string | null;
}

export interface TargetRecruitInspectResult {
  ok: boolean;
  instanceUrl: string;
  oas: { ok: boolean; paths: string[]; objects: string[]; error: string | null };
  queryableSobjects: number;
  tr1Sobjects: string[];
  objects: TargetRecruitInspectObject[];
  message: string;
}

export type TargetRecruitSyncStepKey = 'accounts' | 'jobs' | 'applicants' | 'allocations' | 'hours';

export interface TargetRecruitSyncStepProgress {
  key: TargetRecruitSyncStepKey;
  label: string;
  sobject: string | null;
  total: number | null;
  fetched: number;
  upserted: number;
  included?: boolean;
  status: 'pending' | 'running' | 'done' | 'error';
  error?: string;
}

export interface TargetRecruitSyncResult {
  ok: boolean;
  organizationId: string;
  jobsFetched: number;
  jobsUpserted: number;
  candidatesFetched: number;
  candidatesUpserted: number;
  accountsFetched: number;
  accountsUpserted: number;
  allocationsFetched: number;
  allocationsUpserted: number;
  hoursFetched: number;
  hoursUpserted: number;
  skipped: Array<{ email?: string; externalId: string; reason: string }>;
  skipCount: number;
  timedOut: boolean;
  cycleDone: boolean;
  running: boolean;
  currentStep: TargetRecruitSyncStepKey;
  steps: TargetRecruitSyncStepProgress[];
  message: string;
  log: string[];
}

export interface HolidayCalendarRecord {
  id: string;
  name: string;
  countries: string[];
  memberCountries: string[];
}

export interface TimesheetQuickWeekResult {
  timesheet: TimesheetRecord;
  copiedCount: number;
  skipped: Array<{ workDate: string; label: string; reason: string }>;
}

export interface TimesheetMonthGridDay {
  date: string;
  minutes: number;
  holidayName: string | null;
  hasPto: boolean;
  timesheetId: string | null;
}

export interface TimesheetMonthGrid {
  month: string;
  talentProfileId: string;
  days: TimesheetMonthGridDay[];
}

export interface TimesheetMonthView {
  summary: TimesheetMonthSummary;
  grid: TimesheetMonthGrid;
  accountCapacities: TimesheetAccountCapacity[];
}

export interface OrganizationHolidayRecord {
  id: string;
  date: string;
  name: string;
  country: string | null;
}

export interface HumandImportResult {
  importedDays: number;
  affectedTimesheets: number;
  skipped: Array<{ email: string; reason: string }>;
}
