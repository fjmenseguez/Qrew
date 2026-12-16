import { FormEvent, useEffect, useState } from 'react';
import type { OpportunityStageRecord } from '@qrew/types';
import { OPPORTUNITY_OUTCOMES, PERMISSIONS, SUBMISSION_RAILS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

type DraftStage = OpportunityStageRecord;

const rails = Object.values(SUBMISSION_RAILS);
const outcomes = Object.values(OPPORTUNITY_OUTCOMES);

export function CrmPipelinePage() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.CRM_PIPELINE_MANAGE) ?? false;
  const [stages, setStages] = useState<DraftStage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function load() {
    try {
      setStages(await api.listCrmPipeline());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load pipeline.');
      setStages([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function update(index: number, patch: Partial<DraftStage>) {
    setStages((current) =>
      (current ?? []).map((stage, position) => (position === index ? { ...stage, ...patch } : stage)),
    );
    setSaved(false);
  }

  function move(index: number, direction: -1 | 1) {
    setStages((current) => {
      const next = [...(current ?? [])];
      const target = index + direction;
      if (target < 0 || target >= next.length) {
        return next;
      }
      const [row] = next.splice(index, 1);
      if (!row) {
        return next;
      }
      next.splice(target, 0, row);
      return next.map((stage, sortOrder) => ({ ...stage, sortOrder }));
    });
    setSaved(false);
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!stages) {
      return;
    }
    try {
      setStages(
        await api.replaceCrmPipeline(
          stages.map((stage) => ({
            key: stage.key,
            name: stage.name,
            rail: stage.rail,
            outcome: stage.outcome,
          })),
        ),
      );
      setError(null);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save pipeline.');
    }
  }

  if (!stages) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Stages</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Organization-configurable opportunity stages with won and lost outcomes.
          </p>
        </div>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {saved ? <p className="mt-3 text-[13px] text-success">Pipeline saved.</p> : null}
      {stages.length === 0 ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-10 text-center">
          <p className="text-[13px] text-fg-secondary">No stages yet.</p>
        </article>
      ) : (
        <form onSubmit={onSave} className="mt-4">
          <article className="rounded-[16px] border border-border bg-surface">
            <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
              Opportunity pipeline ({stages.length})
            </div>
            <ul className="divide-y divide-border">
              {stages.map((stage, index) => (
                <li key={`${stage.key}-${index}`} className="grid gap-2 px-5 py-3 md:grid-cols-[1fr_1fr_140px_140px_auto]">
                  <input
                    required
                    placeholder="Key"
                    value={stage.key}
                    disabled={!canManage}
                    onChange={(event) => update(index, { key: event.target.value.toUpperCase() })}
                    className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
                  />
                  <input
                    required
                    placeholder="Name"
                    value={stage.name}
                    disabled={!canManage}
                    onChange={(event) => update(index, { name: event.target.value })}
                    className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
                  />
                  <select
                    value={stage.rail}
                    disabled={!canManage}
                    onChange={(event) => update(index, { rail: event.target.value as DraftStage['rail'] })}
                    className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
                  >
                    {rails.map((rail) => (
                      <option key={rail} value={rail}>
                        {rail}
                      </option>
                    ))}
                  </select>
                  <select
                    value={stage.outcome}
                    disabled={!canManage}
                    onChange={(event) => update(index, { outcome: event.target.value as DraftStage['outcome'] })}
                    className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
                  >
                    {outcomes.map((outcome) => (
                      <option key={outcome} value={outcome}>
                        {outcome}
                      </option>
                    ))}
                  </select>
                  {canManage ? (
                    <div className="flex gap-1">
                      <Button type="button" variant="secondary" onClick={() => move(index, -1)}>
                        Up
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => move(index, 1)}>
                        Down
                      </Button>
                      <button
                        type="button"
                        className="px-2 text-[13px] text-danger"
                        onClick={() => {
                          setStages((current) => (current ?? []).filter((_, position) => position !== index));
                          setSaved(false);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </article>
          {canManage ? (
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setStages((current) => [
                    ...(current ?? []),
                    {
                      key: 'STAGE',
                      name: 'New stage',
                      sortOrder: current?.length ?? 0,
                      rail: SUBMISSION_RAILS.INFO,
                      outcome: OPPORTUNITY_OUTCOMES.OPEN,
                    },
                  ]);
                  setSaved(false);
                }}
              >
                + Add stage
              </Button>
              <Button type="submit">Save pipeline</Button>
            </div>
          ) : null}
        </form>
      )}
    </div>
  );
}
