import { Inject, Injectable } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import {
  AUTH_PROVIDERS,
  MODULE_KEYS,
  ROLE_KEYS,
  SESSION_COOKIE,
  type AuthSession,
  type InvitationPreview,
  type MyProfileRecord,
} from '@qrew/types';
import {
  conflict,
  notFound,
  rateLimited,
  unauthenticated,
  validationError,
} from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { hashToken, randomToken } from '../../common/tokens.js';
import { EmailQueueService } from '../../infrastructure/email-queue.service.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { TenantContextService } from '../tenancy/tenant-context.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { holidaySourceCountries, normalizeCountryCode, normalizeCountryList } from '../timesheets/holiday-country.js';
import { isValidSlug, slugifyOrganizationName, withSlugSuffix } from './slug.js';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;
const ACTION_RATE_WINDOW_MS = 15 * 60 * 1000;
const ACTION_RATE_MAX = 5;
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

const DEFAULT_SELF_SERVICE_MODULES: string[] = [
  MODULE_KEYS.CRM,
  MODULE_KEYS.RECRUITING,
  MODULE_KEYS.TALENT,
  MODULE_KEYS.STAFFING,
  MODULE_KEYS.DELIVERY,
  MODULE_KEYS.TIMESHEETS,
  MODULE_KEYS.FINANCE,
  MODULE_KEYS.AUTOMATION,
  MODULE_KEYS.ANALYTICS,
];

type RateWindow = { count: number; resetAt: number };

