# Global Domain Model

## Core relationships
```text
Organization
 ├─ Membership/User
 ├─ Module/Feature Entitlements
 ├─ Roles/Permissions
 └─ Settings

Account
 ├─ Contact
 ├─ Opportunity ──> Job / Staffing Request
 └─ Project

Candidate
 └─ Submission ──> Job
      ├─ Interview
      ├─ Assessment
      └─ Offer
           └─ Placement
                └─ TalentProfile (event-driven when enabled)

TalentProfile
 ├─ TalentSkill
 ├─ Assessment
 ├─ Availability
 └─ Allocation ──> Project
                     └─ Timesheet / Financial projection
```

## Shared platform concepts
Activity, Task, Note, Document, Tag, CustomFieldDefinition, SavedView, AuditLog, Notification.

## Important identity rule
Candidate and TalentProfile are different lifecycle concepts but may reference a common Person/Party identity in a later normalization. Do not prematurely merge every table. Preserve traceability from Candidate → Placement → TalentProfile.

## Cross-module event examples
CandidateCreated, JobCreated, SubmissionStatusChanged, InterviewCompleted, OfferAccepted, CandidateHired, TalentCreated, TalentAvailabilityChanged, OpportunityWon, ProjectCreated, AllocationCreated, AllocationEndingSoon.
