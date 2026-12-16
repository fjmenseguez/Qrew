# Talent Module

## Talent Profile
Internal employee/contractor lifecycle: job title, seniority, department, manager, location/timezone, employment type, hire date, status.

Default statuses: ACTIVE, BENCH, LEAVE, TERMINATED. Staffing availability remains a separate concept.

## Candidate conversion
When Recruiting emits CandidateHired and Talent is enabled, a Talent handler can create/link a TalentProfile idempotently. Recruiting never calls TalentService directly.

## Skills / Skill Matrix
TalentSkill: skill, level, years, verified, verifier, last used. Matrix views by person/team/skill.

## Skill Assessments
Self score, manager score, formal assessment score and final score; preserve history.

## Certifications
Name, issuer, issued/expiry dates, credential link/document.

## Career (feature)
Career paths, development goals, promotion history and development plans.

## Performance (feature)
Cycles, self review, manager review, optional peer/360 feedback, goals and final outcome.

## Optional features
`talent.skills`, `talent.assessments`, `talent.career`, `talent.performance`.

## Events
TalentCreated, TalentUpdated, TalentSkillChanged, TalentStatusChanged.
