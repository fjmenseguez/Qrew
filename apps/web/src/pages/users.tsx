import { FormEvent, useEffect, useState } from 'react';
import type { MemberRecord } from '@qrew/types';
import { PERMISSIONS, ROLE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function UsersPage() {
  const { session } = useSession();
  const [members, setMembers] = useState<MemberRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState<string>(ROLE_KEYS.RECRUITER);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteSentEmail, setInviteSentEmail] = useState<string | null>(null);

  async function load() {
    try {
      setMembers(await api.members());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load users.');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onInvite(event: FormEvent) {
    event.preventDefault();
    try {
      const invitation = await api.invite(email, roleKey);
      setInviteToken(invitation.token ?? null);
      setInviteSentEmail(invitation.email);
      setEmail('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to invite.');
    }
  }

  return (
    <section>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Users</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Memberships for {session?.organization.name}. Accounts are global; access is tenant-scoped.
          </p>
        </div>
      </div>

      {session?.permissions.includes(PERMISSIONS.MEMBERSHIP_INVITE) ? (
        <form onSubmit={onInvite} className="mt-4 flex flex-wrap gap-2">
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Invite by email…"
            className="h-9 w-full max-w-sm rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          />
          <select
            value={roleKey}
            onChange={(event) => setRoleKey(event.target.value)}
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          >
            <option value={ROLE_KEYS.ADMIN}>Admin</option>
            <option value={ROLE_KEYS.RECRUITER}>Recruiter</option>
            <option value={ROLE_KEYS.SALES}>Sales</option>
            <option value={ROLE_KEYS.MANAGER}>Manager</option>
          </select>
          <Button type="submit">+ Add user</Button>
        </form>
      ) : null}

      {inviteSentEmail ? (
        <div className="mt-3 rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg-secondary">
          Invitation sent to <span className="font-medium text-fg">{inviteSentEmail}</span>.
          {inviteToken ? (
            <span className="ml-2">
              Dev link:{' '}
              <a
                href={`/accept-invite?token=${encodeURIComponent(inviteToken)}`}
                className="font-medium text-brand hover:underline"
              >
                /accept-invite?token={inviteToken.slice(0, 8)}…
              </a>
            </span>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p className="mt-3 text-[13px] text-danger">{error}</p>
      ) : null}

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          All users {members ? `(${members.length})` : ''}
        </div>
        {!members ? (
          <div className="h-24 animate-pulse" />
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-fg-secondary">
                <th className="px-5 py-2 font-medium">User</th>
                <th className="px-5 py-2 font-medium">Role</th>
                <th className="px-5 py-2 font-medium">Status</th>
                <th className="px-5 py-2 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <div className="font-medium text-fg">{member.name}</div>
                    <div className="text-fg-muted">{member.email}</div>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{member.roles.join(', ')}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-full bg-nav px-2 py-0.5 text-[11px] text-on-brand">
                      {member.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-fg-muted">
                    {new Date(member.joinedAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
