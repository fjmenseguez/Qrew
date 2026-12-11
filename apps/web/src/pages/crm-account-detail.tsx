import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AccountRecord, ContactRecord, JobListItem, OpportunityRecord } from '@qrew/types';
import { MODULE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { CrmActivityPanel } from './crm-activity-panel.js';

export function CrmAccountDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useSession();
  const [account, setAccount] = useState<AccountRecord | null>(null);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([]);
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!id) {
      return;
    }
    try {
      const [next, contactPage, nextOpps] = await Promise.all([
        api.getAccount(id),
        api.listContacts({ accountId: id }),
        api.listOpportunities({ accountId: id }),
      ]);
      setAccount(next);
      setContacts(contactPage.data);
      setOpportunities(nextOpps);
      if (session?.modules.includes(MODULE_KEYS.RECRUITING)) {
        setJobs((await api.listJobs({ accountId: id })).data);
      }
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load account.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!account) {
      return;
    }
    try {
      setAccount(await api.updateAccount(account.id, account));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!account && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!account) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/crm/accounts" className="text-[13px] text-fg-secondary">
        ← Accounts
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">{account.name}</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">{account.industry ?? 'No industry'}</p>
        </div>
        <Button
          variant="danger"
          onClick={() =>
            void api.archiveAccount(account.id).then(() => navigate('/crm/accounts'))
          }
        >
          Archive
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={account.name}
          onChange={(event) => setAccount({ ...account, name: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Website"
          value={account.website ?? ''}
          onChange={(event) => setAccount({ ...account, website: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Industry"
          value={account.industry ?? ''}
          onChange={(event) => setAccount({ ...account, industry: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Country"
          value={account.country ?? ''}
          onChange={(event) => setAccount({ ...account, country: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Size"
          value={account.size ?? ''}
          onChange={(event) => setAccount({ ...account, size: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Source"
          value={account.source ?? ''}
          onChange={(event) => setAccount({ ...account, source: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={account.status}
          onChange={(event) => setAccount({ ...account, status: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
        <textarea
          placeholder="Notes"
          value={account.notes ?? ''}
          onChange={(event) => setAccount({ ...account, notes: event.target.value })}
          className="min-h-20 rounded-[10px] border border-border px-3 py-2 text-[14px] md:col-span-2"
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <article className="rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Contacts</div>
          {contacts.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-fg-secondary">No contacts on this account.</p>
          ) : (
            <ul>
              {contacts.map((row) => (
                <li key={row.id} className="border-t border-border px-5 py-3">
                  <Link to={`/crm/contacts/${row.id}`} className="text-[13px] font-medium">
                    {row.firstName} {row.lastName}
                  </Link>
                  <p className="text-[12px] text-fg-muted">{row.email}</p>
                </li>
              ))}
            </ul>
          )}
        </article>
        <article className="rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Opportunities</div>
          {opportunities.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-fg-secondary">No opportunities yet.</p>
          ) : (
            <ul>
              {opportunities.map((row) => (
                <li key={row.id} className="border-t border-border px-5 py-3">
                  <Link to={`/crm/opportunities/${row.id}`} className="text-[13px] font-medium">
                    {row.name}
                  </Link>
                  <p className="text-[12px] text-fg-muted">{row.stageKey}</p>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
      {session?.modules.includes(MODULE_KEYS.RECRUITING) ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Jobs</div>
          {jobs.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-fg-secondary">No jobs linked to this account.</p>
          ) : (
            <ul>
              {jobs.map((row) => (
                <li key={row.id} className="border-t border-border px-5 py-3">
                  <Link to={`/recruiting/jobs/${row.id}`} className="text-[13px] font-medium">
                    {row.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}
      <div className="mt-4">
        <CrmActivityPanel subjectType="ACCOUNT" subjectId={account.id} />
      </div>
    </div>
  );
}
