import { describe, expect, it } from 'vitest';
import { TargetRecruitClient } from './target-recruit-client.js';
import { TR1_OAS_PATH } from './target-recruit-inventory.js';

const INSTANCE = 'https://acme.my.salesforce.com';
const API_KEY = '00Dsuper-secret-session';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('TargetRecruitClient', () => {
  it('tests OAS with Bearer auth and returns a path/object summary', async () => {
    const calls: Array<{ url: string; authorization: string | null }> = [];
    const client = new TargetRecruitClient(INSTANCE, API_KEY, async (url, init) => {
      calls.push({
        url: String(url),
        authorization: new Headers(init?.headers).get('Authorization'),
      });
      return jsonResponse(200, {
        paths: { [TR1_OAS_PATH]: { get: {} } },
        components: { schemas: { Contact: { properties: { Id: {} } } } },
      });
    });
    const summary = await client.fetchOasSummary();
    expect(calls[0]?.url).toBe(`${INSTANCE}${TR1_OAS_PATH}`);
    expect(calls[0]?.authorization).toBe(`Bearer ${API_KEY}`);
    expect(summary.objects).toContain('Contact');
    expect(JSON.stringify(summary)).not.toContain(API_KEY);
  });

  it('lists queryable sObjects from the Salesforce describe catalog', async () => {
    const client = new TargetRecruitClient(INSTANCE, API_KEY, async (url) => {
      expect(String(url)).toContain('/services/data/v61.0/sobjects');
      return jsonResponse(200, {
        sobjects: [
          { name: 'Account', queryable: true },
          { name: 'TR1__Job__c', queryable: false },
          { name: 'Job__c', queryable: true },
        ],
      });
    });
    await expect(client.listQueryableSobjects()).resolves.toEqual(['Account', 'Job__c']);
  });

  it('falls through to a short timeout error without leaking the key', async () => {
    const client = new TargetRecruitClient(
      INSTANCE,
      API_KEY,
      async (_url, init) => {
        const signal = init?.signal;
        await new Promise<void>((_, reject) => {
          signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
        return jsonResponse(200, {});
      },
      20,
    );
    await expect(client.queryOrganization()).rejects.toThrow(/timed out/);
    await expect(client.queryOrganization()).rejects.toThrowError(
      expect.not.stringContaining(API_KEY),
    );
  });

  it('maps 401 to a rejected-key message and never returns the secret', async () => {
    const client = new TargetRecruitClient(INSTANCE, API_KEY, async () =>
      jsonResponse(401, { message: `bad token ${API_KEY}` }),
    );
    await expect(client.queryOrganization()).rejects.toThrow('Salesforce rejected the API key.');
    try {
      await client.fetchOasSummary();
    } catch (error) {
      expect(String(error)).not.toContain(API_KEY);
    }
  });

  it('paginates SOQL until done or deadline', async () => {
    const client = new TargetRecruitClient(INSTANCE, API_KEY, async (url) => {
      const href = String(url);
      if (href.includes('/query?q=')) {
        return jsonResponse(200, {
          done: false,
          totalSize: 2,
          nextRecordsUrl: '/services/data/v61.0/query/next-1',
          records: [{ Id: '1' }],
        });
      }
      return jsonResponse(200, { done: true, totalSize: 2, records: [{ Id: '2' }] });
    });
    const page = await client.queryAll('SELECT Id FROM TR1__Job__c', { deadline: Date.now() + 5_000 });
    expect(page.records).toHaveLength(2);
  });

  it('reuses Salesforce describe for the same sObject during a sync pass', async () => {
    let describes = 0;
    const client = new TargetRecruitClient(INSTANCE, API_KEY, async (url) => {
      if (String(url).includes('/describe')) {
        describes += 1;
        return jsonResponse(200, { name: 'Contact', queryable: true, fields: [{ name: 'Email' }] });
      }
      return jsonResponse(200, { records: [], done: true, totalSize: 0 });
    });
    await client.describeSobject('Contact');
    await client.describeSobject('Contact');
    expect(describes).toBe(1);
  });

  it('exchanges consumer key and secret for an access token before REST calls', async () => {
    const clientId = '3MVG9consumer-key';
    const clientSecret = 'connected-app-secret';
    const accessToken = 'session-access-token';
    const calls: Array<{ url: string; method: string; authorization: string | null; body: string }> = [];
    const client = new TargetRecruitClient(
      INSTANCE,
      clientId,
      async (url, init) => {
        calls.push({
          url: String(url),
          method: String(init?.method ?? 'GET'),
          authorization: new Headers(init?.headers).get('Authorization'),
          body: typeof init?.body === 'string' ? init.body : String(init?.body ?? ''),
        });
        if (String(url).includes('/services/oauth2/token')) {
          return jsonResponse(200, { access_token: accessToken, instance_url: INSTANCE });
        }
        return jsonResponse(200, { records: [{ Id: 'org' }], done: true, totalSize: 1 });
      },
      8_000,
      clientSecret,
    );
    await client.queryOrganization();
    expect(calls[0]?.url).toBe(`${INSTANCE}/services/oauth2/token`);
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.body).toContain('grant_type=client_credentials');
    expect(calls[0]?.body).toContain(clientId);
    expect(calls[1]?.authorization).toBe(`Bearer ${accessToken}`);
    expect(JSON.stringify(calls[1])).not.toContain(clientSecret);
  });
});
