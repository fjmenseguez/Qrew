import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { DeliveryProjectRecord } from '@qrew/types';
import { FEATURE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const healthTone: Record<string, string> = { GREEN: 'text-success', YELLOW: 'text-brand', RED: 'text-danger' };

export function DeliveryProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const canMilestones = session?.features.includes(FEATURE_KEYS.DELIVERY_MILESTONES) ?? false;
  const canHealth = session?.features.includes(FEATURE_KEYS.DELIVERY_HEALTH) ?? false;
  const [project, setProject] = useState<DeliveryProjectRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memberName, setMemberName] = useState('');
  const [milestone, setMilestone] = useState({ name: '', dueDate: '' });

  async function load() {
    if (!id) {
      return;
    }
    try {
      setProject(await api.getDeliveryProject(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load project.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!project) {
      return;
    }
    try {
      setProject(await api.updateDeliveryProject(project.id, { name: project.name, status: project.status }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!project && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!project) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  const latest = project.health[0];

  return (
    <div>
      <Link to="/delivery/projects" className="text-[13px] text-fg-secondary">
        ← Projects
      </Link>
      <h1 className="mt-3 text-[22px] font-semibold text-fg">{project.name}</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        {project.status} · {project.billingModel}
        {project.accountName ? ` · ${project.accountName}` : ''}
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={project.name}
          onChange={(event) => setProject({ ...project, name: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={project.status}
          onChange={(event) => setProject({ ...project, status: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="PLANNED">PLANNED</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="ON_HOLD">ON_HOLD</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Team</div>
        <form
          className="flex gap-2 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            void api.addDeliveryMember(project.id, { name: memberName }).then(setProject).then(() => setMemberName(''));
          }}
        >
          <input
            required
            placeholder="Member name"
            value={memberName}
            onChange={(event) => setMemberName(event.target.value)}
            className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit">Add</Button>
        </form>
        {project.members.length === 0 ? (
          <p className="px-5 pb-5 text-[13px] text-fg-secondary">No members yet. Allocations appear here when Staffing is on.</p>
        ) : (
          <ul className="divide-y divide-border">
            {project.members.map((row) => (
              <li key={`${row.source}-${row.id}`} className="flex items-center justify-between px-5 py-3 text-[13px]">
                <span>
                  {row.talentName} · {row.role} · {row.source}
                </span>
                {row.source === 'MANUAL' ? (
                  <button
                    type="button"
                    className="text-danger"
                    onClick={() => void api.removeDeliveryMember(project.id, row.id).then(setProject)}
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </article>

      {canMilestones ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Milestones</div>
          <form
            className="flex flex-wrap gap-2 px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .addDeliveryMilestone(project.id, milestone)
                .then(setProject)
                .then(() => setMilestone({ name: '', dueDate: '' }));
            }}
          >
            <input
              required
              placeholder="Milestone"
              value={milestone.name}
              onChange={(event) => setMilestone((current) => ({ ...current, name: event.target.value }))}
              className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
            />
            <input
              type="date"
              value={milestone.dueDate}
              onChange={(event) => setMilestone((current) => ({ ...current, dueDate: event.target.value }))}
              className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
            />
            <Button type="submit">Add</Button>
          </form>
          {project.milestones.length === 0 ? (
            <p className="px-5 pb-5 text-[13px] text-fg-secondary">No milestones yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {project.milestones.map((row) => (
                <li key={row.id} className="flex items-center justify-between px-5 py-3 text-[13px]">
                  <span>
                    {row.name} · {row.dueDate ?? '—'} · {row.status}
                  </span>
                  {row.status !== 'DONE' ? (
                    <button
                      type="button"
                      className="text-brand"
                      onClick={() => void api.updateDeliveryMilestone(project.id, row.id, { status: 'DONE' }).then(setProject)}
                    >
                      Mark done
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}

      {canHealth ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
          <h2 className="text-[14px] font-semibold text-fg">Health</h2>
          {latest ? (
            <p className="mt-2 text-[13px]">
              {(['schedule', 'budget', 'team', 'client', 'scope', 'delivery'] as const).map((key) => (
                <span key={key} className={`mr-3 ${healthTone[latest[key]] ?? 'text-fg-muted'}`}>
                  {key} {latest[key]}
                </span>
              ))}
            </p>
          ) : (
            <p className="mt-2 text-[13px] text-fg-secondary">No snapshots yet.</p>
          )}
          <Button
            className="mt-3"
            variant="secondary"
            onClick={() =>
              void api
                .captureDeliveryHealth(project.id, {
                  schedule: 'GREEN',
                  budget: 'GREEN',
                  team: 'YELLOW',
                  client: 'GREEN',
                  scope: 'GREEN',
                  delivery: 'GREEN',
                })
                .then(setProject)
            }
          >
            Capture snapshot
          </Button>
        </article>
      ) : null}
    </div>
  );
}
