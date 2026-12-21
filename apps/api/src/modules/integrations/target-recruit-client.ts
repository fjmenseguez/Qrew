import { SALESFORCE_API_VERSION, TR1_OAS_PATH } from './target-recruit-inventory.js';
import {
  normalizeSalesforceInstanceUrl,
  redactSecret,
  salesforceAuthorizationHeader,
  summarizeOas,
  type TargetRecruitOasSummary,
} from './target-recruit-map.js';

type FetchLike = typeof fetch;

export type SalesforceQueryPage = {
  done: boolean;
  totalSize: number;
  nextRecordsUrl: string | null;
  records: unknown[];
};

type SalesforceDescribeResult = {
  name: string;
  label: string | null;
  queryable: boolean;
  fields: string[];
  relationshipNames: string[];
  lookups: Array<{ name: string; relationshipName: string; referenceTo: string[] }>;
};

export class TargetRecruitClient {
  private accessToken: string | null = null;
  private baseUrl: string;
  private readonly describeCache = new Map<string, SalesforceDescribeResult>();

  constructor(
    instanceUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 12_000,
    private readonly apiSecret = '',
  ) {
    this.baseUrl = instanceUrl.replace(/\/$/, '');
  }

  async fetchOasSummary(): Promise<TargetRecruitOasSummary> {
    const json = await this.requestJson(TR1_OAS_PATH);
    return summarizeOas(json);
  }

  async queryOrganization(): Promise<void> {
    await this.query(`SELECT Id FROM Organization LIMIT 1`);
  }

  async describeSobject(name: string): Promise<SalesforceDescribeResult> {
    const cached = this.describeCache.get(name);
    if (cached) {
      return cached;
    }
    const described = await this.loadDescribe(name);
    this.describeCache.set(name, described);
    return described;
  }

  private async loadDescribe(name: string): Promise<SalesforceDescribeResult> {
    const json = await this.requestJson(
      `/services/data/${SALESFORCE_API_VERSION}/sobjects/${encodeURIComponent(name)}/describe`,
    );
    const fields = Array.isArray(json.fields) ? json.fields : [];
    const fieldNames: string[] = [];
    const relationshipNames: string[] = [];
    const lookups: Array<{ name: string; relationshipName: string; referenceTo: string[] }> = [];
    for (const field of fields) {
      if (!field || typeof field !== 'object') {
        continue;
      }
      const row = field as {
        name?: unknown;
        relationshipName?: unknown;
        referenceTo?: unknown;
      };
      if (typeof row.name === 'string') {
        fieldNames.push(row.name);
      }
      if (typeof row.relationshipName === 'string' && row.relationshipName.trim()) {
        relationshipNames.push(row.relationshipName);
        const referenceTo = Array.isArray(row.referenceTo)
          ? row.referenceTo.filter((item): item is string => typeof item === 'string')
          : [];
        lookups.push({
          name: typeof row.name === 'string' ? row.name : row.relationshipName,
          relationshipName: row.relationshipName,
          referenceTo,
        });
      }
    }
    return {
      name: typeof json.name === 'string' ? json.name : name,
      label: typeof json.label === 'string' ? json.label : null,
      queryable: json.queryable === true,
      fields: fieldNames,
      relationshipNames,
      lookups,
    };
  }

