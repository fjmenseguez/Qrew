import { describe, expect, it } from 'vitest';
import { isValidSlug, slugifyOrganizationName, withSlugSuffix } from './slug.js';

describe('organization slug helpers', () => {
  it('normalizes accents, spaces, and punctuation into lowercase hyphenated slugs', () => {
    expect(slugifyOrganizationName('Distillery — Córdoba Studio!')).toBe('distillery-cordoba-studio');
    expect(slugifyOrganizationName('   Acme   Inc.  ')).toBe('acme-inc');
    expect(slugifyOrganizationName('!!!')).toBe('workspace');
  });

  it('validates allowed slug formats', () => {
    expect(isValidSlug('acme-staffing')).toBe(true);
    expect(isValidSlug('a1')).toBe(true);
    expect(isValidSlug('A')).toBe(false);
    expect(isValidSlug('Acme')).toBe(false);
    expect(isValidSlug('-leading')).toBe(false);
    expect(isValidSlug('double--dash')).toBe(false);
  });

  it('appends a 4-char hex suffix that remains a valid slug', () => {
    const candidate = withSlugSuffix('acme');
    expect(candidate).toMatch(/^acme-[0-9a-f]{4}$/);
    expect(isValidSlug(candidate)).toBe(true);
  });
});
