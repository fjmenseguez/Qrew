import { MODULE_KEYS, FEATURE_KEYS, type ModuleKey } from '@qrew/types';

export const FEATURE_CATALOG: Array<{
  key: string;
  name: string;
  moduleKey: ModuleKey;
}> = [
  { key: FEATURE_KEYS.RECRUITING_ASSESSMENTS, name: 'Recruiting assessments', moduleKey: MODULE_KEYS.RECRUITING },
  { key: FEATURE_KEYS.RECRUITING_CANDIDATE_PORTAL, name: 'Candidate portal', moduleKey: MODULE_KEYS.RECRUITING },
  { key: FEATURE_KEYS.RECRUITING_AI_MATCHING, name: 'AI matching', moduleKey: MODULE_KEYS.RECRUITING },
  { key: FEATURE_KEYS.TALENT_SKILLS, name: 'Skills matrix', moduleKey: MODULE_KEYS.TALENT },
  { key: FEATURE_KEYS.TALENT_ASSESSMENTS, name: 'Skill assessments', moduleKey: MODULE_KEYS.TALENT },
  { key: FEATURE_KEYS.TALENT_CAREER, name: 'Career development', moduleKey: MODULE_KEYS.TALENT },
  { key: FEATURE_KEYS.TALENT_PERFORMANCE, name: 'Performance', moduleKey: MODULE_KEYS.TALENT },
  { key: FEATURE_KEYS.STAFFING_MATCHING, name: 'Deterministic matching', moduleKey: MODULE_KEYS.STAFFING },
  { key: FEATURE_KEYS.STAFFING_BENCH, name: 'Bench dashboard', moduleKey: MODULE_KEYS.STAFFING },
  { key: FEATURE_KEYS.STAFFING_FORECAST, name: 'Staffing forecast', moduleKey: MODULE_KEYS.STAFFING },
  { key: FEATURE_KEYS.STAFFING_AI_RECOMMENDATIONS, name: 'AI recommendations', moduleKey: MODULE_KEYS.STAFFING },
  { key: FEATURE_KEYS.DELIVERY_MILESTONES, name: 'Project milestones', moduleKey: MODULE_KEYS.DELIVERY },
  { key: FEATURE_KEYS.DELIVERY_HEALTH, name: 'Project health', moduleKey: MODULE_KEYS.DELIVERY },
  { key: FEATURE_KEYS.TIMESHEETS_APPROVAL, name: 'Timesheet approval', moduleKey: MODULE_KEYS.TIMESHEETS },
  { key: FEATURE_KEYS.FINANCE_FORECAST, name: 'Finance forecast', moduleKey: MODULE_KEYS.FINANCE },
  { key: FEATURE_KEYS.FINANCE_ACTUALS, name: 'Timesheet actuals', moduleKey: MODULE_KEYS.FINANCE },
  { key: FEATURE_KEYS.AUTOMATION_WEBHOOKS, name: 'Outbound webhooks', moduleKey: MODULE_KEYS.AUTOMATION },
  { key: FEATURE_KEYS.ANALYTICS_EXPORT, name: 'Dashboard export', moduleKey: MODULE_KEYS.ANALYTICS },
  { key: FEATURE_KEYS.ANALYTICS_SAVED_REPORTS, name: 'Saved reports', moduleKey: MODULE_KEYS.ANALYTICS },
];