  async listQueryableSobjects(): Promise<string[]> {
    const json = await this.requestJson(`/services/data/${SALESFORCE_API_VERSION}/sobjects`);
    const rows = Array.isArray(json.sobjects) ? json.sobjects : [];
    const names: string[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') {
        continue;
      }
      const item = row as { name?: unknown; queryable?: unknown };
      if (item.queryable === true && typeof item.name === 'string' && item.name.trim()) {
        names.push(item.name);
      }
    }
    return names;
  }

  async query(soql: string): Promise<SalesforceQueryPage> {
    const encoded = encodeURIComponent(soql).replace(/%20/g, '+');
    return this.parseQuery(await this.requestJson(`/services/data/${SALESFORCE_API_VERSION}/query?q=${encoded}`));
  }

  async queryNext(nextRecordsUrl: string): Promise<SalesforceQueryPage> {
    return this.parseQuery(await this.requestJson(nextRecordsUrl));
  }

  async queryAll(
    soql: string,
    options: { deadline: number; pageLimit?: number },
  ): Promise<{ records: unknown[]; timedOut: boolean; fetched: number }> {
    const records: unknown[] = [];
    let timedOut = false;
    if (Date.now() > options.deadline) {
      return { records, timedOut: true, fetched: 0 };
    }
    let page = await this.query(soql);
    records.push(...page.records);
    while (!page.done && page.nextRecordsUrl) {
      if (Date.now() > options.deadline) {
        timedOut = true;
        break;
      }
      page = await this.queryNext(page.nextRecordsUrl);
      records.push(...page.records);
      if (options.pageLimit && records.length >= options.pageLimit) {
        break;
      }
    }
    return { records, timedOut, fetched: records.length };
  }

  private parseQuery(json: Record<string, unknown>): SalesforceQueryPage {
    const records = Array.isArray(json.records) ? json.records : [];
    return {
      done: json.done !== false,
      totalSize: typeof json.totalSize === 'number' ? json.totalSize : records.length,
      nextRecordsUrl: typeof json.nextRecordsUrl === 'string' ? json.nextRecordsUrl : null,
      records,
    };
  }

  private async requestJson(path: string): Promise<Record<string, unknown>> {
    const token = await this.ensureAccessToken();
    const url = path.startsWith('http') ? path : `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          Authorization: salesforceAuthorizationHeader(token),
        },
        signal: controller.signal,
      });
      const parsed = await this.readBody(response);
      if (response.status === 401 || response.status === 403) {
        throw new Error('Salesforce rejected the API key.');
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(this.salesforceErrorMessage(parsed, response.status));
      }
      return parsed;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Salesforce timed out after ${Math.round(this.timeoutMs / 1000)} seconds.`);
      }
      throw new Error(this.redact(error instanceof Error ? error.message : 'Network error.'));
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureAccessToken(): Promise<string> {
    if (this.accessToken) {
      return this.accessToken;
    }
    const secret = this.apiSecret.trim();
    if (!secret) {
      this.accessToken = this.apiKey.trim();
      return this.accessToken;
    }
    const token = await this.fetchOAuthToken();
    this.accessToken = token;
    return token;
  }

  private async fetchOAuthToken(): Promise<string> {
    const endpoints = this.tokenEndpoints();
    let lastMessage = 'Salesforce OAuth token request failed.';
    for (const tokenUrl of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(tokenUrl, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'client_credentials',
            client_id: this.apiKey.trim(),
            client_secret: this.apiSecret.trim(),
          }),
          signal: controller.signal,
        });
        const parsed = await this.readBody(response);
        const accessToken = typeof parsed.access_token === 'string' ? parsed.access_token.trim() : '';
        if (accessToken && response.status >= 200 && response.status < 300) {
          if (typeof parsed.instance_url === 'string' && parsed.instance_url.trim()) {
            this.baseUrl = normalizeSalesforceInstanceUrl(parsed.instance_url);
          }
          return accessToken;
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error('Salesforce rejected the API key or secret.');
        }
        lastMessage = this.salesforceErrorMessage(parsed, response.status);
        const grant = typeof parsed.error === 'string' ? parsed.error : '';
        if (grant !== 'unsupported_grant_type' && grant !== 'invalid_client' && response.status < 400) {
          break;
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw new Error(`Salesforce timed out after ${Math.round(this.timeoutMs / 1000)} seconds.`);
        }
        if (error instanceof Error && /rejected the API key/i.test(error.message)) {
          throw error;
        }
        lastMessage = error instanceof Error ? error.message : lastMessage;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error(this.redact(lastMessage));
  }

  private tokenEndpoints(): string[] {
    const instanceToken = `${this.baseUrl}/services/oauth2/token`;
    const host = this.baseUrl.toLowerCase();
    const login =
      host.includes('sandbox') || host.includes('.cs') || host.includes('test.salesforce.com')
        ? 'https://test.salesforce.com/services/oauth2/token'
        : 'https://login.salesforce.com/services/oauth2/token';
    return [...new Set([instanceToken, login])];
  }

  private async readBody(response: Response): Promise<Record<string, unknown>> {
    let parsed: unknown = {};
    try {
      parsed = await response.json();
    } catch {
      return {};
    }
    if (Array.isArray(parsed) && parsed[0] && typeof parsed[0] === 'object') {
      return parsed[0] as Record<string, unknown>;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  }

  private salesforceErrorMessage(json: Record<string, unknown>, status: number): string {
    const message =
      (typeof json.error_description === 'string' && json.error_description) ||
      (typeof json.message === 'string' && json.message) ||
      (typeof json.error === 'string' && json.error) ||
      `Salesforce returned HTTP ${status}.`;
    return this.redact(message.replace(/\s+/g, ' ').trim());
  }

  private redact(text: string): string {
    return redactSecret(redactSecret(text, this.apiKey), this.apiSecret);
  }
}
