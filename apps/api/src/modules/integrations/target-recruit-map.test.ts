import { describe, expect, it } from 'vitest';
import { DOCUMENTED_TR1_REST_PATHS } from './target-recruit-inventory.js';
import {
  applicantSobjects,
  closingReportSobjects,
  isClientContactRecordType,
  isNoiseSobject,
  mapTargetRecruitAccount,
  mapTargetRecruitAllocation,
  mapTargetRecruitApplicant,
  mapTargetRecruitCandidate,
  mapTargetRecruitDeliveryJob,
  mapTargetRecruitHour,
  mapTargetRecruitJob,
  describeMissingTalentEmail,
  isLikelyEmailAddressField,
  mergeDiscoveredPaths,
  normalizeSalesforceInstanceUrl,
  parseOasSummary,
  redactSecret,
  salesforceAuthorizationHeader,
  jobSobjects,
  soqlFieldsForJob,
  stripInvalidSoqlField,
  expandRelatedPersonEmailFields,
  filterSoqlFieldsForDescribedObject,
  summarizeOas,
  timesheetHourSobjects,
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
    expect(merged.objects).toEqual(
      expect.arrayContaining(['TR1__Closing_Report__c', 'AVTRRT__Job__c', 'AVTRRT__Placement__c']),
    );
  });
});

describe('jobSobjects', () => {
  it('does not query TR1__Job__c when describe says the org cannot see it', () => {
    expect(jobSobjects(null, ['Account', 'Contact', 'Job__c', 'Opportunity'])).toEqual(['Job__c']);
  });

  it('prefers Avature jobs when they are queryable', () => {
    expect(
      jobSobjects(null, ['Account', 'AVTRRT__Job__c', 'AVTRRT__Placement__c', 'TMS__Timesheet__c']),
    ).toEqual(['AVTRRT__Job__c']);
  });

  it('ignores BatchJob and other noise objects', () => {
    expect(isNoiseSobject('AsyncApexJob')).toBe(true);
    expect(isNoiseSobject('AVTRRT__Job__Feed')).toBe(true);
    expect(isNoiseSobject('AVTRRT__Job__c')).toBe(false);
    expect(jobSobjects(null, ['AsyncApexJob', 'BatchJob', 'AVTRRT__Job__c'])).toEqual(['AVTRRT__Job__c']);
  });

  it('falls back to well-known names when describe has not run', () => {
    expect(jobSobjects(null, [])).toEqual(
      expect.arrayContaining(['AVTRRT__Job__c', 'TR1__Job__c', 'Job__c']),
    );
  });
});

describe('placement and timesheet sobjects', () => {
  it('selects Avature placements and TMS timesheets from describe', () => {
    const described = [
      'Account',
      'AVTRRT__Placement__c',
      'AVTRRT__Placement__History',
      'TMS__Timesheet__c',
      'TMS__Timesheet__History',
    ];
    expect(closingReportSobjects(null, described)).toEqual(['AVTRRT__Placement__c']);
    expect(timesheetHourSobjects(null, described)).toEqual(['TMS__Timesheet__c']);
    expect(
      applicantSobjects(null, ['AVTRRT__Job_Applicant__c', 'AVTRRT__Job_Applicant__History']),
    ).toEqual(['AVTRRT__Job_Applicant__c']);
  });
});

