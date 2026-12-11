import { MODULE_KEYS, OPTIONAL_MODULE_KEYS, type ModuleKey } from '@qrew/types';

export const MODULE_CATALOG: Array<{
  key: ModuleKey;
  name: string;
  alwaysOn: boolean;
}> = [
  { key: MODULE_KEYS.CORE, name: 'Core', alwaysOn: true },
  { key: MODULE_KEYS.CRM, name: 'CRM', alwaysOn: false },
  { key: MODULE_KEYS.RECRUITING, name: 'Recruiting', alwaysOn: false },
  { key: MODULE_KEYS.TALENT, name: 'Talent', alwaysOn: false },
  { key: MODULE_KEYS.STAFFING, name: 'Staffing', alwaysOn: false },
  { key: MODULE_KEYS.DELIVERY, name: 'Delivery', alwaysOn: false },
  { key: MODULE_KEYS.TIMESHEETS, name: 'Timesheets', alwaysOn: false },
  { key: MODULE_KEYS.FINANCE, name: 'Finance', alwaysOn: false },
  { key: MODULE_KEYS.AUTOMATION, name: 'Automation', alwaysOn: false },
  { key: MODULE_KEYS.ANALYTICS, name: 'Analytics', alwaysOn: false },
  { key: MODULE_KEYS.AI, name: 'AI', alwaysOn: false },
];

export function isOptionalModule(key: string): key is (typeof OPTIONAL_MODULE_KEYS)[number] {
  return (OPTIONAL_MODULE_KEYS as readonly string[]).includes(key);
}
