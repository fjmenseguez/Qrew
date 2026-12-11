import {
  ANALYTICS_FEATURE_KEYS,
  ANALYTICS_SOURCES,
  AUTH_PROVIDERS,
  DELIVERY_FEATURE_KEYS,
  FINANCE_FEATURE_KEYS,
  MODULE_KEYS,
  ROLE_TEMPLATES,
  STAFFING_FEATURE_KEYS,
  TALENT_FEATURE_KEYS,
  TIMESHEET_FEATURE_KEYS,
} from '@qrew/types';
import { DeliveryService } from '../src/modules/delivery/delivery.service.js';
import { TimesheetService } from '../src/modules/timesheets/timesheet.service.js';
import { FinanceService } from '../src/modules/finance/finance.service.js';
import { AnalyticsService } from '../src/modules/analytics/analytics.service.js';
import { AutomationService } from '../src/modules/automation/automation.service.js';
import { PrismaClient } from '@qrew/database';
import argon2 from 'argon2';
import { newId } from '../src/common/ids.js';
import { provisionOrganization } from '../src/modules/tenancy/provision-organization.js';
import { RecruitingService } from '../src/modules/recruiting/recruiting.service.js';
import { HiringService } from '../src/modules/recruiting/hiring.service.js';
import { CrmService } from '../src/modules/crm/crm.service.js';
import { TalentService } from '../src/modules/talent/talent.service.js';
import { StaffingService } from '../src/modules/staffing/staffing.service.js';
import { AuditService } from '../src/modules/audit/audit.service.js';
import { DomainEventService } from '../src/modules/events/domain-event.service.js';

const prisma = new PrismaClient();

async function upsertUser(email: string, name: string, password: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  const passwordHash = await argon2.hash(password);
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash, name, status: 'ACTIVE', emailVerifiedAt: new Date() },
      })
    : await prisma.user.create({
        data: {
          id: newId(),
          email,
          name,
          passwordHash,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });
  await prisma.userIdentity.upsert({
    where: { userId_provider: { userId: user.id, provider: AUTH_PROVIDERS.PASSWORD } },
    update: { subject: user.id },
    create: {
      id: newId(),
      userId: user.id,
      provider: AUTH_PROVIDERS.PASSWORD,
      subject: user.id,
    },
  });
  return user;
}

async function ensureOrg(input: {
  userId: string;
  name: string;
  slug: string;
  modules: string[];
}) {
  const existing = await prisma.organization.findUnique({ where: { slug: input.slug } });
  const organizationId =
    existing?.id ??
    (await provisionOrganization(prisma, {
      name: input.name,
      slug: input.slug,
      createdBy: input.userId,
      enabledModules: input.modules,
    }));

  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { organizationId_key: { organizationId, key: 'admin' } },
  });
  const membership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId: input.userId } },
  });
  if (!membership) {
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId,
        userId: input.userId,
        createdBy: input.userId,
        updatedBy: input.userId,
        roles: { create: { roleId: adminRole.id } },
      },
    });
  }
}

async function syncPermissions() {
  const permissionKeys = [...new Set(ROLE_TEMPLATES.flatMap((role) => [...role.permissions]))];
  await prisma.permission.createMany({
    data: permissionKeys.map((key) => ({ key })),
    skipDuplicates: true,
  });
  const organizations = await prisma.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    for (const template of ROLE_TEMPLATES) {
      const role =
        (await prisma.role.findUnique({
          where: { organizationId_key: { organizationId: organization.id, key: template.key } },
        })) ??
        (await prisma.role.create({
          data: {
            id: newId(),
            organizationId: organization.id,
            key: template.key,
            name: template.name,
          },
        }));
      await prisma.rolePermission.createMany({
        data: template.permissions.map((permissionKey) => ({
          roleId: role.id,
          permissionKey,
        })),
        skipDuplicates: true,
      });
    }
  }
}