@Injectable()
export class AuthService {
  private readonly loginAttempts = new Map<string, RateWindow>();
  private readonly actionAttempts = new Map<string, RateWindow>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TenantContextService) private readonly tenants: TenantContextService,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(EmailQueueService) private readonly email: EmailQueueService,
  ) {}

  cookieOptions() {
    const env = loadEnv();
    return {
      httpOnly: true,
      secure: env.COOKIE_SECURE || env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: env.SESSION_DAYS * 24 * 60 * 60 * 1000,
    };
  }

  cookieName() {
    return SESSION_COOKIE;
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    slug?: string;
  }) {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const organizationName = input.organizationName.trim();

    if (!email || !email.includes('@')) {
      throw validationError('A valid email is required.');
    }
    if (!name) {
      throw validationError('Name is required.');
    }
    if (!organizationName) {
      throw validationError('Organization name is required.');
    }
    this.assertPassword(input.password);
    this.consumeRate(`register:${email}`);

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw conflict('An account with that email already exists.');
    }

    const slug = await this.resolveSlug(organizationName, input.slug);
    const passwordHash = await hashPassword(input.password);

    const user = await this.prisma.user.create({
      data: {
        id: newId(),
        email,
        name,
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: null,
      },
    });

    const organizationId = await provisionOrganization(this.prisma, {
      name: organizationName,
      slug,
      createdBy: user.id,
      enabledModules: DEFAULT_SELF_SERVICE_MODULES,
    });

    const adminRole = await this.prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId, key: ROLE_KEYS.ADMIN } },
    });

    await this.prisma.membership.create({
      data: {
        id: newId(),
        organizationId,
        userId: user.id,
        createdBy: user.id,
        updatedBy: user.id,
        roles: { create: { roleId: adminRole.id } },
      },
    });

    await this.ensureIdentity(user.id, AUTH_PROVIDERS.PASSWORD, user.id);

    await this.audit.record({
      organizationId,
      actorUserId: user.id,
      action: 'auth.registered',
      resourceType: 'organization',
      resourceId: organizationId,
      metadata: { slug },
    });

    const verifyToken = await this.issueActionToken(user.id, 'EMAIL_VERIFY', EMAIL_VERIFY_TTL_MS);
    const env = loadEnv();
    await this.email.sendVerificationEmail({
      to: user.email,
      name: user.name,
      verifyUrl: `${env.WEB_ORIGIN}/verify-email?token=${encodeURIComponent(verifyToken)}`,
    });

    const token = await this.createSession(user.id, organizationId);
    return {
      token,
      session: await this.sessionPayload(user.id, organizationId),
    };
  }

  async login(email: string, password: string) {
    const normalized = email.trim().toLowerCase();
    this.assertLoginRate(normalized);

    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    const invalid = unauthenticated('Invalid email or password.');
    if (!user?.passwordHash || user.status !== 'ACTIVE') {
      this.noteLoginFailure(normalized);
      throw invalid;
    }

    const matches = await verifyPassword(user.passwordHash, password);
    if (!matches) {
      this.noteLoginFailure(normalized);
      throw invalid;
    }

    await this.ensureIdentity(user.id, AUTH_PROVIDERS.PASSWORD, user.id);

    const membership = await this.prisma.membership.findFirst({
      where: { userId: user.id, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });
    if (!membership) {
      throw unauthenticated('No organization membership found.');
    }

    this.loginAttempts.delete(normalized);
    const token = await this.createSession(user.id, membership.organizationId);
    return { token, session: await this.sessionPayload(user.id, membership.organizationId) };
  }

  async startSessionForUser(userId: string, options?: { autoProvisionWorkspace?: boolean }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw unauthenticated('This account is disabled.');
    }
    let membership = await this.prisma.membership.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });

    if (!membership && options?.autoProvisionWorkspace) {
      membership = await this.provisionOrAcceptInviteForSso(user);
    }

    if (!membership) {
      throw unauthenticated('No organization membership found. Ask an admin to invite you.');
    }
    const token = await this.createSession(userId, membership.organizationId);
    return { token, session: await this.sessionPayload(userId, membership.organizationId) };
  }

  async ensureIdentity(userId: string, provider: string, subject: string) {
    await this.prisma.userIdentity.upsert({
      where: { userId_provider: { userId, provider } },
      update: { subject },
      create: { id: newId(), userId, provider, subject },
    });
  }

  async logout(token: string | undefined) {
    if (!token) {
      return;
    }
    await this.prisma.session.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async sessionFromToken(token: string | undefined): Promise<AuthSession> {
    if (!token) {
      throw unauthenticated();
    }
    const env = loadEnv();
    const record = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.revokedAt || record.expiresAt.getTime() < Date.now()) {
      throw unauthenticated();
    }

    const maxAge = env.SESSION_DAYS * 24 * 60 * 60 * 1000;
    if (record.createdAt.getTime() + maxAge < Date.now()) {
      throw unauthenticated();
    }

    return this.sessionPayload(record.userId, record.organizationId);
  }

  async switchOrganization(token: string | undefined, organizationId: string) {
    if (!token) {
      throw unauthenticated();
    }
    const current = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!current || current.revokedAt) {
      throw unauthenticated();
    }
    await this.tenants.resolve(current.userId, organizationId);
    await this.prisma.session.update({
      where: { id: current.id },
      data: { organizationId },
    });
    return this.sessionPayload(current.userId, organizationId);
  }

  async verifyEmail(token: string) {
    const record = await this.prisma.userActionToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (
      !record ||
      record.type !== 'EMAIL_VERIFY' ||
      record.consumedAt ||
      record.expiresAt.getTime() < Date.now()
    ) {
      throw notFound('Verification link is invalid or expired.');
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.userActionToken.update({
        where: { id: record.id },
        data: { consumedAt: now },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      }),
    ]);
    return { ok: true };
  }

  async resendVerification(userId: string) {
    this.consumeRate(`verify-resend:${userId}`);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') {
      throw unauthenticated();
    }
    if (user.emailVerifiedAt) {
      return { ok: true };
    }

    const verifyToken = await this.issueActionToken(user.id, 'EMAIL_VERIFY', EMAIL_VERIFY_TTL_MS);
    const env = loadEnv();
    await this.email.sendVerificationEmail({
      to: user.email,
      name: user.name,
      verifyUrl: `${env.WEB_ORIGIN}/verify-email?token=${encodeURIComponent(verifyToken)}`,
    });
    return { ok: true };
  }

  async forgotPassword(email: string) {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) {
      throw validationError('A valid email is required.');
    }
    this.consumeRate(`forgot:${normalized}`);

    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (!user || user.status !== 'ACTIVE') {
      // Never disclose whether an account exists.
      return { ok: true };
    }

    const resetToken = await this.issueActionToken(user.id, 'PASSWORD_RESET', PASSWORD_RESET_TTL_MS);
    const env = loadEnv();
    await this.email.sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl: `${env.WEB_ORIGIN}/reset-password?token=${encodeURIComponent(resetToken)}`,
    });
    return { ok: true };
  }

  async resetPassword(token: string, password: string) {
    this.assertPassword(password);
    const record = await this.prisma.userActionToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (
      !record ||
      record.type !== 'PASSWORD_RESET' ||
      record.consumedAt ||
      record.expiresAt.getTime() < Date.now()
    ) {
      throw notFound('Password reset link is invalid or expired.');
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.userActionToken.update({
        where: { id: record.id },
        data: { consumedAt: now },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          emailVerifiedAt: now,
        },
      }),
      this.prisma.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    await this.ensureIdentity(record.userId, AUTH_PROVIDERS.PASSWORD, record.userId);
    return { ok: true };
  }

  async invite(organizationId: string, actorUserId: string, email: string, roleKey: string) {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes('@')) {
      throw validationError('A valid email is required.');
    }

    const role = await this.prisma.role.findUnique({
      where: { organizationId_key: { organizationId, key: roleKey } },
    });
    if (!role) {
      throw validationError('Unknown role.');
    }

    const existing = await this.prisma.membership.findFirst({
      where: { organizationId, user: { email: normalized } },
    });
    if (existing) {
      throw conflict('That user is already a member of this organization.');
    }

    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    const token = randomToken();
    const invitation = await this.prisma.invitation.create({
      data: {
        id: newId(),
        organizationId,
        email: normalized,
        roleId: role.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdBy: actorUserId,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'membership.invited',
      resourceType: 'invitation',
      resourceId: invitation.id,
      metadata: { email: normalized, roleKey },
    });

    const env = loadEnv();
    await this.email.sendInvitationEmail({
      to: normalized,
      organizationName: organization.name,
      roleName: role.name,
      acceptUrl: `${env.WEB_ORIGIN}/accept-invite?token=${encodeURIComponent(token)}`,
    });

    return {
      id: invitation.id,
      email: normalized,
      token: env.NODE_ENV === 'production' ? undefined : token,
      expiresAt: invitation.expiresAt,
    };
  }

  async previewInvitation(token: string): Promise<InvitationPreview> {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { organization: true },
    });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt.getTime() < Date.now()) {
      throw notFound('Invitation is invalid or expired.');
    }
    const role = await this.prisma.role.findUnique({ where: { id: invitation.roleId } });
    return {
      email: invitation.email,
      organizationName: invitation.organization.name,
      roleName: role?.name ?? 'Member',
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async acceptInvitation(token: string, name: string, password: string) {
    this.assertPassword(password);
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt.getTime() < Date.now()) {
      throw notFound('Invitation is invalid or expired.');
    }

    const passwordHash = await hashPassword(password);
    let user = await this.prisma.user.findUnique({ where: { email: invitation.email } });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          id: newId(),
          email: invitation.email,
          name: name.trim() || invitation.email,
          passwordHash,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });
    } else {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          name: name.trim() || user.name,
          status: 'ACTIVE',
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        },
      });
    }
    await this.ensureIdentity(user.id, AUTH_PROVIDERS.PASSWORD, user.id);

    const existingMembership = await this.prisma.membership.findUnique({
      where: {
        organizationId_userId: { organizationId: invitation.organizationId, userId: user.id },
      },
    });
    if (!existingMembership) {
      await this.prisma.membership.create({
        data: {
          id: newId(),
          organizationId: invitation.organizationId,
          userId: user.id,
          createdBy: invitation.createdBy,
          updatedBy: invitation.createdBy,
          roles: { create: { roleId: invitation.roleId } },
        },
      });
    }

    await this.prisma.invitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
    });

    await this.audit.record({
      organizationId: invitation.organizationId,
      actorUserId: user.id,
      action: 'membership.accepted',
      resourceType: 'invitation',
      resourceId: invitation.id,
    });

    const sessionToken = await this.createSession(user.id, invitation.organizationId);
    return {
      token: sessionToken,
      session: await this.sessionPayload(user.id, invitation.organizationId),
    };
  }

  async createSeedUser(input: {
    email: string;
    name: string;
    password: string;
    organizationName: string;
    slug: string;
    modules: string[];
  }) {
    const email = input.email.toLowerCase();
    const passwordHash = await hashPassword(input.password);
    const user = await this.prisma.user.create({
      data: {
        id: newId(),
        email,
        name: input.name,
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const organizationId = await provisionOrganization(this.prisma, {
      name: input.organizationName,
      slug: input.slug,
      createdBy: user.id,
      enabledModules: input.modules,
    });
    const adminRole = await this.prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId, key: ROLE_KEYS.ADMIN } },
    });
    await this.prisma.membership.create({
      data: {
        id: newId(),
        organizationId,
        userId: user.id,
        createdBy: user.id,
        updatedBy: user.id,
        roles: { create: { roleId: adminRole.id } },
      },
    });
    await this.ensureIdentity(user.id, AUTH_PROVIDERS.PASSWORD, user.id);
    return { user, organizationId };
  }

  private async provisionOrAcceptInviteForSso(user: { id: string; email: string; name: string }) {
    const pendingInvite = await this.prisma.invitation.findFirst({
      where: {
        email: user.email,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (pendingInvite) {
      const membership = await this.prisma.membership.create({
        data: {
          id: newId(),
          organizationId: pendingInvite.organizationId,
          userId: user.id,
          createdBy: pendingInvite.createdBy,
          updatedBy: pendingInvite.createdBy,
          roles: { create: { roleId: pendingInvite.roleId } },
        },
      });
      await this.prisma.invitation.update({
        where: { id: pendingInvite.id },
        data: { acceptedAt: new Date() },
      });
      await this.audit.record({
        organizationId: pendingInvite.organizationId,
        actorUserId: user.id,
        action: 'membership.accepted',
        resourceType: 'invitation',
        resourceId: pendingInvite.id,
      });
      return membership;
    }

    const workspaceName = `${user.name || user.email.split('@')[0]}'s Workspace`;
    const slug = await this.resolveSlug(workspaceName);
    const organizationId = await provisionOrganization(this.prisma, {
      name: workspaceName,
      slug,
      createdBy: user.id,
      enabledModules: DEFAULT_SELF_SERVICE_MODULES,
    });
    const adminRole = await this.prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId, key: ROLE_KEYS.ADMIN } },
    });
    const membership = await this.prisma.membership.create({
      data: {
        id: newId(),
        organizationId,
        userId: user.id,
        createdBy: user.id,
        updatedBy: user.id,
        roles: { create: { roleId: adminRole.id } },
      },
    });
    await this.audit.record({
      organizationId,
      actorUserId: user.id,
      action: 'auth.registered',
      resourceType: 'organization',
      resourceId: organizationId,
      metadata: { slug, via: 'sso' },
    });
    return membership;
  }

  private async resolveSlug(organizationName: string, requestedSlug?: string): Promise<string> {
    if (requestedSlug?.trim()) {
      const normalized = requestedSlug.trim().toLowerCase();
      if (!isValidSlug(normalized)) {
        throw validationError('Workspace slug must use lowercase letters, numbers, and hyphens.');
      }
      const taken = await this.prisma.organization.findUnique({ where: { slug: normalized } });
      if (taken) {
        throw conflict('That workspace URL is already taken.');
      }
      return normalized;
    }

    const base = slugifyOrganizationName(organizationName);
    const existing = await this.prisma.organization.findUnique({ where: { slug: base } });
    if (!existing) {
      return base;
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = withSlugSuffix(base);
      const collision = await this.prisma.organization.findUnique({ where: { slug: candidate } });
      if (!collision) {
        return candidate;
      }
    }
    throw conflict('Unable to allocate a unique workspace URL. Please choose a custom slug.');
  }

  private async issueActionToken(
    userId: string,
    type: 'EMAIL_VERIFY' | 'PASSWORD_RESET',
    ttlMs: number,
  ) {
    const token = randomToken();
    const now = new Date();
    await this.prisma.userActionToken.updateMany({
      where: { userId, type, consumedAt: null },
      data: { consumedAt: now },
    });
    await this.prisma.userActionToken.create({
      data: {
        id: newId(),
        userId,
        type,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + ttlMs),
      },
    });
    return token;
  }

  private async createSession(userId: string, organizationId: string) {
    const env = loadEnv();
    const token = randomToken();
    await this.prisma.session.create({
      data: {
        id: newId(),
        userId,
        organizationId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + env.SESSION_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    return token;
  }

  async myProfile(userId: string, organizationId: string): Promise<MyProfileRecord> {
    const session = await this.sessionPayload(userId, organizationId);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });
    const [talent, calendars] = await Promise.all([
      this.prisma.talentProfile.findFirst({
        where: {
          organizationId,
          deletedAt: null,
          OR: [{ userId }, { email: user.email }],
        },
        select: {
          personalEmail: true,
          jobTitle: true,
          department: true,
          seniority: true,
          location: true,
          country: true,
          region: true,
          timezone: true,
          employmentType: true,
          status: true,
          hireDate: true,
          managerUserId: true,
          holidayCalendar: { select: { name: true, countries: true, memberCountries: true } },
        },
      }),
      this.prisma.organizationHolidayCalendar.findMany({
        where: { organizationId },
        select: { name: true, countries: true, memberCountries: true },
      }),
    ]);
    let managerName: string | null = null;
    if (talent?.managerUserId) {
      const manager = await this.prisma.user.findUnique({
        where: { id: talent.managerUserId },
        select: { name: true },
      });
      managerName = manager?.name ?? null;
    }
    const holidayCountries = holidaySourceCountries({
      employeeCountry: talent?.country,
      location: talent?.location,
      assigned: talent?.holidayCalendar ?? null,
      calendars,
    });
    const employeeCountry =
      normalizeCountryCode(talent?.country) ?? normalizeCountryCode(talent?.location);
    const matchedGroup = calendars.find((calendar) => {
      if (talent?.holidayCalendar?.name === calendar.name) {
        return true;
      }
      if (!employeeCountry) {
        return false;
      }
      return (
        normalizeCountryList(calendar.memberCountries).includes(employeeCountry) ||
        normalizeCountryCode(calendar.name) === employeeCountry
      );
    });
    return {
      name: session.user.name,
      email: session.user.email,
      personalEmail: talent?.personalEmail ?? null,
      avatarUrl: session.user.avatarUrl,
      roles: session.membership.roles,
      jobTitle: talent?.jobTitle ?? null,
      department: talent?.department ?? null,
      seniority: talent?.seniority ?? null,
      location: talent?.location ?? null,
      country: talent?.country ?? null,
      region: talent?.region ?? null,
      timezone: talent?.timezone ?? null,
      employmentType: talent?.employmentType ?? null,
      status: talent?.status ?? null,
      hireDate: talent?.hireDate ? talent.hireDate.toISOString().slice(0, 10) : null,
      managerName,
      holidayGroupName: talent?.holidayCalendar?.name ?? matchedGroup?.name ?? null,
      holidayCountries,
    };
  }

  private async sessionPayload(userId: string, organizationId: string): Promise<AuthSession> {
    const context = await this.tenants.resolve(userId, organizationId);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        status: user.status,
        emailVerified: Boolean(user.emailVerifiedAt),
        avatarUrl: user.avatarUrl,
      },
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        logoUrl: loadEnv().TENANT_LOGO_URL.trim() || null,
      },
      membership: {
        id: context.membershipId,
        roles: context.roles,
      },
      permissions: context.permissions,
      modules: context.modules,
      features: context.features,
    };
  }

  private assertPassword(password: string) {
    if (password.length < 10) {
      throw validationError('Password must be at least 10 characters.');
    }
  }

  private assertLoginRate(email: string) {
    const now = Date.now();
    const current = this.loginAttempts.get(email);
    if (current && current.resetAt > now && current.count >= LOGIN_MAX_ATTEMPTS) {
      throw rateLimited();
    }
  }

  private noteLoginFailure(email: string) {
    const now = Date.now();
    const current = this.loginAttempts.get(email);
    if (!current || current.resetAt <= now) {
      this.loginAttempts.set(email, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      return;
    }
    current.count += 1;
  }

  private consumeRate(key: string) {
    const now = Date.now();
    const current = this.actionAttempts.get(key);
    if (current && current.resetAt > now && current.count >= ACTION_RATE_MAX) {
      throw rateLimited();
    }
    if (!current || current.resetAt <= now) {
      this.actionAttempts.set(key, { count: 1, resetAt: now + ACTION_RATE_WINDOW_MS });
      return;
    }
    current.count += 1;
  }
}

async function hashPassword(password: string) {
  const argon2 = await import('argon2');
  return argon2.hash(password);
}

async function verifyPassword(hash: string, password: string) {
  const argon2 = await import('argon2');
  return argon2.verify(hash, password);
}
