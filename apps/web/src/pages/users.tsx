import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import type { MemberRecord, Pagination } from '@qrew/types';
import { PERMISSIONS, ROLE_KEYS, ROLE_TEMPLATES } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

const ROLE_OPTIONS = ROLE_TEMPLATES.map((role) => ({ key: role.key, label: role.name }));

function formatRoles(keys: string[]) {
  return keys
    .map((key) => ROLE_OPTIONS.find((opt) => opt.key === key)?.label ?? key)
    .join(', ');
}

export function UsersPage() {
  const { session } = useSession();
  const canUpdate = session?.permissions.includes(PERMISSIONS.MEMBERSHIP_UPDATE) ?? false;
  const [members, setMembers] = useState<MemberRecord[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [inviteRoles, setInviteRoles] = useState<string[]>([ROLE_KEYS.EMPLOYEE]);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteSentEmail, setInviteSentEmail] = useState<string | null>(null);

  async function load(nextPage = page, nextQ = q, nextStatus = status) {
    setLoading(true);
    try {
      const result = await api.members({
        q: nextQ || undefined,
        status: nextStatus || undefined,
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      setMembers(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load users.');
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onInvite(event: FormEvent) {
    event.preventDefault();
    if (inviteRoles.length === 0) {
      setError('Select at least one role for the invitation.');
      return;
    }
    try {
      const invitation = await api.invite(email, inviteRoles[0] ?? ROLE_KEYS.EMPLOYEE);
      setInviteToken(invitation.token ?? null);
      setInviteSentEmail(invitation.email);
      setEmail('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to invite.');
    }
  }

  async function onChangeRoles(member: MemberRecord, nextKeys: string[]) {
    if (nextKeys.length === 0) {
      setError('Each user must keep at least one role.');
      return;
    }
    setBusyId(member.id);
    setError(null);
    try {
      await api.updateMember(member.id, { roleKeys: nextKeys });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to update roles.');
    } finally {
      setBusyId(null);
    }
  }

  function toggleMemberRole(member: MemberRecord, roleKey: string) {
    const current = new Set(member.roles);
    if (current.has(roleKey)) {
      if (current.size === 1) {
        return;
      }
      current.delete(roleKey);
    } else {
      current.add(roleKey);
    }
    void onChangeRoles(member, [...current]);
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
            Memberships for {session?.organization.name}. Users can hold several roles. Sales own
            accounts; Account Manager and Sales can create accounts and opportunities. The account
            manager on a company can be any member.
          </p>
        </div>
      </div>

      {session?.permissions.includes(PERMISSIONS.MEMBERSHIP_INVITE) ? (
        <form onSubmit={onInvite} className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Invite by email…"
              className="h-9 w-full max-w-sm rounded-[10px] border border-border bg-surface px-3 text-[13px]"
            />
            <Button type="submit" disabled={inviteRoles.length === 0}>
              + Add user
            </Button>
          </div>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-1 w-full text-[12px] text-fg-secondary">Initial role</legend>
            {ROLE_OPTIONS.map((opt) => (
              <label key={opt.key} className="flex items-center gap-2 text-[13px] text-fg-secondary">
                <input
                  type="radio"
                  name="invite-role"
                  checked={inviteRoles[0] === opt.key}
                  onChange={() => setInviteRoles([opt.key])}
                />
                {opt.label}
              </label>
            ))}
          </fieldset>
        </form>
      ) : null}

      {inviteSentEmail ? (
        <div className="mt-3 rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg-secondary">
          Invitation sent to <span className="font-medium text-fg">{inviteSentEmail}</span>. You can add
          more roles after they join.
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

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              setPage(1);
              void load(1, q, status);
            }
          }}
          placeholder="Search name, email…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="DISABLED">Disabled</option>
        </select>
        <Button
          variant="secondary"
          onClick={() => {
            setPage(1);
            void load(1, q, status);
          }}
        >
          Apply
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <article className="mt-4 overflow-x-auto rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Users
        </div>
        {loading || !members ? (
          <TableSkeleton />
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-fg-secondary">
                <th className="px-5 py-2 font-medium">User</th>
                <th className="px-5 py-2 font-medium">Personal email</th>
                <th className="px-5 py-2 font-medium">Roles</th>
                <th className="px-5 py-2 font-medium">Status</th>
                <th className="px-5 py-2 font-medium">Joined</th>
                {canUpdate ? <th className="px-5 py-2 text-right font-medium">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const isSelf = member.userId === session?.user.id;
                return (
                  <tr key={member.id} className="border-t border-border">
                    <td className="px-5 py-3">
                      <div className="font-medium text-fg">
                        {member.name}
                        {isSelf ? <span className="ml-2 text-[11px] text-fg-muted">(you)</span> : null}
                      </div>
                      <div className="text-fg-muted">{member.email}</div>
                    </td>
                    <td className="px-5 py-3 text-fg-secondary">{member.personalEmail ?? '—'}</td>
                    <td className="px-5 py-3">
                      {canUpdate && !isSelf ? (
                        <div className="flex flex-wrap gap-1.5">
                          {ROLE_OPTIONS.map((opt) => {
                            const active = member.roles.includes(opt.key);
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                disabled={busyId === member.id}
                                onClick={() => toggleMemberRole(member, opt.key)}
                                className={`rounded-full border px-2.5 py-0.5 text-[12px] transition-colors ${
                                  active
                                    ? 'border-brand bg-brand-soft text-fg'
                                    : 'border-border bg-surface text-fg-muted hover:bg-muted'
                                } disabled:opacity-50`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-fg-secondary">{formatRoles(member.roles)}</span>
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
        {members && members.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="users"
            onPage={(next) => {
              setPage(next);
              void load(next, q, status);
            }}
          />
        ) : null}
      </article>
    </section>
  );
}