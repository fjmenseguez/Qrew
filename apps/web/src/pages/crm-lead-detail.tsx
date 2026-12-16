import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { LeadRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { CrmActivityPanel } from './crm-activity-panel.js';

const nextStatuses: Record<string, Array<{ status: string; label: string }>> = {
  NEW: [
    { status: 'CONTACTED', label: 'Mark contacted' },
    { status: 'QUALIFIED', label: 'Qualify' },
    { status: 'UNQUALIFIED', label: 'Disqualify' },
  ],
  CONTACTED: [
    { status: 'QUALIFIED', label: 'Qualify' },
    { status: 'UNQUALIFIED', label: 'Disqualify' },
  ],
  QUALIFIED: [{ status: 'UNQUALIFIED', label: 'Disqualify' }],
  UNQUALIFIED: [
    { status: 'CONTACTED', label: 'Reopen' },
    { status: 'QUALIFIED', label: 'Qualify' },
  ],
};

export function CrmLeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [lead, setLead] = useState<LeadRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!id) {
      return;
    }
    try {
      setLead(await api.getLead(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load lead.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!lead) {
      return;
    }
    try {
      setLead(await api.updateLead(lead.id, { ...lead }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!lead && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!lead) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/crm/leads" className="text-[13px] text-fg-secondary">
        ← Leads
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">
            {lead.firstName} {lead.lastName}
          </h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            {lead.companyName ?? 'No company'} · {lead.status}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(nextStatuses[lead.status] ?? []).map((action) => (
            <Button
              key={action.status}
              variant="secondary"
              onClick={() => void api.moveLead(lead.id, action.status).then(setLead).catch((cause) => {
                setError(cause instanceof ApiClientError ? cause.message : 'Unable to update lead.');
              })}
            >
              {action.label}
            </Button>
          ))}
          {lead.status === 'QUALIFIED' ? (
            <Button
              onClick={() =>
                void api
                  .convertLead(lead.id, { createOpportunity: true })
                  .then((result) => navigate(`/crm/accounts/${result.account.id}`))
                  .catch((cause) => {
                    setError(cause instanceof ApiClientError ? cause.message : 'Unable to convert lead.');
                  })
              }
            >
              Convert
            </Button>
          ) : null}
        </div>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {lead.convertedAccountId ? (
        <p className="mt-3 text-[13px] text-success">
          Converted to{' '}
          <Link to={`/crm/accounts/${lead.convertedAccountId}`} className="font-medium">
            account
          </Link>
          {lead.convertedOpportunityId ? (
            <>
              {' '}
              and{' '}
              <Link to={`/crm/opportunities/${lead.convertedOpportunityId}`} className="font-medium">
                opportunity
              </Link>
            </>
          ) : null}
          .
        </p>
      ) : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={lead.email}
          onChange={(event) => setLead({ ...lead, email: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Company"
          value={lead.companyName ?? ''}
          onChange={(event) => setLead({ ...lead, companyName: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Title"
          value={lead.title ?? ''}
          onChange={(event) => setLead({ ...lead, title: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Source"
          value={lead.source ?? ''}
          onChange={(event) => setLead({ ...lead, source: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>
      <div className="mt-4">
        <CrmActivityPanel subjectType="LEAD" subjectId={lead.id} />
      </div>
    </div>
  );
}
