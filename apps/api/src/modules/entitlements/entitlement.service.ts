import { Inject, Injectable } from '@nestjs/common';
import {
  ANALYTICS_FEATURE_KEYS,
  DELIVERY_FEATURE_KEYS,
  FINANCE_FEATURE_KEYS,
  MODULE_KEYS,
  STAFFING_FEATURE_KEYS,
  TALENT_FEATURE_KEYS,
  TIMESHEET_FEATURE_KEYS,
  type FeatureEntitlement,
} from '@qrew/types';
import { moduleNotEnabled, featureNotEnabled, validationError } from '../../common/app.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { MODULE_CATALOG, isOptionalModule } from './module-catalog.js';
import { FEATURE_CATALOG } from './feature-catalog.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class EntitlementService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async listModules(organizationId: string) {
    const rows = await this.prisma.organizationModule.findMany({
      where: { organizationId },
    });
    const enabled = new Map(rows.map((row) => [row.moduleKey, row.enabled]));
    return MODULE_CATALOG.map((module) => ({
      key: module.key,
      name: module.name,
      alwaysOn: module.alwaysOn,
      enabled: module.alwaysOn ? true : Boolean(enabled.get(module.key)),
    }));
  }

  async enabledModuleKeys(organizationId: string): Promise<string[]> {
    const modules = await this.listModules(organizationId);
    return modules.filter((module) => module.enabled).map((module) => module.key);
  }

  async enabledFeatureKeys(organizationId: string): Promise<string[]> {
    const rows = await this.prisma.organizationFeature.findMany({
      where: { organizationId, enabled: true },
    });
    return rows.map((row) => String(row.featureKey));
  }

  async assertModule(organizationId: string, moduleKey: string) {
    const modules = await this.listModules(organizationId);
    const found = modules.find((module) => module.key === moduleKey);
    if (!found?.enabled) {
      throw moduleNotEnabled(moduleKey);
    }
  }

  async assertFeature(organizationId: string, featureKey: string) {
    const features = await this.enabledFeatureKeys(organizationId);
    if (!features.includes(featureKey)) {
      throw featureNotEnabled(featureKey);
    }
  }

  async setModule(
    organizationId: string,
    actorUserId: string,
    moduleKey: string,
    enabled: boolean,
  ) {
    if (moduleKey === MODULE_KEYS.CORE) {
      throw validationError('The Core module cannot be disabled.');
    }
    if (!isOptionalModule(moduleKey)) {
      throw validationError('Unknown module.');
    }

    await this.prisma.organizationModule.upsert({
      where: {
        organizationId_moduleKey: { organizationId, moduleKey },
      },
      update: { enabled },
      create: { organizationId, moduleKey, enabled },
    });

    if (enabled && moduleKey === MODULE_KEYS.TALENT) {
      await this.prisma.organizationFeature.createMany({
        data: TALENT_FEATURE_KEYS.map((featureKey) => ({
          organizationId,
          featureKey,
          enabled: true,
        })),
        skipDuplicates: true,
      });
    }
    if (enabled && moduleKey === MODULE_KEYS.STAFFING) {
      await this.prisma.organizationFeature.createMany({
        data: STAFFING_FEATURE_KEYS.map((featureKey) => ({
          organizationId,
          featureKey,
          enabled: true,
        })),
        skipDuplicates: true,
      });
    }
    const autoFeatures = {
      [MODULE_KEYS.DELIVERY]: DELIVERY_FEATURE_KEYS,
      [MODULE_KEYS.TIMESHEETS]: TIMESHEET_FEATURE_KEYS,
      [MODULE_KEYS.FINANCE]: FINANCE_FEATURE_KEYS,
      [MODULE_KEYS.ANALYTICS]: ANALYTICS_FEATURE_KEYS,
    } as const;
    const extra = autoFeatures[moduleKey as keyof typeof autoFeatures];
    if (enabled && extra) {
      await this.prisma.organizationFeature.createMany({
        data: extra.map((featureKey) => ({
          organizationId,
          featureKey,
          enabled: true,
        })),
        skipDuplicates: true,
      });
    }

    await this.audit.record({
      organizationId,
      actorUserId,
      action: enabled ? 'module.enabled' : 'module.disabled',
      resourceType: 'module',
      resourceId: moduleKey,
    });

    return this.listModules(organizationId);
  }

  async listFeatures(organizationId: string): Promise<FeatureEntitlement[]> {
    const modules = await this.enabledModuleKeys(organizationId);
    const rows = await this.prisma.organizationFeature.findMany({ where: { organizationId } });
    const enabled = new Map(rows.map((row) => [row.featureKey, row.enabled]));
    return FEATURE_CATALOG.filter((feature) => modules.includes(feature.moduleKey)).map((feature) => ({
      key: feature.key,
      name: feature.name,
      moduleKey: feature.moduleKey,
      enabled: Boolean(enabled.get(feature.key)),
    }));
  }

  async setFeature(organizationId: string, actorUserId: string, featureKey: string, enabled: boolean) {
    const found = FEATURE_CATALOG.find((feature) => feature.key === featureKey);
    if (!found) {
      throw validationError('Unknown feature.');
    }
    await this.assertModule(organizationId, found.moduleKey);
    await this.prisma.organizationFeature.upsert({
      where: { organizationId_featureKey: { organizationId, featureKey } },
      update: { enabled },
      create: { organizationId, featureKey, enabled },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: enabled ? 'feature.enabled' : 'feature.disabled',
      resourceType: 'feature',
      resourceId: featureKey,
    });
    return this.listFeatures(organizationId);
  }
}
