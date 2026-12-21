import { describe, expect, it } from 'vitest';
import { highestWeightRoleLabel } from './roles.js';

describe('highestWeightRoleLabel', () => {
  it('returns only the highest-weight role in CamelCase', () => {
    expect(highestWeightRoleLabel(['employee', 'admin', 'manager'])).toBe('Admin');
    expect(highestWeightRoleLabel(['employee', 'sales', 'account_manager'])).toBe('Sales');
    expect(highestWeightRoleLabel(['employee', 'account_manager', 'recruiter'])).toBe(
      'Account Manager',
    );
    expect(highestWeightRoleLabel(['employee', 'manager'])).toBe('Manager');
    expect(highestWeightRoleLabel(['employee', 'recruiter'])).toBe('Recruiter');
  });

  it('falls back to Member when empty', () => {
    expect(highestWeightRoleLabel([])).toBe('Member');
  });
});
