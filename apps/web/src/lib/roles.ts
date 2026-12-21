import { ROLE_TEMPLATES } from '@qrew/types';

function toCamelLabel(key: string): string {
  return key
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');
}

/** Highest-weight membership role for header chrome (Admin > Sales > Account Manager > Manager > Recruiter > Employee). */
export function highestWeightRoleLabel(roles: string[]): string {
  for (const template of ROLE_TEMPLATES) {
    if (roles.includes(template.key)) {
      return template.name;
    }
  }
  const first = roles[0];
  return first ? toCamelLabel(first) : 'Member';
}
