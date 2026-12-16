# Recruiting / ATS Module

## Candidate
Profile: identity/contact, location/timezone, links, current company/title, seniority, English level, compensation expectation, availability, source, owner/recruiter, status.

Features: notes, tags, documents, activity, duplicate detection, saved views, archive/soft delete.

## Resume
Multiple resumes with one primary. PDF/DOCX upload. Original preserved. AI parsing is an AI feature, not required for upload.

## Structured history
CandidateExperience, CandidateEducation, CandidateSkill. Avoid storing only an unqueryable resume blob.

## Skills
Shared skill catalog. Candidate skill: level, years, last used, verification state.

## Job
Account/client relation where CRM enabled, title/description, status, employment type, openings, location/remote type, compensation/rate range, currency, owner, priority.

## Requirements
Structured skill requirements: required/preferred, minimum level/years and weight. Also support language, timezone/location and other requirements over time.

## Submission
Candidate ↔ Job process record. Candidate can have many submissions. Configurable stage pipeline with history. Default: SOURCED, SCREENING, SUBMITTED, CLIENT_REVIEW, INTERVIEW, OFFER, HIRED, REJECTED, WITHDRAWN.

## Interviews
Type, date/time, duration, interviewer(s), meeting URL, status. Templates and scorecards. Feedback captures scores, strengths, weaknesses, notes and recommendation.

## Assessments (feature)
Templates, assignments/results; technical, English, coding, custom and AI-generated in future.

## Offer
DRAFT → APPROVAL → SENT → ACCEPTED/DECLINED/EXPIRED. Compensation/start date/employment type. Sensitive permission gates.

## Placement
Created from accepted/hired process; start/end, client/job, billing/cost information when entitled. Emits CandidateHired.

## Optional features
`recruiting.assessments`, `recruiting.candidate_portal`, `recruiting.ai_matching`, `recruiting.ai_interview_assistant`.

## Events
CandidateCreated, CandidateUpdated, JobCreated, SubmissionCreated, SubmissionStageChanged, InterviewCompleted, OfferAccepted, CandidateHired.
