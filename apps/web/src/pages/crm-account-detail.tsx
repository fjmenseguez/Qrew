import { FormEvent, useEffect, useState } from 'react';
import { CardSkeleton } from '../components/page-skeleton.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  AccountContractAdmin,
  AccountRecord,
  AccountSummaryResponse,
  ContactRecord,
  JobListItem,
  MemberRecord,
  OpportunityRecord,
  PipelineStageRecord,
} from '@qrew/types';
import { MODULE_KEYS, memberCanOwnAccount } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { CrmActivityPanel } from './crm-activity-panel.js';

type TabKey = 'details' | 'contract' | 'related' | 'jobs' | 'applicants' | 'placements';

function formatMoney(value: number | null | undefined, currency = 'USD'): string {
  if (value == null || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency || 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function CrmAccountDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useSession();
  const hasRecruiting = session?.modules.includes(MODULE_KEYS.RECRUITING) ?? false;

  const [tab, setTab] = useState<TabKey>('details');
  const [account, setAccount] = useState<AccountRecord | null>(null);
  const [summary, setSummary] = useState<AccountSummaryResponse | null>(null);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([]);
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [stages, setStages] = useState<PipelineStageRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newJobTitle, setNewJobTitle] = useState('');
  const [creatingJob, setCreatingJob] = useState(false);
  const [creatingOpp, setCreatingOpp] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const [contactForm, setContactForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    title: '',
    phone: '',
  });

  async function load() {
    if (!id) {
      return;
    }
    try {
      const [next, nextSummary, contactPage, nextOpps, memberList] = await Promise.all([
        api.getAccount(id),
        api.getAccountSummary(id),
        api.listContacts({ accountId: id, pageSize: '100' }),
        api.listOpportunities({ accountId: id, pageSize: '100' }),
        api.members({ pageSize: '100' }).catch(() => ({ data: [] as MemberRecord[] })),
      ]);
      setAccount(next);
      setSummary(nextSummary);
      setContacts(contactPage.data);
      setOpportunities(nextOpps.data);
      setMembers(memberList.data);
      if (hasRecruiting) {
        const [jobPage, pipelineStages] = await Promise.all([
          api.listJobs({ accountId: id, pageSize: '100' }).catch(() => ({ data: [] as JobListItem[] })),
          api.listPipeline().catch(() => [] as PipelineStageRecord[]),
        ]);
        setJobs(jobPage.data);
        setStages(pipelineStages);
      }
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load account.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hasRecruiting]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!account) {
      return;
    }
    setSaving(true);
    setSavedNotice(false);
    try {
      setAccount(await api.updateAccount(account.id, { ...account }));
      setSummary(await api.getAccountSummary(account.id));
      setSavedNotice(true);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  }

  function updateContract(patch: Partial<AccountContractAdmin>) {
    if (!account) {
      return;
    }
    setAccount({
      ...account,
      contractAdmin: { ...(account.contractAdmin ?? {}), ...patch },
    });
  }

  async function quickCreateOpportunity(kind: 'Growth' | 'Extension') {
    if (!account) {
      return;
    }
    setCreatingOpp(true);
    try {
      const created = await api.createOpportunity({
        accountId: account.id,
        name: `${account.shortName || account.name} — ${kind} Opportunity`,
        type: kind === 'Growth' ? 'EXPANSION' : 'RENEWAL',
      });
      navigate(`/crm/opportunities/${created.id}`);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create opportunity.');
    } finally {
      setCreatingOpp(false);
    }
  }

  async function onCreateJob(event: FormEvent) {
    event.preventDefault();
    if (!account || !newJobTitle.trim()) {
      return;
    }
    setCreatingJob(true);
    try {
      await api.createJob({
        title: newJobTitle.trim(),
        accountId: account.id,
        status: 'OPEN',
      });
      setNewJobTitle('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create job.');
    } finally {
      setCreatingJob(false);
    }
  }

  if (!account && !error) {
    return <CardSkeleton className="h-48" />;
  }
  if (!account) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  const memberName = (userId: string | null | undefined) => {
    if (!userId) {
      return '—';
    }
    const found = members.find((m) => m.userId === userId);
    return found ? found.name : '—';
  };

  const contract = account.contractAdmin ?? {};
  const openJobs = jobs.filter((j) => j.status !== 'CLOSED');
  const closedJobs = jobs.filter((j) => j.status === 'CLOSED');
  const activePlacements = (summary?.placements ?? []).filter((p) => p.status === 'ACTIVE');
  const allPlacements = summary?.placements ?? [];

  const tabs: Array<{ key: TabKey; label: string; count?: number; hidden?: boolean }> = [
    { key: 'details', label: 'Details' },
    { key: 'contract', label: 'Contract Admin' },
    { key: 'related', label: 'Related', count: (summary?.counts.contacts ?? 0) + (summary?.counts.projects ?? 0) },
    { key: 'jobs', label: 'Jobs', count: jobs.length, hidden: !hasRecruiting },
    {
      key: 'applicants',
      label: 'Applicants & Interviews',
      count: (summary?.counts.applicants ?? 0) + (summary?.counts.interviews ?? 0),
      hidden: !hasRecruiting,
    },
    {
      key: 'placements',
      label: 'Placements',
      count: summary?.counts.totalPlacements ?? 0,
      hidden: !hasRecruiting,
    },
  ];

  return (
    <div>
      <Link to="/crm/accounts" className="text-[13px] text-fg-secondary hover:text-fg">
        ← Accounts
      </Link>

      {/* Top Account 360 Header */}
      <div className="mt-3 rounded-[16px] border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold text-fg">{account.name}</h1>
              {account.accountCode ? (
                <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-fg-secondary">
                  {account.accountCode}
                </span>
              ) : null}
              <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-[11px] font-medium text-brand">
                {account.clientStatus ?? account.status}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-fg-secondary">
              <span>
                <strong className="font-medium text-fg">Owner:</strong> {memberName(account.ownerUserId)}
              </span>
              <span>
                <strong className="font-medium text-fg">Account Manager:</strong>{' '}
                {memberName(account.accountManagerUserId)}
              </span>
              {account.website ? (
                <a
                  href={account.website.startsWith('http') ? account.website : `https://${account.website}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand hover:underline"
                >
                  {account.website}
                </a>
              ) : null}
              {account.phone ? <span>{account.phone}</span> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={creatingOpp}
              onClick={() => void quickCreateOpportunity('Growth')}
            >
              + Growth Opportunity
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={creatingOpp}
              onClick={() => void quickCreateOpportunity('Extension')}
            >
              + Extension Opportunity
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void api.archiveAccount(account.id).then(() => navigate('/crm/accounts'))}
            >
              Archive
            </Button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="mt-5 flex flex-wrap gap-1 border-t border-border pt-3">
          {tabs
            .filter((t) => !t.hidden)
            .map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  tab === item.key
                    ? 'bg-brand/15 text-brand'
                    : 'text-fg-secondary hover:bg-muted hover:text-fg'
                }`}
              >
                {item.label}
                {item.count !== undefined ? (
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-fg-muted">
                    {item.count}
                  </span>
                ) : null}
              </button>
            ))}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Main Column */}
        <div className="min-w-0 space-y-4">
          {tab === 'details' ? (
            <>
              {/* Opportunity Summary KPIs */}
              {summary ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <article className="rounded-[16px] border border-border bg-surface p-4">
                    <p className="text-[11px] uppercase tracking-[0.08em] text-fg-muted">Opportunities</p>
                    <p className="mt-1 text-[22px] font-semibold text-fg">
                      {summary.opportunitySummary.opportunityCount}
                    </p>
                    <p className="text-[12px] text-fg-secondary">
                      Combined {formatMoney(summary.opportunitySummary.combinedAmount)}
                    </p>
                  </article>
                  <article className="rounded-[16px] border border-border bg-surface p-4">
                    <p className="text-[11px] uppercase tracking-[0.08em] text-fg-muted">Won Opportunities</p>
                    <p className="mt-1 text-[22px] font-semibold text-success">
                      {summary.opportunitySummary.wonCount}
                    </p>
                    <p className="text-[12px] text-fg-secondary">
                      Won {formatMoney(summary.opportunitySummary.combinedWonAmount)}
                    </p>
                  </article>
                  <article className="rounded-[16px] border border-border bg-surface p-4">
                    <p className="text-[11px] uppercase tracking-[0.08em] text-fg-muted">Won (This Year)</p>
                    <p className="mt-1 text-[22px] font-semibold text-brand">
                      {formatMoney(summary.opportunitySummary.wonThisYearAmount)}
                    </p>
                    <p className="text-[12px] text-fg-secondary">
                      First closed: {summary.opportunitySummary.firstClosedWonAt ?? '—'}
                    </p>
                  </article>
                </div>
              ) : null}

              <form
                onSubmit={onSave}
                className="space-y-5 rounded-[16px] border border-border bg-surface p-5"
              >
                <div>
                  <h2 className="text-[14px] font-semibold text-fg">Account Identity & Ownership</h2>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <label className="text-[12px] text-fg-secondary">
                      Account Legal Name
                      <input
                        required
                        value={account.name}
                        onChange={(e) => setAccount({ ...account, name: e.target.value })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Account Short Name
                      <input
                        value={account.shortName ?? ''}
                        onChange={(e) => setAccount({ ...account, shortName: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Account ID / Code
                      <input
                        placeholder="e.g. 202601-0042"
                        value={account.accountCode ?? ''}
                        onChange={(e) => setAccount({ ...account, accountCode: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Client Status
                      <select
                        value={account.clientStatus ?? 'CLIENT'}
                        onChange={(e) => setAccount({ ...account, clientStatus: e.target.value })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      >
                        <option value="PROSPECT">Prospect</option>
                        <option value="CLIENT">Current Client</option>
                        <option value="PREVIOUS_CLIENT">Previous Client</option>
                        <option value="INACTIVE">Inactive</option>
                      </select>
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Account Owner
                      <select
                        value={account.ownerUserId ?? ''}
                        onChange={(e) => setAccount({ ...account, ownerUserId: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      >
                        <option value="">Unassigned</option>
                        {members
                          .filter(
                            (m) =>
                              memberCanOwnAccount(m.roles) || m.userId === account.ownerUserId,
                          )
                          .map((m) => (
                            <option key={m.userId} value={m.userId}>
                              {m.name}
                            </option>
                          ))}
                      </select>
                      <span className="mt-1 block text-[11px] text-fg-muted">Sales own the account.</span>
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Account Manager
                      <select
                        value={account.accountManagerUserId ?? ''}
                        onChange={(e) =>
                          setAccount({ ...account, accountManagerUserId: e.target.value || null })
                        }
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      >
                        <option value="">Unassigned</option>
                        {members.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block text-[11px] text-fg-muted">
                        Can be any member; they do not need the Account Manager role.
                      </span>
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Website
                      <input
                        value={account.website ?? ''}
                        onChange={(e) => setAccount({ ...account, website: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Domain Name
                      <input
                        placeholder="company.com"
                        value={account.domainName ?? ''}
                        onChange={(e) => setAccount({ ...account, domainName: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Phone
                      <input
                        value={account.phone ?? ''}
                        onChange={(e) => setAccount({ ...account, phone: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Account Type
                      <select
                        value={account.accountType ?? ''}
                        onChange={(e) => setAccount({ ...account, accountType: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      >
                        <option value="">—</option>
                        <option value="PROSPECT">Prospect Account</option>
                        <option value="EXISTING">Existing Account</option>
                        <option value="TARGET">Target Account</option>
                      </select>
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Sales Region
                      <input
                        value={account.salesRegion ?? ''}
                        onChange={(e) => setAccount({ ...account, salesRegion: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Industry
                      <input
                        value={account.industry ?? ''}
                        onChange={(e) => setAccount({ ...account, industry: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <h2 className="text-[14px] font-semibold text-fg">Address & Company Info</h2>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <label className="text-[12px] text-fg-secondary md:col-span-2">
                      Billing Address
                      <textarea
                        rows={2}
                        value={account.billingAddress ?? ''}
                        onChange={(e) => setAccount({ ...account, billingAddress: e.target.value || null })}
                        className="mt-1 w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Country
                      <input
                        value={account.country ?? ''}
                        onChange={(e) => setAccount({ ...account, country: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Annual Revenue (USD)
                      <input
                        type="number"
                        min={0}
                        value={account.annualRevenue ?? ''}
                        onChange={(e) =>
                          setAccount({
                            ...account,
                            annualRevenue: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      No. of Employees
                      <input
                        type="number"
                        min={0}
                        value={account.employeeCount ?? ''}
                        onChange={(e) =>
                          setAccount({
                            ...account,
                            employeeCount: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Competitor
                      <input
                        value={account.competitor ?? ''}
                        onChange={(e) => setAccount({ ...account, competitor: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <h2 className="text-[14px] font-semibold text-fg">Lead Attribution</h2>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <label className="text-[12px] text-fg-secondary">
                      Account Source
                      <input
                        placeholder="e.g. Sales, Referral, Inbound"
                        value={account.source ?? ''}
                        onChange={(e) => setAccount({ ...account, source: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Lead Channel
                      <input
                        placeholder="e.g. Self Generated, Partner"
                        value={account.leadChannel ?? ''}
                        onChange={(e) => setAccount({ ...account, leadChannel: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Prospecting Campaign
                      <input
                        value={account.prospectingCampaign ?? ''}
                        onChange={(e) =>
                          setAccount({ ...account, prospectingCampaign: e.target.value || null })
                        }
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                    <label className="text-[12px] text-fg-secondary">
                      Referring Employee
                      <input
                        value={account.referringEmployee ?? ''}
                        onChange={(e) => setAccount({ ...account, referringEmployee: e.target.value || null })}
                        className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                      />
                    </label>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <label className="text-[12px] text-fg-secondary">
                    Description / Notes
                    <textarea
                      rows={3}
                      value={account.notes ?? ''}
                      onChange={(e) => setAccount({ ...account, notes: e.target.value || null })}
                      className="mt-1 w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Saving…' : 'Save account'}
                  </Button>
                  {savedNotice ? <span className="text-[13px] text-success">Saved.</span> : null}
                </div>
              </form>
            </>
          ) : null}

          {tab === 'contract' ? (
            <form
              onSubmit={onSave}
              className="space-y-5 rounded-[16px] border border-border bg-surface p-5"
            >
              <div>
                <h2 className="text-[14px] font-semibold text-fg">Contract Agreements</h2>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <label className="text-[12px] text-fg-secondary">
                    NDA Type
                    <input
                      value={contract.ndaType ?? ''}
                      onChange={(e) => updateContract({ ndaType: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    MSA Type
                    <input
                      value={contract.msaType ?? ''}
                      onChange={(e) => updateContract({ msaType: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Contract Type
                    <input
                      value={contract.contractType ?? ''}
                      onChange={(e) => updateContract({ contractType: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5 text-[13px] text-fg">
                    <input
                      type="checkbox"
                      checked={Boolean(contract.autoRenewal)}
                      onChange={(e) => updateContract({ autoRenewal: e.target.checked })}
                      className="h-4 w-4 accent-brand"
                    />
                    Auto Renewal
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Contract Effective Date
                    <input
                      type="date"
                      value={contract.contractEffectiveDate ?? ''}
                      onChange={(e) => updateContract({ contractEffectiveDate: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Contract Termination Date
                    <input
                      type="date"
                      value={contract.contractTerminationDate ?? ''}
                      onChange={(e) => updateContract({ contractTerminationDate: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Contract Signer
                    <input
                      value={contract.contractSigner ?? ''}
                      onChange={(e) => updateContract({ contractSigner: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Signature Date
                    <input
                      type="date"
                      value={contract.signatureDate ?? ''}
                      onChange={(e) => updateContract({ signatureDate: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Termination Notice (Days)
                    <input
                      type="number"
                      min={0}
                      value={contract.terminationNoticeDays ?? ''}
                      onChange={(e) =>
                        updateContract({
                          terminationNoticeDays: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Conversion Agreement %
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={contract.conversionAgreementPct ?? ''}
                      onChange={(e) =>
                        updateContract({
                          conversionAgreementPct: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary md:col-span-2">
                    Resource Table Link
                    <input
                      placeholder="https://…"
                      value={account.resourceTableLink ?? ''}
                      onChange={(e) => setAccount({ ...account, resourceTableLink: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary md:col-span-2">
                    Deviation Clauses
                    <textarea
                      rows={2}
                      value={contract.deviationClauses ?? ''}
                      onChange={(e) => updateContract({ deviationClauses: e.target.value || null })}
                      className="mt-1 w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg"
                    />
                  </label>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <h2 className="text-[14px] font-semibold text-fg">Finance Terms</h2>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <label className="text-[12px] text-fg-secondary">
                    Payment Terms
                    <input
                      placeholder="e.g. Net 30"
                      value={contract.paymentTerms ?? ''}
                      onChange={(e) => updateContract({ paymentTerms: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Accounts Payable Contact
                    <input
                      value={contract.accountsPayableContact ?? ''}
                      onChange={(e) => updateContract({ accountsPayableContact: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Other Payment Terms Details
                    <input
                      value={contract.otherPaymentTerms ?? ''}
                      onChange={(e) => updateContract({ otherPaymentTerms: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary">
                    Discount Terms
                    <input
                      value={contract.discountTerms ?? ''}
                      onChange={(e) => updateContract({ discountTerms: e.target.value || null })}
                      className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                  </label>
                  <label className="text-[12px] text-fg-secondary md:col-span-2">
                    Contract Notes / Comments
                    <textarea
                      rows={3}
                      value={contract.contractNotes ?? ''}
                      onChange={(e) => updateContract({ contractNotes: e.target.value || null })}
                      className="mt-1 w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg"
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : 'Save contract admin'}
                </Button>
                {savedNotice ? <span className="text-[13px] text-success">Saved.</span> : null}
              </div>
            </form>
          ) : null}

          {tab === 'related' ? (
            <div className="space-y-4">
              <article className="rounded-[16px] border border-border bg-surface">
                <div className="flex items-center justify-between border-b border-border px-5 py-3">
                  <h2 className="text-[14px] font-semibold text-fg">Contacts ({contacts.length})</h2>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setAddingContact((v) => !v)}
                  >
                    {addingContact ? 'Cancel' : '+ New contact'}
                  </Button>
                </div>
                {addingContact ? (
                  <form
                    className="grid gap-2 border-b border-border bg-muted/20 p-4 md:grid-cols-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      try {
                        await api.createContact({
                          accountId: account.id,
                          firstName: contactForm.firstName.trim(),
                          lastName: contactForm.lastName.trim(),
                          email: contactForm.email.trim(),
                          title: contactForm.title.trim() || undefined,
                          phone: contactForm.phone.trim() || undefined,
                        });
                        setContactForm({ firstName: '', lastName: '', email: '', title: '', phone: '' });
                        setAddingContact(false);
                        await load();
                      } catch (cause) {
                        setError(cause instanceof ApiClientError ? cause.message : 'Unable to create contact.');
                      }
                    }}
                  >
                    <input
                      required
                      placeholder="First name"
                      value={contactForm.firstName}
                      onChange={(e) => setContactForm({ ...contactForm, firstName: e.target.value })}
                      className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                    <input
                      required
                      placeholder="Last name"
                      value={contactForm.lastName}
                      onChange={(e) => setContactForm({ ...contactForm, lastName: e.target.value })}
                      className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                    <input
                      required
                      type="email"
                      placeholder="Email"
                      value={contactForm.email}
                      onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                      className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                    <input
                      placeholder="Title (optional)"
                      value={contactForm.title}
                      onChange={(e) => setContactForm({ ...contactForm, title: e.target.value })}
                      className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                    />
                    <div className="md:col-span-2">
                      <Button type="submit">Save contact</Button>
                    </div>
                  </form>
                ) : null}
                {contacts.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No contacts on this account.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Name</th>
                        <th className="px-5 py-2 font-medium">Title</th>
                        <th className="px-5 py-2 font-medium">Email</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contacts.map((row) => (
                        <tr key={row.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/crm/contacts/${row.id}`} className="hover:text-brand">
                              {row.firstName} {row.lastName}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{row.title ?? '—'}</td>
                          <td className="px-5 py-2.5 text-fg-muted">{row.email}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Opportunities ({opportunities.length})
                </div>
                {opportunities.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No opportunities yet.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {opportunities.map((row) => (
                      <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                        <Link to={`/crm/opportunities/${row.id}`} className="font-medium hover:text-brand">
                          {row.name}
                        </Link>
                        <span className="text-[12px] text-fg-muted">{row.stageKey}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Delivery Projects ({summary?.projects.length ?? 0})
                </div>
                {!summary || summary.projects.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No delivery projects linked.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Project</th>
                        <th className="px-5 py-2 font-medium">Status</th>
                        <th className="px-5 py-2 font-medium">Dates</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.projects.map((p) => (
                        <tr key={p.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/delivery/projects/${p.id}`} className="hover:text-brand">
                              {p.name}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{p.status}</td>
                          <td className="px-5 py-2.5 text-fg-muted">
                            {p.startDate ?? '—'} → {p.endDate ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Account History ({summary?.history.length ?? 0})
                </div>
                {!summary || summary.history.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No audit history yet.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Date</th>
                        <th className="px-5 py-2 font-medium">Action</th>
                        <th className="px-5 py-2 font-medium">User</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.history.map((h) => (
                        <tr key={h.id} className="border-t border-border">
                          <td className="px-5 py-2.5 text-fg-muted">{h.createdAt.slice(0, 10)}</td>
                          <td className="px-5 py-2.5 font-medium text-fg">{h.action}</td>
                          <td className="px-5 py-2.5 text-fg-secondary">{h.actorName ?? 'System'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>
            </div>
          ) : null}

          {tab === 'jobs' && hasRecruiting ? (
            <div className="space-y-4">
              <form
                onSubmit={onCreateJob}
                className="flex flex-wrap gap-2 rounded-[16px] border border-border bg-surface p-4"
              >
                <input
                  required
                  placeholder="New job title for this account…"
                  value={newJobTitle}
                  onChange={(e) => setNewJobTitle(e.target.value)}
                  className="h-9 flex-1 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
                />
                <Button type="submit" disabled={creatingJob}>
                  {creatingJob ? 'Creating…' : '+ New Job'}
                </Button>
              </form>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Open / Active Jobs ({openJobs.length})
                </div>
                {openJobs.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No open jobs on this account.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Title</th>
                        <th className="px-5 py-2 font-medium">Status</th>
                        <th className="px-5 py-2 font-medium">Location</th>
                        <th className="px-5 py-2 font-medium">Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {openJobs.map((row) => (
                        <tr key={row.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/recruiting/jobs/${row.id}`} className="hover:text-brand">
                              {row.title}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{row.status}</td>
                          <td className="px-5 py-2.5 text-fg-muted">{row.location ?? '—'}</td>
                          <td className="px-5 py-2.5 text-fg-muted">{row.updatedAt.slice(0, 10)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Closed / Historical Jobs ({closedJobs.length})
                </div>
                {closedJobs.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No closed jobs yet.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Title</th>
                        <th className="px-5 py-2 font-medium">Status</th>
                        <th className="px-5 py-2 font-medium">Location</th>
                      </tr>
                    </thead>
                    <tbody>
                      {closedJobs.map((row) => (
                        <tr key={row.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/recruiting/jobs/${row.id}`} className="hover:text-brand">
                              {row.title}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{row.status}</td>
                          <td className="px-5 py-2.5 text-fg-muted">{row.location ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>
            </div>
          ) : null}

          {tab === 'applicants' && hasRecruiting ? (
            <div className="space-y-4">
              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Job Applicants ({summary?.submissions.length ?? 0})
                </div>
                {!summary || summary.submissions.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No applicants yet.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Candidate</th>
                        <th className="px-5 py-2 font-medium">Job</th>
                        <th className="px-5 py-2 font-medium">Stage</th>
                        <th className="px-5 py-2 font-medium">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.submissions.map((s) => (
                        <tr key={s.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/recruiting/candidates/${s.candidateId}`} className="hover:text-brand">
                              {s.candidateName}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">
                            <Link to={`/recruiting/jobs/${s.jobId}`} className="hover:text-brand">
                              {s.jobTitle}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5">
                            {stages.length > 0 ? (
                              <select
                                value={s.stageKey}
                                onChange={async (e) => {
                                  const nextStage = e.target.value;
                                  try {
                                    await api.moveSubmission(s.id, nextStage);
                                    setSummary(await api.getAccountSummary(account.id));
                                  } catch (cause) {
                                    setError(
                                      cause instanceof ApiClientError
                                        ? cause.message
                                        : 'Unable to update stage.',
                                    );
                                  }
                                }}
                                className="h-8 rounded-[8px] border border-border bg-surface px-2 text-[12px] text-fg"
                              >
                                {stages.map((st) => (
                                  <option key={st.key} value={st.key}>
                                    {st.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] uppercase text-fg-secondary">
                                {s.stageKey}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 text-fg-muted">{s.createdAt.slice(0, 10)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Interviews ({summary?.interviews.length ?? 0})
                </div>
                {!summary || summary.interviews.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No interviews scheduled yet.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Candidate</th>
                        <th className="px-5 py-2 font-medium">Job</th>
                        <th className="px-5 py-2 font-medium">Scheduled</th>
                        <th className="px-5 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.interviews.map((iv) => (
                        <tr key={iv.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/recruiting/candidates/${iv.candidateId}`} className="hover:text-brand">
                              {iv.candidateName}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{iv.jobTitle}</td>
                          <td className="px-5 py-2.5 text-fg-muted">
                            {iv.scheduledAt.slice(0, 16).replace('T', ' ')}
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{iv.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>
            </div>
          ) : null}

          {tab === 'placements' && hasRecruiting ? (
            <div className="space-y-4">
              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  Active Placements ({activePlacements.length})
                </div>
                {activePlacements.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No active placements.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Candidate</th>
                        <th className="px-5 py-2 font-medium">Job</th>
                        <th className="px-5 py-2 font-medium">Start → End</th>
                        <th className="px-5 py-2 font-medium">Rate / Comp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePlacements.map((p) => (
                        <tr key={p.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/recruiting/candidates/${p.candidateId}`} className="hover:text-brand">
                              {p.candidateName}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{p.jobTitle}</td>
                          <td className="px-5 py-2.5 text-fg-muted">
                            {p.startDate ?? '—'} → {p.endDate ?? '—'}
                          </td>
                          <td className="px-5 py-2.5 text-fg">
                            {formatMoney(p.billRate, p.currency ?? 'USD')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>

              <article className="rounded-[16px] border border-border bg-surface">
                <div className="border-b border-border px-5 py-3 text-[14px] font-semibold text-fg">
                  All Placements ({allPlacements.length})
                </div>
                {allPlacements.length === 0 ? (
                  <p className="px-5 py-6 text-[13px] text-fg-secondary">No placements yet.</p>
                ) : (
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-[12px] text-fg-secondary">
                        <th className="px-5 py-2 font-medium">Candidate</th>
                        <th className="px-5 py-2 font-medium">Job</th>
                        <th className="px-5 py-2 font-medium">Start → End</th>
                        <th className="px-5 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allPlacements.map((p) => (
                        <tr key={p.id} className="border-t border-border">
                          <td className="px-5 py-2.5 font-medium">
                            <Link to={`/recruiting/candidates/${p.candidateId}`} className="hover:text-brand">
                              {p.candidateName}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{p.jobTitle}</td>
                          <td className="px-5 py-2.5 text-fg-muted">
                            {p.startDate ?? '—'} → {p.endDate ?? '—'}
                          </td>
                          <td className="px-5 py-2.5 text-fg-secondary">{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>
            </div>
          ) : null}
        </div>

        {/* Right Rail: Activity Timeline */}
        <div className="min-w-0">
          <CrmActivityPanel subjectType="ACCOUNT" subjectId={account.id} />
        </div>
      </div>
    </div>
  );
}
