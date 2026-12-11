import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { OpportunityRecord, OpportunityStageRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { CrmActivityPanel } from './crm-activity-panel.js';

export function CrmOpportunityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const canSeeAmount = session?.permissions.includes(PERMISSIONS.FORECAST_SENSITIVE) ?? false;
  const [deal, setDeal] = useState<OpportunityRecord | null>(null);
  const [stages, setStages] = useState<OpportunityStageRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lossReason, setLossReason] = useState('');

  async function load() {
    if (!id) {
      return;
    }
    try {
      const [next, pipeline] = await Promise.all([api.getOpportunity(id), api.listCrmPipeline()]);
      setDeal(next);
      setStages(pipeline);
      setLossReason(next.lossReason ?? '');
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load opportunity.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!deal) {
      return;
    }
    try {
      setDeal(
        await api.updateOpportunity(deal.id, {
          name: deal.name,
          type: deal.type,
          probability: deal.probability,
          expectedCloseDate: deal.expectedCloseDate,
          ...(canSeeAmount ? { amount: deal.amount, currency: deal.currency } : {}),
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!deal && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!deal) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/crm/opportunities" className="text-[13px] text-fg-secondary">
        ← Opportunities
      </Link>
      <div className="mt-3">
        <h1 className="text-[22px] font-semibold text-fg">{deal.name}</h1>
        <p className="mt-1 text-[13px] text-fg-secondary">
          <Link to={`/crm/accounts/${deal.accountId}`}>{deal.accountName}</Link> · {deal.stageKey}
        </p>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={deal.name}
          onChange={(event) => setDeal({ ...deal, name: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={deal.type}
          onChange={(event) => setDeal({ ...deal, type: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="NEW_BUSINESS">New business</option>
          <option value="RENEWAL">Renewal</option>
          <option value="EXPANSION">Expansion</option>
        </select>
        <input
          type="number"
          min="0"
          max="100"
          value={deal.probability}
          onChange={(event) => setDeal({ ...deal, probability: Number(event.target.value) })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          type="date"
          value={deal.expectedCloseDate ?? ''}
          onChange={(event) => setDeal({ ...deal, expectedCloseDate: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        {canSeeAmount ? (
          <input
            type="number"
            min="0"
            value={deal.amount ?? ''}
            onChange={(event) =>
              setDeal({ ...deal, amount: event.target.value ? Number(event.target.value) : null })
            }
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
        ) : null}
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>
      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <p className="text-[14px] font-semibold">Move stage</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {stages.map((stage) => (
            <Button
              key={stage.key}
              variant={stage.key === deal.stageKey ? 'primary' : 'secondary'}
              onClick={() =>
                void api
                  .moveOpportunity(deal.id, stage.key, stage.outcome === 'LOST' ? lossReason : undefined)
                  .then(setDeal)
                  .catch((cause) => {
                    setError(cause instanceof ApiClientError ? cause.message : 'Unable to move opportunity.');
                  })
              }
            >
              {stage.name}
            </Button>
          ))}
        </div>
        <input
          placeholder="Loss reason"
          value={lossReason}
          onChange={(event) => setLossReason(event.target.value)}
          className="mt-3 h-10 w-full rounded-[10px] border border-border px-3 text-[14px]"
        />
      </article>
      <div className="mt-4">
        <CrmActivityPanel subjectType="OPPORTUNITY" subjectId={deal.id} />
      </div>
    </div>
  );
}
