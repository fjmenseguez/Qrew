import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { JobRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [job, setJob] = useState<JobRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');

  async function load() {
    if (!id) {
      return;
    }
    try {
      setJob(await api.getJob(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load job.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!job) {
      return;
    }
    try {
      setJob(
        await api.updateJob(job.id, {
          title: job.title,
          description: job.description,
          status: job.status,
          location: job.location,
          employmentType: job.employmentType,
          remoteType: job.remoteType,
          openings: job.openings,
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save job.');
    }
  }

  if (!job && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!job) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/recruiting/jobs" className="text-[13px] text-fg-secondary">
        ← Jobs
      </Link>
      <div className="mt-3 flex items-start justify-between">
        <h1 className="text-[22px] font-semibold text-fg">{job.title}</h1>
        <Button
          variant="danger"
          onClick={async () => {
            await api.archiveJob(job.id);
            navigate('/recruiting/jobs');
          }}
        >
          Archive
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5">
        <input
          value={job.title}
          onChange={(event) => setJob({ ...job, title: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <textarea
          value={job.description ?? ''}
          onChange={(event) => setJob({ ...job, description: event.target.value })}
          placeholder="Description"
          className="min-h-24 rounded-[10px] border border-border px-3 py-2 text-[14px]"
        />
        <div className="flex flex-wrap gap-2">
          <select
            value={job.status}
            onChange={(event) => setJob({ ...job, status: event.target.value })}
            className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
          >
            <option>DRAFT</option>
            <option>OPEN</option>
            <option>ON_HOLD</option>
            <option>CLOSED</option>
          </select>
          <select
            value={job.employmentType}
            onChange={(event) => setJob({ ...job, employmentType: event.target.value })}
            className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
          >
            <option>FULL_TIME</option>
            <option>CONTRACT</option>
          </select>
          <select
            value={job.remoteType}
            onChange={(event) => setJob({ ...job, remoteType: event.target.value })}
            className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
          >
            <option>ONSITE</option>
            <option>HYBRID</option>
            <option>REMOTE</option>
          </select>
        </div>
        <Button type="submit" className="w-fit">
          Save job
        </Button>
      </form>
      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <h2 className="text-[14px] font-semibold">Skill requirements</h2>
        <ul className="mt-3 space-y-2 text-[13px]">
          {job.requirements.map((item) => (
            <li key={item.id} className="flex justify-between border-b border-border py-2">
              <span>
                {item.name} · {item.priority.toLowerCase()}
              </span>
              <button
                type="button"
                className="text-danger"
                onClick={async () => setJob(await api.removeJobRequirement(job.id, item.id))}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            setJob(await api.addJobRequirement(job.id, { name: skillName, priority: 'REQUIRED' }));
            setSkillName('');
          }}
        >
          <input
            required
            placeholder="Skill"
            value={skillName}
            onChange={(event) => setSkillName(event.target.value)}
            className="h-9 flex-1 rounded-[10px] border border-border px-3 text-[13px]"
          />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
      </article>
    </div>
  );
}
