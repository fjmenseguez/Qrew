import { describe, expect, it } from 'vitest';
import { DOCUMENTED_TR1_REST_PATHS } from './target-recruit-inventory.js';
import {
  isClientContactRecordType,
  mapTargetRecruitAccount,
  mapTargetRecruitAllocation,
  mapTargetRecruitCandidate,
  mapTargetRecruitDeliveryJob,
  mapTargetRecruitHour,
  mapTargetRecruitJob,
  mergeDiscoveredPaths,
  normalizeSalesforceInstanceUrl,
  parseOasSummary,
  redactSecret,
  salesforceAuthorizationHeader,
  jobSobjects,
  soqlFieldsForJob,
  stripInvalidSoqlField,
  summarizeOas,
} from './target-recruit-map.js';

describe('normalizeSalesforceInstanceUrl', () => {
  it('forces https and strips path, query, and trailing slash', () => {
    expect(normalizeSalesforceInstanceUrl('distillery.my.salesforce.com/')).toBe(
      'https://distillery.my.salesforce.com',
    );
    expect(normalizeSalesforceInstanceUrl('https://Acme.my.salesforce.com/services/data')).toBe(
      'https://acme.my.salesforce.com',
    );
    expect(normalizeSalesforceInstanceUrl('http://foo.my.salesforce.com')).toBe(
      'https://foo.my.salesforce.com',
    );
  });

  it('rejects empty and invalid values', () => {
    expect(() => normalizeSalesforceInstanceUrl('')).toThrow(/instance URL/);
    expect(() => normalizeSalesforceInstanceUrl('not a url')).toThrow(/invalid/i);
  });
});

describe('salesforceAuthorizationHeader', () => {
  it('uses Bearer without doubling an existing prefix', () => {
    expect(salesforceAuthorizationHeader('00Dsession')).toBe('Bearer 00Dsession');
    expect(salesforceAuthorizationHeader('Bearer 00Dsession')).toBe('Bearer 00Dsession');
  });
});

describe('summarizeOas', () => {
  it('stores paths and object names, not the raw document', () => {
    const summary = summarizeOas({
      openapi: '3.0.1',
      paths: {
        '/services/apexrest/TR1/api/v1/contacts/{contactId}/documents': { get: {} },
        '/invented-should-still-be-listed-from-oas': { get: {} },
      },
      components: {
        schemas: {
          TR1__Job__c: { properties: { Id: {}, Name: {}, TR1__Status__c: {} } },
        },
      },
    });
    expect(summary.paths).toEqual(
      expect.arrayContaining([
        ...DOCUMENTED_TR1_REST_PATHS,
        '/services/apexrest/TR1/api/v1/contacts/{contactId}/documents',
        '/invented-should-still-be-listed-from-oas',
      ]),
    );
    expect(summary.objects).toEqual(expect.arrayContaining(['Account', 'Contact', 'TR1__Job__c']));
    expect(summary.fieldsByObject['TR1__Job__c']).toEqual(['Id', 'Name', 'TR1__Status__c']);
    expect(JSON.stringify(summary)).not.toContain('openapi');
  });

  it('merges documented paths even when OAS is empty', () => {
    const merged = mergeDiscoveredPaths({
      fetchedAt: 't',
      paths: [],
      objects: [],
      fieldsByObject: {},
    });
    expect(merged.paths).toEqual([...DOCUMENTED_TR1_REST_PATHS]);
    expect(merged.objects).toEqual(expect.arrayContaining(['TR1__Closing_Report__c']));
  });
});

describe('jobSobjects', () => {
  it('does not query TR1__Job__c when describe says the org cannot see it', () => {
    expect(jobSobjects(null, ['Account', 'Contact', 'Job__c', 'Opportunity'])).toEqual(['Job__c']);
  });

  it('falls back to well-known names when describe has not run', () => {
    expect(jobSobjects(null, [])).toEqual(expect.arrayContaining(['TR1__Job__c', 'Job__c']));
  });
});

describe('soql field selection', () => {
  it('keeps well-known optional fields when OAS has no field list', () => {
    expect(soqlFieldsForJob(null)).toContain('TR1__Status__c');
    expect(soqlFieldsForJob(null)).toContain('Id');
  });

  it('does not invent field names missing from a populated OAS schema', () => {
    const fields = soqlFieldsForJob({
      fetchedAt: 't',
      paths: [],
      objects: ['TR1__Job__c'],
      fieldsByObject: { TR1__Job__c: ['Id', 'Name', 'TR1__Status__c'] },
    });
    expect(fields).toEqual(['Id', 'Name', 'LastModifiedDate', 'TR1__Status__c']);
  });

  it('strips INVALID_FIELD columns from a retry list', () => {
    expect(
      stripInvalidSoqlField(
        ['Id', 'Name', 'TR1__Bogus__c'],
        "No such column 'TR1__Bogus__c' on entity 'TR1__Job__c'.",
      ),
    ).toEqual(['Id', 'Name']);
  });
});

