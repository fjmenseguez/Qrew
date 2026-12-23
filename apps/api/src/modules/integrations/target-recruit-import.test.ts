import { describe, expect, it } from 'vitest';
import {
  classifyTrRecord,
  indexByExternalId,
  lastCompletedSalesforceId,
  trAccountExpected,
  trCandidateExpected,
  trMatches,
} from './target-recruit-import.js';

describe('trMatches', () => {
  it('skips when mapped Salesforce fields already match', () => {
    expect(
      trMatches(
        {
          name: 'Acme',
          website: 'https://acme.test',
          employeeCount: 12,
          annualRevenue: '1000.00',
          deletedAt: null,
        },
        {
          name: 'Acme',
          website: 'https://acme.test',
          employeeCount: 12,
          annualRevenue: 1000,
          deletedAt: null,
        },
      ),
    ).toBe(true);
  });

  it('updates when a mapped field changed', () => {
    expect(
      trMatches({ name: 'Acme', phone: '1' }, { name: 'Acme', phone: '2' }),
    ).toBe(false);
  });

  it('compares dates by calendar day', () => {
    expect(
      trMatches(
        { startDate: new Date('2024-01-02T00:00:00.000Z') },
        { startDate: '2024-01-02' },
      ),
    ).toBe(true);
  });
});

describe('classifyTrRecord', () => {
  it('creates, updates, or skips', () => {
    expect(classifyTrRecord(undefined, () => false)).toBe('create');
    expect(classifyTrRecord({ id: '1' }, () => true)).toBe('update');
    expect(classifyTrRecord({ id: '1' }, () => false)).toBe('skip');
  });

  it('indexes rows by Salesforce Id', () => {
    const index = indexByExternalId([
      { id: 'a', externalId: '001xx' },
      { id: 'b', externalId: null },
    ]);
    expect(index.get('001xx')?.id).toBe('a');
    expect(index.size).toBe(1);
  });

  it('skips an account whose Salesforce fields already match', () => {
    const draft = {
      externalId: '001xx',
      name: 'Acme',
      website: 'https://acme.test',
      phone: null,
      industry: null,
      country: 'US',
      accountType: null,
      accountCode: null,
      shortName: null,
      billingAddress: null,
      notes: null,
      employeeCount: 3,
      annualRevenue: 10,
      size: null,
      clientStatus: null,
      leadChannel: null,
      salesRegion: null,
    };
    const existing = { ...trAccountExpected(draft), id: 'acc1', externalId: '001xx' };
    expect(classifyTrRecord(existing, (row) => !trMatches(row, trAccountExpected(draft)))).toBe(
      'skip',
    );
  });

  it('does not advance the Salesforce cursor past an incomplete parallel write', () => {
    const done = new Set(['a', 'b']);
    expect(lastCompletedSalesforceId(['a', 'b', 'c'], done, '')).toEqual({
      lastId: 'b',
      incomplete: true,
    });
    expect(lastCompletedSalesforceId(['a', 'b'], done, '')).toEqual({
      lastId: 'b',
      incomplete: false,
    });
  });

  it('skips a candidate whose recruiting fields already match', () => {
    const draft = {
      externalId: '003xx',
      firstName: 'Maya',
      lastName: 'Chen',
      email: 'maya@example.test',
      phone: null,
      location: null,
      currentTitle: null,
      linkedinUrl: null,
      source: 'TARGET_RECRUIT' as const,
    };
    expect(trMatches({ ...trCandidateExpected(draft) }, trCandidateExpected(draft))).toBe(true);
  });
});
