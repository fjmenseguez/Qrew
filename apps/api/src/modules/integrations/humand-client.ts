import { extractHumandUserItems } from './humand-map.js';

export const DEFAULT_HUMAND_BASE_URL = 'https://api-prod.humand.co/public/api/v1';

export function normalizeHumandBaseUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim().replace(/\/$/, '');
  return trimmed || DEFAULT_HUMAND_BASE_URL;
}

export function humandAuthorizationHeader(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Save a Humand API key first.');
  }
  if (/^basic\s+/i.test(trimmed)) {
    return trimmed;
  }
  return `Basic ${trimmed}`;
}

export function isCronAuthorized(
  authorization: string | undefined,
  secret: string,
  extras: { vercelCron?: string } = {},
): boolean {
  if ((extras.vercelCron ?? '').trim() === '1') {
    return true;
  }
  const expected = secret.trim();
  if (!expected) {
    return false;
  }
  const header = (authorization ?? '').trim();
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  return header === expected || bearer === expected || header === `Bearer ${expected}`;
}

type FetchLike = typeof fetch;

export class HumandClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 8_000,
  ) {}

  async getUsers(
    page: number,
    limit: number,
    search?: string,
  ): Promise<{ count: number; users: unknown[] }> {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search?.trim()) {
      params.set('search', search.trim());
    }
    const json = await this.getJson(`/users?${params.toString()}`);
    const users = extractHumandUserItems(json);
    const count =
      typeof json.count === 'number'
        ? json.count
        : typeof json.total === 'number'
          ? json.total
          : users.length;
    return { count, users };
  }

  async getTimeOffRequests(
    page: number,
    limit: number,
    employeeInternalId?: string,
  ): Promise<{
    count: number;
    items: unknown[];
    totalPages: number;
  }> {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      states: 'APPROVED',
    });
    if (employeeInternalId?.trim()) {
      params.set('employeeInternalId', employeeInternalId.trim());
    }
    const json = await this.getJson(`/time-off/requests?${params.toString()}`);
    const items = Array.isArray(json.items) ? json.items : [];
    const count = typeof json.count === 'number' ? json.count : items.length;
    const totalPages =
      typeof json.totalPages === 'number'
        ? json.totalPages
        : Math.max(1, Math.ceil(count / Math.max(limit, 1)));
    return { count, items, totalPages };
  }

  private async getJson(path: string): Promise<Record<string, unknown>> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          Authorization: humandAuthorizationHeader(this.apiKey),
        },
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error('Humand rejected the API key.');
      }
      let json: Record<string, unknown> = {};
      try {
        const parsed = (await response.json()) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          json = parsed as Record<string, unknown>;
        }
      } catch {
        json = {};
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`Humand returned HTTP ${response.status}.`);
      }
      return json;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Humand timed out after ${Math.round(this.timeoutMs / 1000)} seconds.`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}
