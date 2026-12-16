# Database Domain Model — Initial Entity Inventory

## Core
Organization, UserIdentity, OrganizationMembership, Role, Permission, RolePermission, MembershipRole, Module, Feature, OrganizationModule, OrganizationFeature, OrganizationEntitlement, UsageCounter, OrganizationSetting, AuditLog, Activity, Task, Document, Notification, SavedView, CustomFieldDefinition.

## CRM
Account, Contact, Lead, Opportunity, OpportunityStage, OpportunityStageHistory.

## Recruiting
Candidate, CandidateExperience, CandidateEducation, Skill, CandidateSkill, Job, JobSkillRequirement, Submission, SubmissionStage, SubmissionStageHistory, InterviewTemplate, Interview, InterviewFeedback, AssessmentTemplate, Assessment, AssessmentResult, Offer, Placement.

## Talent
TalentProfile, TalentSkill, SkillAssessment, Certification, CareerGoal, PerformanceCycle, PerformanceReview.

## Staffing
TalentAvailability, StaffingRequest, StaffingRequirement, Allocation.

## Delivery
Project, ProjectMilestone, ProjectHealthSnapshot, ProjectTeamMember.

## Timesheets
Timesheet, TimesheetEntry, TimesheetApprovalHistory.

## Finance
Rate, FinancialProjection.

## Automation
WorkflowDefinition, WorkflowTrigger, WorkflowCondition, WorkflowAction, WorkflowExecution, WorkflowExecutionStep.

## AI
AIProviderConfiguration, AICapabilityConfiguration, PromptDefinition, PromptVersion, AIExecution.

Exact schema is designed milestone-by-milestone; do not create every table in Milestone 1.