describe('soql field selection', () => {
  it('keeps well-known optional fields when OAS has no field list', () => {
    expect(soqlFieldsForJob(null)).toContain('TR1__Status__c');
    expect(soqlFieldsForJob(null)).toContain('AVTRRT__Job_Title__c');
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

  it('strips an unknown Salesforce relationship path in one retry', () => {
    expect(
      stripInvalidSoqlField(
        [
          'Id',
          'AVTRRT__Bill_Rate__c',
          'AVTRRT__Contact__r.Email',
          'AVTRRT__Contact__r.FirstName',
          'AVTRRT__Candidate__r.Email',
        ],
        "Didn't understand relationship 'AVTRRT__Contact__r' in field path.",
      ),
    ).toEqual(['Id', 'AVTRRT__Bill_Rate__c', 'AVTRRT__Candidate__r.Email']);
  });

  it('drops relationship selects when describe has no matching lookup', () => {
    expect(
      filterSoqlFieldsForDescribedObject(
        ['Id', 'Name', 'AVTRRT__Bill_Rate__c', 'AVTRRT__Contact__r.Email', 'AVTRRT__Candidate__r.Email'],
        {
          fields: ['Id', 'Name', 'AVTRRT__Bill_Rate__c', 'AVTRRT__Candidate__c'],
          relationshipNames: ['AVTRRT__Candidate__r'],
        },
      ),
    ).toEqual(['Id', 'Name', 'AVTRRT__Bill_Rate__c', 'AVTRRT__Candidate__r.Email']);
  });

  it('rewrites package relationship paths to the org relationshipName', () => {
    expect(
      filterSoqlFieldsForDescribedObject(
        ['Id', 'AVTRRT__Contact__r.Email', 'AVTRRT__Candidate__r.Email'],
        {
          fields: ['Id', 'AVTRRT__Candidate__c'],
          lookups: [
            {
              name: 'AVTRRT__Candidate__c',
              relationshipName: 'Candidate__r',
              referenceTo: ['Contact'],
            },
          ],
        },
      ),
    ).toEqual([
      'Id',
      'Candidate__r.Email',
      'Candidate__r.AVTRRT__Email__c',
      'Candidate__r.FirstName',
      'Candidate__r.LastName',
      'Candidate__r.Name',
    ]);
  });

  it('adds email fields on the Job Applicant itself when Contact_Candidate is empty', async () => {
    const fields = await expandRelatedPersonEmailFields(
      {
        describeSobject: async () => ({ fields: ['Email'] }),
      },
      ['Id', 'Name'],
      {
        fields: ['Id', 'Name', 'AVTRRT__Email__c', 'AVTRRT__Home_Email__c', 'Groove_Outbound_Email_Counter__c'],
        lookups: [
          {
            name: 'OwnerId',
            relationshipName: 'Owner',
            referenceTo: ['User'],
          },
        ],
      },
    );
    expect(fields).toEqual(['Id', 'Name', 'AVTRRT__Email__c', 'AVTRRT__Home_Email__c']);
    expect(fields.some((field) => field.startsWith('Owner.'))).toBe(false);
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
      accountExternalId: null,
    });
  });

  it('maps Avature job fields', () => {
    expect(
      mapTargetRecruitJob({
        Id: 'a0A000000000001',
        Name: 'Fallback',
        AVTRRT__Job_Title__c: 'Staff Engineer',
        AVTRRT__Job_Status__c: 'Open',
        AVTRRT__City__c: 'Córdoba',
        AVTRRT__Country__c: 'Argentina',
        AVTRRT__Number_of_Openings__c: 3,
        AVTRRT__Employment_Type__c: 'Contract',
        AVTRRT__Account__c: '001000000000009',
        AVTRRT__Min_Pay_Rate__c: 40,
        AVTRRT__Max_Pay_Rate__c: 80,
      }),
    ).toMatchObject({
      title: 'Staff Engineer',
      status: 'OPEN',
      employmentType: 'CONTRACT',
      openings: 3,
      location: 'Córdoba, Argentina',
      accountExternalId: '001000000000009',
      compensationMin: 40,
      compensationMax: 80,
    });
  });
});

describe('isLikelyEmailAddressField', () => {
  it('keeps address fields and drops bounce/opt-out metadata', () => {
    expect(isLikelyEmailAddressField('Email')).toBe(true);
    expect(isLikelyEmailAddressField('AVTRRT__Email__c')).toBe(true);
    expect(isLikelyEmailAddressField('HasOptedOutOfEmail')).toBe(false);
    expect(isLikelyEmailAddressField('EmailBouncedReason')).toBe(false);
    expect(isLikelyEmailAddressField('AVTRRT__Automated_PayPackage_Email_Sent__c')).toBe(false);
    expect(isLikelyEmailAddressField('AVTRRT__Home_Email__c')).toBe(true);
    expect(isLikelyEmailAddressField('AVTRRT__Other_Emails__c')).toBe(true);
    expect(isLikelyEmailAddressField('DaScoopComposer__Email_2__c')).toBe(true);
    expect(isLikelyEmailAddressField('DaScoopComposer__Email_Domain__c')).toBe(false);
    expect(isLikelyEmailAddressField('FCMS__PortalEmailAlert__c')).toBe(false);
    expect(isLikelyEmailAddressField('Groove_Outbound_Email_Counter__c')).toBe(false);
    expect(isLikelyEmailAddressField('Valid_Email__c')).toBe(false);
    expect(isLikelyEmailAddressField('AVTRRT__Recruiter_Email__c')).toBe(false);
    expect(isLikelyEmailAddressField('AVTRRT__Assigned_Recruiter_Email__c')).toBe(false);
    expect(isLikelyEmailAddressField('AVTRRT__Candidate_Email__c')).toBe(true);
  });
});