describe('mapTargetRecruitJob', () => {
  it('maps standard and optional TR1 fields', () => {
    expect(
      mapTargetRecruitJob({
        Id: 'a0J000000000001',
        Name: 'Fallback',
        TR1__Job_Title__c: 'Senior Engineer',
        TR1__Status__c: 'Open',
        TR1__City__c: 'Córdoba',
        TR1__Country__c: 'Argentina',
        TR1__Number_of_Openings__c: 2,
        TR1__Job_Type__c: 'Contract',
      }),
    ).toMatchObject({
      externalId: 'a0J000000000001',
      title: 'Senior Engineer',
      status: 'OPEN',
      employmentType: 'CONTRACT',
      openings: 2,
      location: 'Córdoba, Argentina',
    });
  });
});

describe('mapTargetRecruitCandidate', () => {
  it('maps Contact candidates and skips client record types', () => {
    expect(
      mapTargetRecruitCandidate({
        Id: '003000000000001',
        FirstName: 'Maya',
        LastName: 'Chen',
        Email: 'Maya.Chen@Example.test',
        Title: 'Engineer',
        RecordType: { Name: 'Candidate' },
      }),
    ).toMatchObject({
      externalId: '003000000000001',
      email: 'maya.chen@example.test',
      source: 'TARGET_RECRUIT',
    });
    expect(
      mapTargetRecruitCandidate({
        Id: '003000000000002',
        Email: 'hiring@client.test',
        FirstName: 'Pat',
        LastName: 'Hiring',
        RecordType: { Name: 'Client Contact' },
      }),
    ).toBeNull();
  });

  it('skips contacts without email', () => {
    expect(mapTargetRecruitCandidate({ Id: '003x', FirstName: 'No', LastName: 'Mail' })).toBeNull();
  });
});

describe('isClientContactRecordType', () => {
  it('treats unknown types as candidates and named client types as CRM', () => {
    expect(isClientContactRecordType(null)).toBe(false);
    expect(isClientContactRecordType('Candidate')).toBe(false);
    expect(isClientContactRecordType('Hiring Manager')).toBe(true);
  });
});

describe('delivery maps', () => {
  it('maps Account, Job→Delivery, Closing Report→allocation, and hours', () => {
    expect(
      mapTargetRecruitAccount({
        Id: '001000000000001',
        Name: 'Acme',
        BillingCountry: 'AR',
        Website: 'https://acme.test',
      }),
    ).toMatchObject({ externalId: '001000000000001', name: 'Acme', country: 'AR' });
    expect(
      mapTargetRecruitDeliveryJob({
        Id: 'a0J000000000001',
        Name: 'Platform',
        TR1__Status__c: 'Open',
        TR1__Account__c: '001000000000001',
      }),
    ).toMatchObject({
      externalId: 'a0J000000000001',
      name: 'Platform',
      status: 'ACTIVE',
      accountExternalId: '001000000000001',
    });
    expect(
      mapTargetRecruitAllocation({
        Id: 'a1C000000000001',
        TR1__Job__c: 'a0J000000000001',
        TR1__Start_Date__c: '2026-01-05',
        TR1__Candidate__r: { Email: 'maya@example.test' },
        TR1__Percent_Allocated__c: 50,
      }),
    ).toMatchObject({
      talentEmail: 'maya@example.test',
      jobExternalId: 'a0J000000000001',
      percent: 50,
      status: 'ACTIVE',
    });
    expect(
      mapTargetRecruitHour({
        Id: 'a2H000000000001',
        TR1__Date__c: '2026-01-06',
        TR1__Hours__c: 8,
        TR1__Job__c: 'a0J000000000001',
        TR1__Employee__r: { Email: 'maya@example.test' },
      }),
    ).toMatchObject({
      minutes: 480,
      workDate: '2026-01-06',
      talentEmail: 'maya@example.test',
    });
  });
});

describe('secrets', () => {
  it('never leaves the API key in redacted error text or OAS JSON', () => {
    const key = '00Dsecret-api-key-value';
    expect(redactSecret(`Bearer ${key} failed`, key)).toBe('Bearer [redacted] failed');
    expect(JSON.stringify(summarizeOas({ paths: {} }))).not.toContain(key);
    expect(parseOasSummary(JSON.stringify(summarizeOas({ paths: {} })))?.paths.length).toBeGreaterThan(0);
  });
});
