import { afterAll, describe, expect, it } from 'vitest';
import { applyEnvFiles } from '@qrew/config';
import { ROLE_KEYS } from '@qrew/types';
import type { MailMessage } from '@qrew/mail';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { EmailQueueService } from '../../infrastructure/email-queue.service.js';
import { AuditService } from '../audit/audit.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { TenantContextService } from '../tenancy/tenant-context.service.js';
import { AuthService } from './auth.service.js';

applyEnvFiles();
const prisma = new PrismaClient();

async function databaseAvailable() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

// Captures outbound messages instead of publishing them to Redis.
class RecordingEmailQueue extends EmailQueueService {
  readonly sent: MailMessage[] = [];

  override async enqueue(message: MailMessage): Promise<boolean> {
    this.sent.push(message);
    return true;
  }
}

function extractToken(text: string): string {
  const match = text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) {
    throw new Error('Expected token in email body');
  }
  return decodeURIComponent(match[1]);
}

describe.skipIf(!(await databaseAvailable()))('self-service auth and isolation', () => {
  const createdOrgIds: string[] = [];
  const createdUserIds: string[] = [];

  const mail = new RecordingEmailQueue();
  const audit = new AuditService(prisma as never);
  const entitlements = new EntitlementService(prisma as never, audit);
  const tenants = new TenantContextService(prisma as never, entitlements);
  const auth = new AuthService(prisma as never, tenants, entitlements, audit, mail);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('registers two isolated tenants and blocks cross-tenant organization switching', async () => {
    const suffix = Date.now();
    const orgA = await auth.register({
      name: 'Ada Founder',
      email: `ada-${suffix}@orga.test`,
      password: 'Password123!',
      organizationName: `Org Alpha ${suffix}`,
    });
    createdOrgIds.push(orgA.session.organization.id);
    createdUserIds.push(orgA.session.user.id);

    const orgB = await auth.register({
      name: 'Grace Founder',
      email: `grace-${suffix}@orgb.test`,
      password: 'Password123!',
      organizationName: `Org Beta ${suffix}`,
    });
    createdOrgIds.push(orgB.session.organization.id);
    createdUserIds.push(orgB.session.user.id);

    expect(orgA.session.membership.roles).toContain(ROLE_KEYS.ADMIN);
    expect(orgA.session.user.emailVerified).toBe(false);

    // Mandatory negative isolation test: User A cannot switch into Org B even knowing Org B's ID.
    await expect(
      auth.switchOrganization(orgA.token, orgB.session.organization.id),
    ).rejects.toMatchObject({ status: 404 });

    // Email verification works once and rejects reuse.
    const verifyMail = mail.sent.find((m) => m.to === `ada-${suffix}@orga.test`);
    expect(verifyMail).toBeDefined();
    const verifyToken = extractToken(verifyMail!.text);
    await auth.verifyEmail(verifyToken);

    const refreshed = await auth.sessionFromToken(orgA.token);
    expect(refreshed.user.emailVerified).toBe(true);
    await expect(auth.verifyEmail(verifyToken)).rejects.toMatchObject({ status: 404 });
  });

  it('resets password, revokes existing sessions, and prevents account enumeration', async () => {
    const suffix = Date.now() + 1;
    const email = `reset-${suffix}@test.local`;
    const registered = await auth.register({
      name: 'Reset User',
      email,
      password: 'InitialPassword1!',
      organizationName: `Reset Co ${suffix}`,
    });
    createdOrgIds.push(registered.session.organization.id);
    createdUserIds.push(registered.session.user.id);

    // Unknown email still succeeds silently.
    await expect(auth.forgotPassword(`nobody-${suffix}@test.local`)).resolves.toEqual({ ok: true });

    await auth.forgotPassword(email);
    const resetMail = [...mail.sent].reverse().find((m) => m.to === email && m.subject.includes('Reset'));
    expect(resetMail).toBeDefined();
    const resetToken = extractToken(resetMail!.text);

    await auth.resetPassword(resetToken, 'NewSecurePassword2!');

    // Prior session must be revoked.
    await expect(auth.sessionFromToken(registered.token)).rejects.toMatchObject({ status: 401 });
    // Token cannot be reused.
    await expect(auth.resetPassword(resetToken, 'AnotherPassword3!')).rejects.toMatchObject({
      status: 404,
    });
    // New password logs in cleanly.
    const relogged = await auth.login(email, 'NewSecurePassword2!');
    expect(relogged.session.user.email).toBe(email);
  });

  it('previews and accepts invitations end-to-end', async () => {
    const suffix = Date.now() + 2;
    const owner = await auth.register({
      name: 'Owner User',
      email: `owner-${suffix}@invite.test`,
      password: 'OwnerPassword1!',
      organizationName: `Invite Co ${suffix}`,
    });
    createdOrgIds.push(owner.session.organization.id);
    createdUserIds.push(owner.session.user.id);

    const invitedEmail = `teammate-${suffix}@invite.test`;
    const invite = await auth.invite(
      owner.session.organization.id,
      owner.session.user.id,
      invitedEmail,
      ROLE_KEYS.RECRUITER,
    );
    expect(invite.token).toBeTruthy();

    const preview = await auth.previewInvitation(invite.token!);
    expect(preview.email).toBe(invitedEmail);
    expect(preview.organizationName).toBe(`Invite Co ${suffix}`);
    expect(preview.roleName).toBe('Recruiter');

    const accepted = await auth.acceptInvitation(invite.token!, 'Invited Member', 'MemberPass123!');
    createdUserIds.push(accepted.session.user.id);
    expect(accepted.session.organization.id).toBe(owner.session.organization.id);
    expect(accepted.session.membership.roles).toContain(ROLE_KEYS.RECRUITER);
  });
});
