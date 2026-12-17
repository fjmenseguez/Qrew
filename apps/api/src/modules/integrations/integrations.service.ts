import { Inject, Injectable } from '@nestjs/common';
import {
  INTEGRATION_PROVIDERS,
  type IntegrationProviderKey,
  type IntegrationRecord,
  type IntegrationSaveInput,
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
