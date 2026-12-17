import { Inject, Injectable } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import {
  INTEGRATION_PROVIDERS,
  type IntegrationProviderKey,
  type IntegrationRecord,
  type IntegrationSaveInput,
  type IntegrationTestResult,
} from '@qrew/types';
import { validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { SecretBox } from '../storage/secret-box.js';

const PROVIDERS = Object.values(INTEGRATION_PROVIDERS);

function isProvider(value: string): value is IntegrationProviderKey {
  return (PROVIDERS as string[]).includes(value);
}

@Injectable()
export class IntegrationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SecretBox) private readonly secrets: SecretBox,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(organizationId: string): Promise<IntegrationRecord[]> {
    const rows = await this.prisma.organizationIntegration.findMany({
      where: { organizationId },
    });
    const byProvider = new Map(rows.map((row) => [row.provider, row]));
    return PROVIDERS.map((provider) => this.toRecord(provider, byProvider.get(provider) ?? null));
  }

  async save(organizationId: string, actorUserId: string, input: IntegrationSaveInput): Promise<IntegrationRecord> {
    if (!isProvider(input.provider)) {
      throw validationError('Unknown integration.');
    }
    const existing = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: input.provider } },
    });
    const settings = this.mergeSettings(existing?.settings, input.settings);
    const nextSecrets = this.mergeSecrets(existing?.encryptedSecrets ?? '', input.secrets);
    const enabled = input.enabled ?? existing?.enabled ?? true;

    const row = await this.prisma.organizationIntegration.upsert({
      where: { organizationId_provider: { organizationId, provider: input.provider } },
      create: {
        id: newId(),
        organizationId,
        provider: input.provider,
        enabled,
        settings,
        encryptedSecrets: nextSecrets,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      update: {
        enabled,
        settings,
        encryptedSecrets: nextSecrets,
        updatedBy: actorUserId,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'IntegrationUpdated',
      resourceType: 'integration',
      resourceId: row.id,
      metadata: { provider: input.provider, enabled },
    });
    return this.toRecord(input.provider, row);
  }

  async openSecrets(
    organizationId: string,
    provider: IntegrationProviderKey,
  ): Promise<Record<string, string> | null> {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider } },
    });
    if (!row?.enabled || !row.encryptedSecrets) {
      return null;
    }
    return this.readSecrets(row.encryptedSecrets);
  }

  async findGoogleSso(): Promise<{ clientId: string; clientSecret: string } | null> {
    const rows = await this.prisma.organizationIntegration.findMany({
      where: { provider: 'GOOGLE_SSO', enabled: true },
    });
    for (const row of rows) {
      const settings = this.asStringMap(row.settings);
      const secrets = this.readSecrets(row.encryptedSecrets);
      const clientId = settings.clientId?.trim() || secrets.clientId?.trim() || '';
      const clientSecret = secrets.clientSecret?.trim() || '';
      if (clientId && clientSecret) {
        return { clientId, clientSecret };
      }
    }
    return null;
  }

  async test(organizationId: string, provider: string): Promise<IntegrationTestResult> {
    if (!isProvider(provider)) {
      throw validationError('Unknown integration.');
    }
    const testedAt = new Date().toISOString();
    try {
      const message =
        provider === INTEGRATION_PROVIDERS.GOOGLE_SSO
          ? await this.testGoogleSso(organizationId)
          : provider === INTEGRATION_PROVIDERS.HUMAND
            ? await this.testHumand(organizationId)
            : await this.testDistibot(organizationId);
      return { ok: true, testedAt, message };
    } catch (error) {
      return {
        ok: false,
        testedAt,
        message: error instanceof Error ? error.message : 'Connection test failed.',
      };
    }
  }

  async sendDistibotReminder(organizationId: string, text: string): Promise<boolean> {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: 'DISTIBOT' } },
    });
    if (!row?.enabled) {
      return false;
    }
    const settings = this.asStringMap(row.settings);
    const webhookUrl = settings.webhookUrl?.trim();
    if (!webhookUrl) {
      return false;
    }
    const secrets = this.readSecrets(row.encryptedSecrets);
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secrets.apiKey ? { Authorization: `Bearer ${secrets.apiKey}` } : {}),
      },
      body: JSON.stringify({ text }),
    });
    return response.ok;
  }

  private async testGoogleSso(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.GOOGLE_SSO);
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const clientId = settings.clientId?.trim() || secrets.clientId?.trim() || '';
    const clientSecret = secrets.clientSecret?.trim() || '';
    if (!clientId || !clientSecret) {
      throw new Error('Save a Google Client ID and Client secret first.');
    }
    const redirectUri = `${loadEnv().WEB_ORIGIN.replace(/\/$/, '')}/api/v1/auth/oauth/google/callback`;
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code: 'qrew-connection-test',
      redirect_uri: redirectUri,
    });
    const response = await this.fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const errorCode = typeof response.json.error === 'string' ? response.json.error : '';
    if (response.status === 401 || errorCode === 'invalid_client') {
      throw new Error('Google rejected the client ID or secret.');
    }
    if (errorCode === 'redirect_uri_mismatch') {
      throw new Error(
        `Google redirect_uri mismatch. Add this exact URI in Google Cloud: ${redirectUri}`,
      );
    }
    if (errorCode === 'invalid_grant' || errorCode === 'invalid_request' || response.status < 500) {
      return `Google accepted the OAuth client. Use redirect URI ${redirectUri}`;
    }
    throw new Error('Google token endpoint did not accept this client.');
  }

  private async testHumand(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.HUMAND);
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const apiKey = secrets.apiKey?.trim() || '';
    const base = (settings.baseUrl?.trim() || 'https://api.humand.co').replace(/\/$/, '');
    if (!apiKey) {
      throw new Error('Save a Humand API key first.');
    }
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      'x-api-key': apiKey,
      Accept: 'application/json',
    };
    const urls = [`${base}/v1/me`, `${base}/me`, base];
    let lastStatus = 0;
    for (const url of urls) {
      const response = await this.fetchJson(url, { method: 'GET', headers });
      lastStatus = response.status;
      if (response.status === 401 || response.status === 403) {
        throw new Error('Humand rejected the API key.');
      }
      if (response.status >= 200 && response.status < 500) {
        return `Humand reachable at ${base} (HTTP ${response.status}).`;
      }
    }
    throw new Error(`Humand did not respond successfully (HTTP ${lastStatus || 'network error'}).`);
  }

  private async testDistibot(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.DISTIBOT);
    const settings = this.asStringMap(row.settings);
    const webhookUrl = settings.webhookUrl?.trim();
    if (!webhookUrl) {
      throw new Error('Save a DistiBot webhook URL first.');
    }
    const secrets = this.readSecrets(row.encryptedSecrets);
    const response = await this.fetchJson(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secrets.apiKey ? { Authorization: `Bearer ${secrets.apiKey}` } : {}),
      },
      body: JSON.stringify({ text: 'Qrew connection test: DistiBot webhook is configured.' }),
    });
    if (response.status >= 200 && response.status < 300) {
      return `DistiBot webhook accepted the test message (HTTP ${response.status}).`;
    }
    throw new Error(`DistiBot webhook returned HTTP ${response.status}.`);
  }

  private async requireRow(organizationId: string, provider: IntegrationProviderKey) {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider } },
    });
    if (!row) {
      throw new Error('Save this integration before testing.');
    }
    return row;
  }

  private async fetchJson(
    url: string,
    init: RequestInit,
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      let json: Record<string, unknown> = {};
      try {
        const parsed = (await response.json()) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          json = parsed as Record<string, unknown>;
        }
      } catch {
        json = {};
      }
      return { status: response.status, json };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Connection timed out after 8 seconds.');
      }
      throw new Error(error instanceof Error ? error.message : 'Network error.');
    } finally {
      clearTimeout(timer);
    }
  }

  private toRecord(
    provider: IntegrationProviderKey,
    row: {
      enabled: boolean;
      settings: unknown;
      encryptedSecrets: string;
      updatedAt: Date;
    } | null,
  ): IntegrationRecord {
    const secrets = row ? this.readSecrets(row.encryptedSecrets) : {};
    const configuredSecrets: Record<string, boolean> = {};
    for (const key of Object.keys(secrets)) {
      configuredSecrets[key] = Boolean(secrets[key]);
    }
    return {
      provider,
      enabled: row?.enabled ?? false,
      settings: row ? this.asStringMap(row.settings) : {},
      configuredSecrets,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  private mergeSettings(existing: unknown, incoming?: Record<string, string>): Record<string, string> {
    const current = this.asStringMap(existing);
    if (!incoming) {
      return current;
    }
    const next = { ...current };
    for (const [key, value] of Object.entries(incoming)) {
      next[key] = value.trim();
    }
    return next;
  }

  private mergeSecrets(sealed: string, incoming?: Record<string, string>): string {
    const current = this.readSecrets(sealed);
    if (!incoming) {
      return sealed;
    }
    const next = { ...current };
    for (const [key, value] of Object.entries(incoming)) {
      const trimmed = value.trim();
      if (trimmed) {
        next[key] = trimmed;
      }
    }
    if (Object.keys(next).length === 0) {
      return '';
    }
    return this.secrets.seal(JSON.stringify(next));
  }

  private readSecrets(sealed: string): Record<string, string> {
    if (!sealed.trim()) {
      return {};
    }
    try {
      const parsed = JSON.parse(this.secrets.open(sealed)) as unknown;
      return this.asStringMap(parsed);
    } catch {
      return {};
    }
  }

  private asStringMap(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'string') {
        result[key] = item;
      }
    }
    return result;
  }
}
