import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PerformanceCycleRecord, PerformanceReviewRecord, TalentListItem } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function TalentCycleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const canWrite = session?.permissions.includes(PERMISSIONS.TALENT_WRITE) ?? false;
  const [cycle, setCycle] = useState<(PerformanceCycleRecord & { reviews: PerformanceReviewRecord[] }) | null>(
    null,
  );
  const [people, setPeople] = useState<TalentListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [talentProfileId, setTalentProfileId] = useState('');

  async function load() {
    if (!id) {
      return;
    }
    try {
      const [next, page] = await Promise.all([api.getCycle(id), api.listTalent()]);
      setCycle(next);
      setPeople(page.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load cycle.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    if (!id) {
      return;
    }
    try {
      await api.upsertReview(id, { talentProfileId, status: 'NOT_STARTED' });
      setTalentProfileId('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to add review.');
    }
  }

  if (!cycle && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!cycle) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/talent/cycles" className="text-[13px] text-fg-secondary">
        ← Performance
      </Link>
      <h1 className="mt-3 text-[22px] font-semibold text-fg">{cycle.name}</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        {cycle.periodStart} → {cycle.periodEnd} · {cycle.status}
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {canWrite ? (
        <form onSubmit={onAdd} className="mt-4 flex gap-2">
          <select
            required
            value={talentProfileId}
            onChange={(event) => setTalentProfileId(event.target.value)}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="">Person</option>
            {people.map((row) => (
              <option key={row.id} value={row.id}>
                {row.firstName} {row.lastName}
              </option>
            ))}
          </select>
          <Button type="submit">Add review</Button>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Reviews</div>
        {cycle.reviews.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-fg-secondary">No reviews in this cycle.</p>
        ) : (
          <ul className="divide-y divide-border">
            {cycle.reviews.map((row) => (
              <li key={row.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link to={`/talent/people/${row.talentProfileId}`} className="text-[13px] font-medium">
                      {row.talentName}
                    </Link>
                    <p className="text-[12px] text-fg-muted">{row.status}</p>
                  </div>
                </div>
                {canWrite ? (
                  <textarea
                    defaultValue={row.managerReview ?? ''}
                    placeholder="Manager review"
                    className="mt-3 min-h-20 w-full rounded-[10px] border border-border px-3 py-2 text-[14px]"
                    onBlur={(event) => {
                      const value = event.target.value.trim();
                      if (value === (row.managerReview ?? '')) {
                        return;
                      }
                      void api
                        .updateReview(row.id, { managerReview: value, status: 'MANAGER_REVIEW' })
                        .then(load);
                    }}
                  />
                ) : (
                  <p className="mt-2 text-[13px] text-fg-secondary">{row.managerReview ?? 'No manager review.'}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </article>
    </div>
  );
}
