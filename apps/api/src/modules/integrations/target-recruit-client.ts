import { SALESFORCE_API_VERSION, TR1_OAS_PATH } from './target-recruit-inventory.js';
import {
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

export class TargetRecruitClient {
  constructor(
    private readonly instanceUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 8_000,
  ) {}

  async fetchOasSummary(): Promise<TargetRecruitOasSummary> {
    const json = await this.requestJson(TR1_OAS_PATH);
    return summarizeOas(json);
  }

  async queryOrganization(): Promise<void> {
    await this.query(`SELECT Id FROM Organization LIMIT 1`);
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
    options: { deadline: number; pageLimit?: number } ,
  ): Promise<{ records: unknown[]; timedOut: boolean; fetched: number }> {
    const pageLimit = options.pageLimit ?? 200;
    const records: unknown[] = [];
    let page = await this.query(`${soql} LIMIT ${pageLimit}`);
    records.push(...page.records);
    let timedOut = false;
    while (!page.done && page.nextRecordsUrl) {
      if (Date.now() > options.deadline) {
        timedOut = true;
        break;
      }
      page = await this.queryNext(page.nextRecordsUrl);
      records.push(...page.records);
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
    const url = path.startsWith('http') ? path : `${this.instanceUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          Authorization: salesforceAuthorizationHeader(this.apiKey),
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
      throw new Error(redactSecret(error instanceof Error ? error.message : 'Network error.', this.apiKey));
    } finally {
      clearTimeout(timer);
    }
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
      (typeof json.message === 'string' && json.message) ||
      (typeof json.error_description === 'string' && json.error_description) ||
      `Salesforce returned HTTP ${status}.`;
    return redactSecret(message.replace(/\s+/g, ' ').trim(), this.apiKey);
  }
}
