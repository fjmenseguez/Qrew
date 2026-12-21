import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AccountRecord, OpportunityRecord, OpportunityStageRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { KanbanBoard } from '../components/kanban-board.js';

type LossPrompt = {
  opportunity: OpportunityRecord;
  stageKey: string;
};

function formatAmount(amount: number, currency: string | null) {
  return currency ? `${amount.toLocaleString()} ${currency}` : amount.toLocaleString();
}

export function CrmBoardPage() {
  const navigate = useNavigate();
  const { session } = useSession();
  const canSeeAmount = session?.permissions.includes(PERMISSIONS.FORECAST_SENSITIVE) ?? false;
  const canWrite = session?.permissions.includes(PERMISSIONS.OPPORTUNITIES_WRITE) ?? false;
  const [stages, setStages] = useState<OpportunityStageRecord[] | null>(null);
  const [rows, setRows] = useState<OpportunityRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState('');
  const [name, setName] = useState('');
  const [lossPrompt, setLossPrompt] = useState<LossPrompt | null>(null);
  const [lossReason, setLossReason] = useState('');

  async function load() {
    try {
      const [pipeline, items, accountPage] = await Promise.all([
        api.listCrmPipeline(),
        api.listOpportunities({ pageSize: '100' }),
        api.listAccounts({ pageSize: '100' }),
      ]);
      setStages(pipeline);
      setRows(items.data);
      setAccounts(accountPage.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load board.');
      setStages((current) => current ?? []);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createOpportunity({ accountId, name });
      setAccountId('');
      setName('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create opportunity.');
    }
  }

  function applyMove(card: OpportunityRecord, stageKey: string, reason?: string) {
    if (card.stageKey === stageKey) {
      return;
    }
    const previousStage = card.stageKey;
    setError(null);
    setRows((current) => current.map((row) => (row.id === card.id ? { ...row, stageKey } : row)));
    void api
      .moveOpportunity(card.id, stageKey, reason)
      .then((updated) => {
        setRows((current) => current.map((row) => (row.id === card.id ? updated : row)));
      })
      .catch((cause) => {
        setRows((current) =>
          current.map((row) => (row.id === card.id ? { ...row, stageKey: previousStage } : row)),
        );
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to move opportunity.');
      });
  }

  function moveOpportunity(card: OpportunityRecord, stageKey: string) {
    const stage = stages?.find((item) => item.key === stageKey);
    if (stage?.outcome === 'LOST') {
      setLossPrompt({ opportunity: card, stageKey });
      setLossReason(card.lossReason ?? '');
      setError(null);
      return;
    }
    setLossPrompt(null);
    applyMove(card, stageKey);
  }

  function confirmLost(event: FormEvent) {
    event.preventDefault();
    if (!lossPrompt) {
      return;
    }
    const reason = lossReason.trim();
    if (!reason) {
      setError('A loss reason is required.');
      return;
    }
    const { opportunity, stageKey } = lossPrompt;
    setLossPrompt(null);
    setLossReason('');
    applyMove(opportunity, stageKey, reason);
  }

  return (
    <div>
      <div>
        <h1 className="text-[22px] font-semibold text-fg">Pipeline</h1>
        <p className="mt-1 text-[13px] text-fg-secondary">
          Drag deals between stages. Click a card to open the opportunity.
        </p>
      </div>
      {canWrite ? (
        <form onSubmit={onSubmit} className="mt-4 flex flex-wrap gap-2">
          <select
            required
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
            className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
          >
            <option value="">Account</option>
            {accounts.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Opportunity name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
          />
          <Button type="submit">+ Add opportunity</Button>
        </form>
      ) : null}
      {error ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-[13px] text-danger">{error}</p>
          <Button variant="ghost" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : null}
      {lossPrompt ? (
        <form
          onSubmit={confirmLost}
          className="mt-3 rounded-[16px] border border-border bg-surface p-4"
        >
          <p className="text-[14px] font-semibold text-fg">Mark as lost</p>
          <p className="mt-1 text-[13px] text-fg-secondary">
            A loss reason is required to move {lossPrompt.opportunity.name} to Lost.
          </p>
          <input
            required
            autoFocus
            placeholder="Loss reason"
            value={lossReason}
            onChange={(event) => setLossReason(event.target.value)}
            className="mt-3 h-10 w-full rounded-[10px] border border-border px-3 text-[14px]"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit">Confirm</Button>
            <Button
              variant="ghost"
              onClick={() => {
                setLossPrompt(null);
                setLossReason('');
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <KanbanBoard
        aria-label="CRM opportunity pipeline"
        loading={stages === null}
        columns={(stages ?? []).map((stage) => ({
          key: stage.key,
          name: stage.name,
          rail: stage.rail,
          items: rows.filter((item) => item.stageKey === stage.key),
        }))}
        getItemId={(item) => item.id}
        onMove={(item, toKey) => moveOpportunity(item, toKey)}
        onActivate={(item) => navigate(`/crm/opportunities/${item.id}`)}
        empty={
          <div className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No opportunities yet.</p>
            <p className="mt-1 text-[12px] text-fg-muted">
              Add an opportunity above to start moving deals through this pipeline.
            </p>
          </div>
        }
        renderCard={(card) => (
          <>
            <p className="text-[13px] font-medium text-fg">{card.name}</p>
            <p className="mt-1 text-[12px] text-fg-muted">{card.accountName}</p>
            {canSeeAmount && card.amount != null ? (
              <p className="mt-1 text-[13px] font-semibold text-brand">
                {formatAmount(card.amount, card.currency)}
              </p>
            ) : null}
            {card.expectedCloseDate ? (
              <p className="mt-2 text-[12px] text-fg-muted">{card.expectedCloseDate.slice(0, 10)}</p>
            ) : null}
          </>
        )}
      />
    </div>
  );
}
