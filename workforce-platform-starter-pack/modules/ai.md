# AI Module / AI Platform

AI is provider-agnostic and capability-oriented.

## Gateway
Business modules call:
- `resume.parse`
- `candidate.summarize`
- `candidate.match`
- `job.generate`
- `job.extract_requirements`
- `interview.generate_questions`
- `interview.summarize`
- `interview.evaluate`
- `talent.skill_gap`
- `staffing.recommend`
- `sales.summarize_account`
- `sales.next_action`

They never call provider SDKs directly.

## Provider adapters
OpenAI, Anthropic, Gemini. Configuration supports default provider/model and later per-capability routing.

## Prompt registry
PromptDefinition + immutable PromptVersion. AIExecution records capability, provider/model, prompt version, latency, token/usage data, cost estimate, status and safe trace metadata.

## Structured output
Parsing/matching/evaluation returns validated schemas. Reject/repair invalid model output rather than persisting arbitrary text.

Example candidate match:
```json
{
  "score": 92,
  "skillsScore": 95,
  "experienceScore": 90,
  "englishScore": 85,
  "availabilityScore": 100,
  "strengths": [],
  "gaps": [],
  "recommendation": ""
}
```

## Human control
AI recommendations are advisory for hiring/performance decisions. Preserve human authorship/overrides and avoid silently changing business-critical statuses.

## Data/privacy
Minimize data sent to providers, redact unnecessary sensitive fields, configure retention/privacy settings where provider capabilities allow, and never put secrets in prompts/logs.

## Usage
Entitlements may include monthly limits. Usage accounting must be atomic/idempotent enough to prevent obvious double counting from retries.
