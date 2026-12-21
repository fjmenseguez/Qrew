import { describe, expect, it } from 'vitest';
import { sortRoleKeys } from './membership-roles.js';

describe('sortRoleKeys', () => {
  it('deduplicates and orders known roles', () => {
    expect(sortRoleKeys(['employee', 'admin', 'recruiter', 'admin'])).toEqual([
      'admin',
      'recruiter',
      'employee',
    ]);
    expect(sortRoleKeys(['recruiter', 'account_manager', 'sales', 'manager'])).toEqual([
      'sales',
      'account_manager',
      'manager',
      'recruiter',
    ]);
  });
});