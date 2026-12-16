import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { StaffingMatchRecord, StaffingRequestRecord } from '@qrew/types';
import { FEATURE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function StaffingRequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const canMatch = session?.features.includes(FEATURE_KEYS.STAFFING_MATCHING) ?? false;
  const [request, setRequest] = useState<StaffingRequestRecord | null>(null);
  const [matches, setMatches] = useState<StaffingMatchRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');

  async function load() {
    if (!id) {
      return;
    }
    try {
      const next = await api.getStaffingRequest(id);
      setRequest(next);
      if (canMatch) {
        setMatches(await api.staffingMatches(id));
      }
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load request.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!request) {
      return;
    }
    try {
      setRequest(await api.updateStaffingRequest(request.id, { ...request }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!request && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!request) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/staffing/requests" className="text-[13px] text-fg-secondary">
        ← Requests
      </Link>
      <h1 className="mt-3 text-[22px] font-semibold text-fg">{request.title}</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        {request.status} · {request.roleCount} role · {request.allocationPercent}%
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={request.title}
          onChange={(event) => setRequest({ ...request, title: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={request.status}
          onChange={(event) => setRequest({ ...request, status: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="OPEN">OPEN</option>
          <option value="FULFILLED">FULFILLED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <input
          placeholder="Seniority"
          value={request.seniority ?? ''}
          onChange={(event) => setRequest({ ...request, seniority: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Timezone"
          value={request.timezone ?? ''}
          onChange={(event) => setRequest({ ...request, timezone: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Requirements</div>
        <form
          className="flex gap-2 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            void api
              .addStaffingRequirement(request.id, { name: skillName, priority: 'REQUIRED' })
              .then(setRequest)
              .then(() => setSkillName(''))
              .catch((cause) => {
                setError(cause instanceof ApiClientError ? cause.message : 'Unable to add skill.');
              });
          }}
        >
          <input
            required
            placeholder="Skill name"
            value={skillName}
            onChange={(event) => setSkillName(event.target.value)}
            className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit">Add</Button>
        </form>
        {request.requirements.length === 0 ? (
          <p className="px-5 pb-5 text-[13px] text-fg-secondary">No skill requirements yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {request.requirements.map((row) => (
              <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                <span>
                  {row.skillName} · {row.priority}
                </span>
                <button
                  type="button"
                  className="text-danger"
                  onClick={() =>
                    void api.removeStaffingRequirement(request.id, row.id).then(setRequest)
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>
      {canMatch ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Matches</div>
          {matches.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-fg-secondary">No internal talent to score yet.</p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="text-[12px] font-medium text-fg-secondary">
                  <th className="px-5 py-2">Person</th>
                  <th className="px-5 py-2">Score</th>
                  <th className="px-5 py-2">Availability</th>
                  <th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody>
                {matches.map((row) => (
                  <tr key={row.talentProfileId} className="border-t border-border">
                    <td className="px-5 py-3">
                      <Link to={`/talent/people/${row.talentProfileId}`} className="font-medium">
                        {row.talentName}
                      </Link>
                    </td>
                    <td className="px-5 py-3 font-semibold text-brand">{row.totalScore}</td>
                    <td className="px-5 py-3 text-fg-muted">{row.availabilityStatus}</td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void api
                            .createAllocation({
                              talentProfileId: row.talentProfileId,
                              requestId: request.id,
                              startDate: request.startDate ?? new Date().toISOString().slice(0, 10),
                              percent: request.allocationPercent,
                            })
                            .then(() => load())
                            .catch((cause) => {
                              setError(cause instanceof ApiClientError ? cause.message : 'Unable to allocate.');
                            })
                        }
                      >
                        Allocate
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>
      ) : null}
    </div>
  );
}