async function main() {
  const password = 'QrewAdmin123!';
  const alice = await upsertUser('alice@acme.test', 'Alice Admin', password);
  const bob = await upsertUser('bob@northstar.test', 'Bob Admin', password);

  await ensureOrg({
    userId: alice.id,
    name: 'Acme Staffing',
    slug: 'acme',
    modules: [
      MODULE_KEYS.CRM,
      MODULE_KEYS.RECRUITING,
      MODULE_KEYS.TALENT,
      MODULE_KEYS.STAFFING,
      MODULE_KEYS.DELIVERY,
      MODULE_KEYS.TIMESHEETS,
      MODULE_KEYS.FINANCE,
      MODULE_KEYS.AUTOMATION,
      MODULE_KEYS.ANALYTICS,
    ],
  });
  await ensureOrg({
    userId: bob.id,
    name: 'Northstar Consulting',
    slug: 'northstar',
    modules: [],
  });
  await syncPermissions();

  const acme = await prisma.organization.findUniqueOrThrow({ where: { slug: 'acme' } });
  await prisma.organizationModule.upsert({
    where: { organizationId_moduleKey: { organizationId: acme.id, moduleKey: MODULE_KEYS.TALENT } },
    update: { enabled: true },
    create: { organizationId: acme.id, moduleKey: MODULE_KEYS.TALENT, enabled: true },
  });
  await prisma.organizationModule.upsert({
    where: { organizationId_moduleKey: { organizationId: acme.id, moduleKey: MODULE_KEYS.STAFFING } },
    update: { enabled: true },
    create: { organizationId: acme.id, moduleKey: MODULE_KEYS.STAFFING, enabled: true },
  });
  for (const moduleKey of [
    MODULE_KEYS.DELIVERY,
    MODULE_KEYS.TIMESHEETS,
    MODULE_KEYS.FINANCE,
    MODULE_KEYS.AUTOMATION,
    MODULE_KEYS.ANALYTICS,
  ]) {
    await prisma.organizationModule.upsert({
      where: { organizationId_moduleKey: { organizationId: acme.id, moduleKey } },
      update: { enabled: true },
      create: { organizationId: acme.id, moduleKey, enabled: true },
    });
  }
  await prisma.organizationFeature.createMany({
    data: [
      ...TALENT_FEATURE_KEYS,
      ...STAFFING_FEATURE_KEYS,
      ...DELIVERY_FEATURE_KEYS,
      ...TIMESHEET_FEATURE_KEYS,
      ...FINANCE_FEATURE_KEYS,
      ...ANALYTICS_FEATURE_KEYS,
    ].map((featureKey) => ({
      organizationId: acme.id,
      featureKey,
      enabled: true,
    })),
    skipDuplicates: true,
  });
  const audit = new AuditService(prisma as never);
  const events = new DomainEventService(audit);
  const recruiting = new RecruitingService(prisma as never, audit);
  const hiring = new HiringService(prisma as never, recruiting, events);
  const crm = new CrmService(prisma as never, events);
  const talent = new TalentService(prisma as never, events);
  const staffing = new StaffingService(prisma as never, events);
  const delivery = new DeliveryService(prisma as never, events);
  const timesheets = new TimesheetService(prisma as never, events);
  const finance = new FinanceService(prisma as never, audit);
  const automation = new AutomationService(prisma as never, events);
  const analytics = new AnalyticsService(prisma as never, events, finance);
  await recruiting.ensurePipeline(acme.id);
  await hiring.ensureDefaultTemplate(acme.id);
  await crm.ensurePipeline(acme.id);
  const existingPeople = await prisma.talentProfile.count({ where: { organizationId: acme.id, deletedAt: null } });
  if (existingPeople === 0) {
    const person = await talent.createPerson(acme.id, alice.id, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: 'maya.chen@acme.test',
      jobTitle: 'Staff Engineer',
      department: 'Engineering',
      seniority: 'Staff',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      location: 'Austin',
      hireDate: '2024-03-11',
    });
    await talent.addSkill(acme.id, alice.id, person.id, [...TALENT_FEATURE_KEYS], {
      name: 'TypeScript',
      level: 'EXPERT',
      years: 8,
      verified: true,
    });
    await talent.addCertification(acme.id, alice.id, person.id, {
      name: 'AWS Solutions Architect',
      issuer: 'Amazon',
      issuedAt: '2025-01-15',
      expiresAt: '2028-01-15',
    });
    await staffing.updateAvailability(acme.id, alice.id, person.id, { status: 'BENCH' });
  }
  const existingRequests = await prisma.staffingRequest.count({ where: { organizationId: acme.id, deletedAt: null } });
  if (existingRequests === 0) {
    const maya = await prisma.talentProfile.findFirst({
      where: { organizationId: acme.id, email: 'maya.chen@acme.test', deletedAt: null },
    });
    const request = await staffing.createRequest(
      acme.id,
      alice.id,
      {
        title: 'Platform squad — Staff Engineer',
        seniority: 'Staff',
        timezone: 'America/Chicago',
        roleCount: 1,
        allocationPercent: 100,
        startDate: '2026-09-21',
      },
      [MODULE_KEYS.TALENT, MODULE_KEYS.STAFFING],
    );
    await staffing.addRequirement(
      acme.id,
      alice.id,
      request.id,
      { name: 'TypeScript', priority: 'REQUIRED', minLevel: 'ADVANCED', minYears: 5 },
      [MODULE_KEYS.TALENT, MODULE_KEYS.STAFFING],
    );
    if (maya) {
      await staffing.updateAvailability(acme.id, alice.id, maya.id, { status: 'BENCH' });
    }
  }
  const existingProjects = await prisma.deliveryProject.count({ where: { organizationId: acme.id, deletedAt: null } });
  if (existingProjects === 0) {
    const maya = await prisma.talentProfile.findFirst({
      where: { organizationId: acme.id, email: 'maya.chen@acme.test', deletedAt: null },
    });
    const project = await delivery.createProject(
      acme.id,
      alice.id,
      { name: 'Platform engagement', status: 'ACTIVE', billingModel: 'TIME_AND_MATERIAL', startDate: '2026-09-15' },
      [MODULE_KEYS.DELIVERY],
    );
    await delivery.addMilestone(
      acme.id,
      alice.id,
      project.id,
      { name: 'Kickoff', dueDate: '2026-09-22' },
      [MODULE_KEYS.DELIVERY],
      [...DELIVERY_FEATURE_KEYS],
    );
    await delivery.captureHealth(
      acme.id,
      alice.id,
      project.id,
      { schedule: 'GREEN', budget: 'GREEN', team: 'YELLOW', client: 'GREEN', scope: 'GREEN', delivery: 'GREEN' },
      [MODULE_KEYS.DELIVERY],
      [...DELIVERY_FEATURE_KEYS],
    );
    if (maya) {
      await delivery.addMember(acme.id, alice.id, project.id, { talentProfileId: maya.id, role: 'MEMBER' }, [
        MODULE_KEYS.DELIVERY,
        MODULE_KEYS.TALENT,
      ]);
      await staffing.createAllocation(
        acme.id,
        alice.id,
        ['staffing.write', 'staffing.allocations.override'],
        [MODULE_KEYS.TALENT, MODULE_KEYS.STAFFING, MODULE_KEYS.DELIVERY],
        {
          talentProfileId: maya.id,
          projectId: project.id,
          startDate: '2026-09-15',
          percent: 50,
          overrideOverlap: true,
        },
      );
      const sheet = await timesheets.create(
        acme.id,
        alice.id,
        { talentProfileId: maya.id, periodStart: '2026-09-14' },
        [MODULE_KEYS.TALENT, MODULE_KEYS.TIMESHEETS],
      );
      await timesheets.addEntry(
        acme.id,
        alice.id,
        sheet.id,
        { workDate: '2026-09-15', minutes: 480, description: 'Kickoff and staffing plan' },
        [MODULE_KEYS.TIMESHEETS, MODULE_KEYS.DELIVERY],
      );
      await finance.createRate(acme.id, alice.id, {
        scopeType: 'TALENT',
        scopeId: maya.id,
        kind: 'BILLING',
        amountCents: 18500,
        effectiveFrom: '2026-01-01',
      });
      await finance.createRate(acme.id, alice.id, {
        scopeType: 'TALENT',
        scopeId: maya.id,
        kind: 'COST',
        amountCents: 9200,
        effectiveFrom: '2026-01-01',
      });
    }
    await automation.create(acme.id, alice.id, {
      name: 'Notify on project created',
      triggerType: 'ENTITY_CREATED',
      triggerEntity: 'delivery_project',
      actions: [{ type: 'notify', title: 'New delivery project', body: 'A project was created.' }],
    });
  }
  const existingReports = await prisma.analyticsSavedReport.count({
    where: { organizationId: acme.id, deletedAt: null },
  });
  if (existingReports === 0) {
    await analytics.createReport(
      acme.id,
      alice.id,
      [MODULE_KEYS.ANALYTICS, MODULE_KEYS.RECRUITING],
      [...ANALYTICS_FEATURE_KEYS],
      {
        name: 'Recruiting ops',
        source: ANALYTICS_SOURCES.RECRUITING,
        filters: { window: '90d' },
      },
    );
  }
  await events.onModuleDestroy();

  console.info('Seeded alice@acme.test and bob@northstar.test (password: QrewAdmin123!)');
}

void main()
  .finally(() => prisma.$disconnect());
