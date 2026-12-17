/**
 * Set a password for invited users and accept their pending invitations
 * so they can sign in with email/password (skips the accept-invite link).
 *
 * PowerShell:
 *   $env:DATABASE_URL = "postgresql://...pooler.supabase.com:5432/postgres?schema=public"
 *   $env:SET_PASSWORD = "Qrew.Invite1!"
 *   $env:SET_PASSWORD_EMAILS = "one@distillery.com,two@distillery.com"
 *   pnpm --filter @qrew/api set-invited-passwords
 *
 * Or pass emails as args:
 *   pnpm --filter @qrew/api set-invited-passwords -- one@distillery.com two@distillery.com
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { AUTH_PROVIDERS } from '@qrew/types';
import { PrismaClient } from '@qrew/database';
import argon2 from 'argon2';
import { newId } from '../src/common/ids.js';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(apiRoot, '../..');
for (const file of [resolve(repoRoot, '.env'), resolve(apiRoot, '.env')]) {
  if (existsSync(file)) {
    loadDotenv({ path: file, override: false });
    break;
  }
}

const prisma = new PrismaClient();

function parseEmails(): string[] {
  const fromArgs = process.argv.slice(2).map((value) => value.trim().toLowerCase()).filter(Boolean);
  const fromEnv = (process.env.SET_PASSWORD_EMAILS ?? '')
    .split(/[,;\s]+/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(fromArgs.length > 0 ? fromArgs : fromEnv)];
}

function displayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

async function activateUser(email: string, passwordHash: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          passwordHash,
          status: 'ACTIVE',
          emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
        },
      })
    : await prisma.user.create({
        data: {
          id: newId(),
          email,
          name: displayNameFromEmail(email),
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

async function acceptLatestInvitation(email: string, userId: string) {
  const invitation = await prisma.invitation.findFirst({
    where: { email, acceptedAt: null },
    orderBy: { createdAt: 'desc' },
    include: { organization: { select: { name: true, slug: true } } },
  });
  if (!invitation) {
    return { accepted: false as const, expired: false, organization: null as string | null };
  }

  const expired = invitation.expiresAt.getTime() < Date.now();
  const existingMembership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId: invitation.organizationId, userId } },
  });
  if (!existingMembership) {
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId: invitation.organizationId,
        userId,
        createdBy: invitation.createdBy,
        updatedBy: invitation.createdBy,
        roles: { create: { roleId: invitation.roleId } },
      },
    });
  }

  await prisma.invitation.update({
    where: { id: invitation.id },
    data: { acceptedAt: new Date() },
  });

  return {
    accepted: true as const,
    expired,
    organization: `${invitation.organization.name} (${invitation.organization.slug})`,
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. Use Session pooler URI + ?schema=public');
    process.exit(1);
  }

  const password = process.env.SET_PASSWORD?.trim();
  if (!password || password.length < 10) {
    console.error('Set SET_PASSWORD (min 10 characters). Example: $env:SET_PASSWORD = "Qrew.Invite1!"');
    process.exit(1);
  }

  const emails = parseEmails();
  if (emails.length === 0) {
    console.error(
      'Pass emails via SET_PASSWORD_EMAILS="a@x.com,b@x.com" or as arguments after --',
    );
    process.exit(1);
  }

  try {
    const parsed = new URL(url);
    console.info(`Database target: ${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`);
  } catch {
    console.error('DATABASE_URL is not a valid URL.');
    process.exit(1);
  }

  const passwordHash = await argon2.hash(password);

  for (const email of emails) {
    if (!email.includes('@')) {
      console.error(`Skip invalid email: ${email}`);
      continue;
    }
    const user = await activateUser(email, passwordHash);
    const invite = await acceptLatestInvitation(email, user.id);
    const memberships = await prisma.membership.count({
      where: { userId: user.id, status: 'ACTIVE' },
    });
    const parts = [
      `password set`,
      invite.accepted
        ? `invitation accepted${invite.expired ? ' (was expired)' : ''} → ${invite.organization}`
        : 'no pending invitation',
      `${memberships} org membership(s)`,
    ];
    console.info(`${email}: ${parts.join('; ')}`);
    if (!invite.accepted && memberships === 0) {
      console.warn(`  ${email} has no organization membership. Invite them from Settings first, then re-run.`);
    }
  }
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    if (/P1001|P1000|Can't reach database/i.test(message)) {
      console.error('Hint: use Supabase Session pooler (?schema=public), not db.*.supabase.co from Windows.');
    }
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