describe('mapTargetRecruitApplicant', () => {
  it('reads Avature Home_Email and Other_Emails when Contact.Email is empty', () => {
    expect(
      mapTargetRecruitApplicant({
        Id: 'a32Qm000000J0h3IAC',
        Name: 'Maya Chen',
        AVTRRT__Job__c: 'a0J000000000001',
        AVTRRT__Contact_Candidate__r: {
          Name: 'Maya Chen',
          Email: null,
          DaScoopComposer__Email_Domain__c: 'example.test',
          AVTRRT__Home_Email__c: 'maya.home@example.test',
        },
      })?.candidate.email,
    ).toBe('maya.home@example.test');
    expect(
      mapTargetRecruitApplicant({
        Id: 'a32Qm000000J0h3IAD',
        Name: 'Maya Chen',
        AVTRRT__Job__c: 'a0J000000000001',
        AVTRRT__Contact_Candidate__r: {
          Email: null,
          AVTRRT__Other_Emails__c: 'maya.other@example.test, skip@example.test',
        },
      })?.candidate.email,
    ).toBe('maya.other@example.test');
  });

  it('reads Avature Contact_Candidate email when Contact.Email is empty', () => {
    expect(
      mapTargetRecruitApplicant({
        Id: 'a32Qm000000AV63IAG',
        Name: 'Maya Chen',
        AVTRRT__Job__c: 'a0J000000000001',
        AVTRRT__Contact_Candidate__r: {
          Name: 'Maya Chen',
          Email: null,
          HasOptedOutOfEmail: false,
          AVTRRT__Email__c: 'maya@example.test',
        },
      })?.candidate.email,
    ).toBe('maya@example.test');
  });

  it('reads email on the Job Applicant row itself', () => {
    expect(
      mapTargetRecruitApplicant({
        Id: 'a32Qm000000ARRyIAO',
        Name: 'Maya Chen',
        AVTRRT__Job__c: 'a0J000000000001',
        AVTRRT__Email__c: 'maya.applicant@example.test',
        AVTRRT__Contact_Candidate__r: {
          Email: null,
          AVTRRT__Home_Email__c: null,
        },
      })?.candidate.email,
    ).toBe('maya.applicant@example.test');
  });

  it('maps an Avature job applicant onto a candidate and submission stage', () => {
    expect(
      mapTargetRecruitApplicant({
        Id: 'a1A000000000001',
        Name: 'Maya Chen',
        AVTRRT__Job__c: 'a0J000000000001',
        AVTRRT__Status__c: 'Interview',
        AVTRRT__Contact__c: '003000000000001',
        AVTRRT__Contact__r: { Email: 'maya@example.test', FirstName: 'Maya', LastName: 'Chen' },
      }),
    ).toMatchObject({
      jobExternalId: 'a0J000000000001',
      stageKey: 'INTERVIEW',
      candidate: { email: 'maya@example.test', firstName: 'Maya' },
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
    expect(
      mapTargetRecruitAllocation({
        Id: 'a1P000000000001',
        AVTRRT__Job__c: 'a0A000000000001',
        AVTRRT__Account__c: '001000000000001',
        AVTRRT__Start_Date__c: '2026-02-01',
        AVTRRT__End_Date__c: '2026-12-31',
        AVTRRT__Placement_Status__c: 'Active',
        AVTRRT__Bill_Rate__c: 120,
        AVTRRT__Pay_Rate__c: 70,
        AVTRRT__Contact__r: { Email: 'maya@example.test', FirstName: 'Maya', LastName: 'Chen' },
      }),
    ).toMatchObject({
      talentEmail: 'maya@example.test',
      talentFirstName: 'Maya',
      talentLastName: 'Chen',
      jobExternalId: 'a0A000000000001',
      billingRate: 120,
      costRate: 70,
      status: 'ACTIVE',
    });
    expect(
      mapTargetRecruitAllocation({
        Id: 'a3FQm000000G0fSMAS',
        AVTRRT__Start_Date__c: '2026-02-01',
        AVTRRT__Job_Applicant__c: 'a32Qm000000ASCZIA4',
        AVTRRT__Contact_Candidate__r: { AVTRRT__Home_Email__c: null },
        AVTRRT__Hiring_Manager__r: { Email: 'hiring@client.test' },
        AVTRRT__Recruiter_Email__c: 'recruiter@distillery.com',
        AVTRRT__Job_Applicant__r: {
          AVTRRT__Assigned_Recruiter_Email__c: 'recruiter@distillery.com',
          AVTRRT__Candidate_Email__c: 'maya.placed@example.test',
        },
      }),
    ).toMatchObject({ talentEmail: 'maya.placed@example.test' });
    expect(
      mapTargetRecruitAllocation({
        Id: 'a1P000000000003',
        AVTRRT__Start_Date__c: '2026-02-01',
        AVTRRT__Email__c: 'maya@example.test',
      }),
    ).toMatchObject({ talentEmail: 'maya@example.test' });
    expect(
      mapTargetRecruitAllocation({
        Id: 'a1P000000000004',
        AVTRRT__Start_Date__c: '2026-02-01',
        AVTRRT__Candidate__r: { AVTRRT__Email__c: 'maya@example.test', Name: 'Maya Chen' },
      }),
    ).toMatchObject({ talentEmail: 'maya@example.test' });
    expect(
      describeMissingTalentEmail({
        Id: 'a1P000000000009',
        AVTRRT__Candidate__c: '003000000000001',
        AVTRRT__Candidate__r: { Id: '003000000000001', Email: null },
        AVTRRT__Email__c: null,
      }),
    ).toContain('AVTRRT__Candidate__c=003000000000001');
    expect(
      mapTargetRecruitHour({
        Id: 'a2T000000000001',
        TMS__Week_Start_Date__c: '2026-01-05',
        TMS__Total_Hours__c: 32,
        TMS__OT_Hours__c: 8,
        TMS__Job__c: 'a0A000000000001',
        TMS__Contact__r: { Email: 'maya@example.test' },
      }),
    ).toMatchObject({
      minutes: 2400,
      workDate: '2026-01-05',
      talentEmail: 'maya@example.test',
      jobExternalId: 'a0A000000000001',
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
