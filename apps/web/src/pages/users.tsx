import { FormEvent, useEffect, useState } from 'react';
import type { MemberRecord } from '@qrew/types';
import { PERMISSIONS, ROLE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const ROLE_OPTIONS = [
  { key: ROLE_KEYS.ADMIN, label: 'Admin' },
  { key: ROLE_KEYS.MANAGER, label: 'Manager' },
  { key: ROLE_KEYS.RECRUITER, label: 'Recruiter' },
  { key: ROLE_KEYS.SALES, label: 'Sales' },
  { key: ROLE_KEYS.EMPLOYEE, label: 'Employee' },
];

export function UsersPage() {
  const { session } = useSession();
  const canUpdate = session?.permissions.includes(PERMISSIONS.MEMBERSHIP_UPDATE) ?? false;
  const [members, setMembers] = useState<MemberRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState<string>(ROLE_KEYS.EMPLOYEE);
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

  async function onChangeRole(member: MemberRecord, nextRole: string) {
    setBusyId(member.id);
    setError(null);
    try {
      await api.updateMember(member.id, { roleKey: nextRole });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to update role.');
    } finally {
      setBusyId(null);
    }
  }

  async function onToggleStatus(member: MemberRecord) {
    const nextStatus = member.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setBusyId(member.id);
    setError(null);
    try {
      await api.updateMember(member.id, { status: nextStatus });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  }

  async function onRemove(member: MemberRecord) {
    if (!window.confirm(`Remove ${member.name} (${member.email}) from this organization?`)) {
      return;
    }
    setBusyId(member.id);
    setError(null);
    try {
      await api.removeMember(member.id);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to remove user.');
    } finally {
      setBusyId(null);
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
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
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
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <article className="mt-4 overflow-x-auto rounded-[16px] border border-border bg-surface">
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
                {canUpdate ? <th className="px-5 py-2 text-right font-medium">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const isSelf = member.userId === session?.user.id;
                const currentRole = member.roles[0] ?? ROLE_KEYS.EMPLOYEE;
                return (
                  <tr key={member.id} className="border-t border-border">
                    <td className="px-5 py-3">
                      <div className="font-medium text-fg">
                        {member.name}
                        {isSelf ? <span className="ml-2 text-[11px] text-fg-muted">(you)</span> : null}
                      </div>
                      <div className="text-fg-muted">{member.email}</div>
                    </td>
                    <td className="px-5 py-3">
                      {canUpdate && !isSelf ? (
                        <select
                          disabled={busyId === member.id}
                          value={currentRole}
                          onChange={(event) => void onChangeRole(member, event.target.value)}
                          className="h-8 rounded-[8px] border border-border bg-surface px-2 text-[13px] text-fg"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-fg-secondary">{member.roles.join(', ')}</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
                          member.status === 'ACTIVE'
                            ? 'bg-nav text-on-brand'
                            : 'border border-border bg-muted text-fg-muted'
                        }`}
                      >
                        {member.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-fg-muted">
                      {new Date(member.joinedAt).toLocaleDateString()}
                    </td>
                    {canUpdate ? (
                      <td className="px-5 py-3 text-right">
                        {isSelf ? (
                          <span className="text-[12px] text-fg-muted">—</span>
                        ) : (
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              disabled={busyId === member.id}
                              onClick={() => void onToggleStatus(member)}
                              className="text-fg-secondary hover:text-fg disabled:opacity-50"
                            >
                              {member.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === member.id}
                              onClick={() => void onRemove(member)}
                              className="text-danger hover:underline disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
