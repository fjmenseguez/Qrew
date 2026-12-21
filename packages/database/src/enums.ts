// Generated from apps/api/prisma/schema.prisma enum blocks.

export const UserStatus = {
  INVITED: 'INVITED',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DEACTIVATED: 'DEACTIVATED',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const MembershipStatus = {
  ACTIVE: 'ACTIVE',
  DISABLED: 'DISABLED',
} as const;
export type MembershipStatus = (typeof MembershipStatus)[keyof typeof MembershipStatus];

export const OrganizationStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;
export type OrganizationStatus = (typeof OrganizationStatus)[keyof typeof OrganizationStatus];

export const UserActionTokenType = {
  EMAIL_VERIFY: 'EMAIL_VERIFY',
  PASSWORD_RESET: 'PASSWORD_RESET',
} as const;
export type UserActionTokenType = (typeof UserActionTokenType)[keyof typeof UserActionTokenType];

export const CandidateStatus = {
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
} as const;
export type CandidateStatus = (typeof CandidateStatus)[keyof typeof CandidateStatus];

export const JobStatus = {
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  ON_HOLD: 'ON_HOLD',
  CLOSED: 'CLOSED',
} as const;
export type JobStatus = (typeof JobStatus)[keyof typeof JobStatus];

export const EmploymentType = {
  FULL_TIME: 'FULL_TIME',
  CONTRACT: 'CONTRACT',
} as const;
export type EmploymentType = (typeof EmploymentType)[keyof typeof EmploymentType];

export const RemoteType = {
  ONSITE: 'ONSITE',
  HYBRID: 'HYBRID',
  REMOTE: 'REMOTE',
} as const;
export type RemoteType = (typeof RemoteType)[keyof typeof RemoteType];

export const RequirementPriority = {
  REQUIRED: 'REQUIRED',
  PREFERRED: 'PREFERRED',
} as const;
export type RequirementPriority = (typeof RequirementPriority)[keyof typeof RequirementPriority];

export const SkillLevel = {
  BEGINNER: 'BEGINNER',
  INTERMEDIATE: 'INTERMEDIATE',
  ADVANCED: 'ADVANCED',
  EXPERT: 'EXPERT',
} as const;
export type SkillLevel = (typeof SkillLevel)[keyof typeof SkillLevel];

export const SkillVerification = {
  UNVERIFIED: 'UNVERIFIED',
  SELF_REPORTED: 'SELF_REPORTED',
  VERIFIED: 'VERIFIED',
} as const;
export type SkillVerification = (typeof SkillVerification)[keyof typeof SkillVerification];

export const StorageProvider = {
  S3: 'S3',
  AZURE_BLOB: 'AZURE_BLOB',
  GOOGLE_DRIVE: 'GOOGLE_DRIVE',
} as const;
export type StorageProvider = (typeof StorageProvider)[keyof typeof StorageProvider];

export const IntegrationProvider = {
  HUMAND: 'HUMAND',
  GOOGLE_SSO: 'GOOGLE_SSO',
  DISTIBOT: 'DISTIBOT',
  TARGET_RECRUIT: 'TARGET_RECRUIT',
} as const;
export type IntegrationProvider = (typeof IntegrationProvider)[keyof typeof IntegrationProvider];

export const InterviewStatus = {
  SCHEDULED: 'SCHEDULED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type InterviewStatus = (typeof InterviewStatus)[keyof typeof InterviewStatus];

export const InterviewType = {
  PHONE: 'PHONE',
  VIDEO: 'VIDEO',
  ONSITE: 'ONSITE',
  OTHER: 'OTHER',
} as const;
export type InterviewType = (typeof InterviewType)[keyof typeof InterviewType];

export const OfferStatus = {
  DRAFT: 'DRAFT',
  APPROVAL: 'APPROVAL',
  SENT: 'SENT',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  EXPIRED: 'EXPIRED',
} as const;
export type OfferStatus = (typeof OfferStatus)[keyof typeof OfferStatus];

export const FeedbackRecommendation = {
  STRONG_YES: 'STRONG_YES',
  YES: 'YES',
  NEUTRAL: 'NEUTRAL',
  NO: 'NO',
  STRONG_NO: 'STRONG_NO',
} as const;
export type FeedbackRecommendation = (typeof FeedbackRecommendation)[keyof typeof FeedbackRecommendation];

export const AccountStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type AccountStatus = (typeof AccountStatus)[keyof typeof AccountStatus];

export const ContactStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type ContactStatus = (typeof ContactStatus)[keyof typeof ContactStatus];

export const LeadStatus = {
  NEW: 'NEW',
  CONTACTED: 'CONTACTED',
  QUALIFIED: 'QUALIFIED',
  UNQUALIFIED: 'UNQUALIFIED',
  CONVERTED: 'CONVERTED',
} as const;
export type LeadStatus = (typeof LeadStatus)[keyof typeof LeadStatus];

export const OpportunityType = {
  NEW_BUSINESS: 'NEW_BUSINESS',
  RENEWAL: 'RENEWAL',
  EXPANSION: 'EXPANSION',
} as const;
export type OpportunityType = (typeof OpportunityType)[keyof typeof OpportunityType];

export const OpportunityOutcome = {
  OPEN: 'OPEN',
  WON: 'WON',
  LOST: 'LOST',
} as const;
export type OpportunityOutcome = (typeof OpportunityOutcome)[keyof typeof OpportunityOutcome];

export const CrmActivityType = {
  NOTE: 'NOTE',
  TASK: 'TASK',
  CALL: 'CALL',
  MEETING: 'MEETING',
} as const;
export type CrmActivityType = (typeof CrmActivityType)[keyof typeof CrmActivityType];

export const CrmSubjectType = {
  ACCOUNT: 'ACCOUNT',
  CONTACT: 'CONTACT',
  LEAD: 'LEAD',
  OPPORTUNITY: 'OPPORTUNITY',
} as const;
export type CrmSubjectType = (typeof CrmSubjectType)[keyof typeof CrmSubjectType];

export const TalentStatus = {
  ACTIVE: 'ACTIVE',
  BENCH: 'BENCH',
  LEAVE: 'LEAVE',
  TERMINATED: 'TERMINATED',
} as const;
export type TalentStatus = (typeof TalentStatus)[keyof typeof TalentStatus];

export const CareerGoalStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  ACHIEVED: 'ACHIEVED',
  DROPPED: 'DROPPED',
} as const;
export type CareerGoalStatus = (typeof CareerGoalStatus)[keyof typeof CareerGoalStatus];

export const CareerEventType = {
  PROMOTION: 'PROMOTION',
  ROLE_CHANGE: 'ROLE_CHANGE',
  PLAN: 'PLAN',
} as const;
export type CareerEventType = (typeof CareerEventType)[keyof typeof CareerEventType];

export const PerformanceCycleStatus = {
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
} as const;
export type PerformanceCycleStatus = (typeof PerformanceCycleStatus)[keyof typeof PerformanceCycleStatus];

export const PerformanceReviewStatus = {
  NOT_STARTED: 'NOT_STARTED',
  SELF_REVIEW: 'SELF_REVIEW',
  MANAGER_REVIEW: 'MANAGER_REVIEW',
  CALIBRATION: 'CALIBRATION',
  COMPLETED: 'COMPLETED',
} as const;
export type PerformanceReviewStatus = (typeof PerformanceReviewStatus)[keyof typeof PerformanceReviewStatus];

export const AvailabilityStatus = {
  AVAILABLE: 'AVAILABLE',
  PARTIAL: 'PARTIAL',
  ALLOCATED: 'ALLOCATED',
  BENCH: 'BENCH',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type AvailabilityStatus = (typeof AvailabilityStatus)[keyof typeof AvailabilityStatus];

export const StaffingRequestStatus = {
  OPEN: 'OPEN',
  FULFILLED: 'FULFILLED',
  CANCELLED: 'CANCELLED',
} as const;
export type StaffingRequestStatus = (typeof StaffingRequestStatus)[keyof typeof StaffingRequestStatus];

export const StaffingSourceType = {
  MANUAL: 'MANUAL',
  OPPORTUNITY: 'OPPORTUNITY',
  JOB: 'JOB',
  PROJECT: 'PROJECT',
} as const;
export type StaffingSourceType = (typeof StaffingSourceType)[keyof typeof StaffingSourceType];

export const StaffingPriority = {
  REQUIRED: 'REQUIRED',
  PREFERRED: 'PREFERRED',
} as const;
export type StaffingPriority = (typeof StaffingPriority)[keyof typeof StaffingPriority];

export const AllocationStatus = {
  ACTIVE: 'ACTIVE',
  ENDED: 'ENDED',
} as const;
export type AllocationStatus = (typeof AllocationStatus)[keyof typeof AllocationStatus];

export const DeliveryProjectStatus = {
  PLANNED: 'PLANNED',
  ACTIVE: 'ACTIVE',
  ON_HOLD: 'ON_HOLD',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type DeliveryProjectStatus = (typeof DeliveryProjectStatus)[keyof typeof DeliveryProjectStatus];

export const DeliveryBillingModel = {
  TIME_AND_MATERIAL: 'TIME_AND_MATERIAL',
  FIXED_PRICE: 'FIXED_PRICE',
  RETAINER: 'RETAINER',
  INTERNAL: 'INTERNAL',
} as const;
export type DeliveryBillingModel = (typeof DeliveryBillingModel)[keyof typeof DeliveryBillingModel];

export const DeliveryMilestoneStatus = {
  UPCOMING: 'UPCOMING',
  IN_PROGRESS: 'IN_PROGRESS',
  DONE: 'DONE',
  AT_RISK: 'AT_RISK',
  MISSED: 'MISSED',
} as const;
export type DeliveryMilestoneStatus = (typeof DeliveryMilestoneStatus)[keyof typeof DeliveryMilestoneStatus];

export const DeliveryHealthLevel = {
  GREEN: 'GREEN',
  YELLOW: 'YELLOW',
  RED: 'RED',
} as const;
export type DeliveryHealthLevel = (typeof DeliveryHealthLevel)[keyof typeof DeliveryHealthLevel];

export const TimesheetStatus = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type TimesheetStatus = (typeof TimesheetStatus)[keyof typeof TimesheetStatus];

export const TimesheetDecisionAction = {
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  UNSUBMITTED: 'UNSUBMITTED',
  ADMIN_EDITED: 'ADMIN_EDITED',
} as const;
export type TimesheetDecisionAction = (typeof TimesheetDecisionAction)[keyof typeof TimesheetDecisionAction];

export const FinanceRateKind = {
  COST: 'COST',
  BILLING: 'BILLING',
} as const;
export type FinanceRateKind = (typeof FinanceRateKind)[keyof typeof FinanceRateKind];

export const FinanceRateScope = {
  TALENT: 'TALENT',
  PROJECT: 'PROJECT',
} as const;
export type FinanceRateScope = (typeof FinanceRateScope)[keyof typeof FinanceRateScope];

export const AutomationTriggerType = {
  ENTITY_CREATED: 'ENTITY_CREATED',
  ENTITY_UPDATED: 'ENTITY_UPDATED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  DATE_REACHED: 'DATE_REACHED',
  MANUAL: 'MANUAL',
} as const;
export type AutomationTriggerType = (typeof AutomationTriggerType)[keyof typeof AutomationTriggerType];

export const AutomationExecutionStatus = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
} as const;
export type AutomationExecutionStatus = (typeof AutomationExecutionStatus)[keyof typeof AutomationExecutionStatus];

export const AnalyticsExportStatus = {
  PENDING: 'PENDING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;
export type AnalyticsExportStatus = (typeof AnalyticsExportStatus)[keyof typeof AnalyticsExportStatus];
