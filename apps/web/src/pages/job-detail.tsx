import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AccountRecord, CandidateListItem, JobRecord, SubmissionRecord } from '@qrew/types';
import { MODULE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { Check, Copy, ExternalLink, Globe, Lock } from 'lucide-react';
import { RichTextEditor } from '../components/rich-text-editor.js';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useSession();
  const hasCrm = session?.modules.includes(MODULE_KEYS.CRM) ?? false;

  const [job, setJob] = useState<JobRecord | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [candidates, setCandidates] = useState<CandidateListItem[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [submittingCandidate, setSubmittingCandidate] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');

  async function load() {
    if (!id) {
      return;
    }
    try {
      const [loadedJob, subs, candList] = await Promise.all([
        api.getJob(id),
        api.listSubmissions(id).catch(() => [] as SubmissionRecord[]),
        api.listCandidates().then((res) => res.data).catch(() => [] as CandidateListItem[]),
      ]);
      setJob(loadedJob);
      setSubmissions(subs);
      setCandidates(candList);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load job.');
    }
  }

  useEffect(() => {
    void load();
    if (hasCrm) {
      void api
        .listAccounts()
        .then((res) => setAccounts(res.data))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hasCrm]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!job) {
      return;
    }
    setSavedNotice(false);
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
          compensationMin: job.compensationMin,
          compensationMax: job.compensationMax,
          currency: job.currency,
          priority: job.priority,
          accountId: job.accountId,
          isPublished: job.isPublished,
        }),
      );
      setSavedNotice(true);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save job.');
    }
  }

  async function onSubmitInternalCandidate(event: FormEvent) {
    event.preventDefault();
    if (!job || !selectedCandidateId) {
      return;
    }
    setSubmittingCandidate(true);
    setError(null);
    try {
      await api.createSubmission({ jobId: job.id, candidateId: selectedCandidateId });
      setSelectedCandidateId('');
      setSubmissions(await api.listSubmissions(job.id));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to submit candidate.');
    } finally {
      setSubmittingCandidate(false);
    }
  }

  if (!job && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!job) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  const orgSlug = session?.organization.slug ?? '';
  const publicPath = `/careers/${orgSlug}/jobs/${job.id}`;
  const publicUrl = `${window.location.origin}${publicPath}`;
  const submittedIds = new Set(submissions.map((s) => s.candidateId));
  const availableCandidates = candidates.filter((c) => !submittedIds.has(c.id));

  async function copyPublicLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard denial
    }
  }

  return (
    <div>
      <Link to="/recruiting/jobs" className="text-[13px] text-fg-secondary hover:text-fg">
        ← Jobs
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[22px] font-semibold text-fg">{job.title}</h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                job.isPublished && job.status === 'OPEN'
                  ? 'bg-brand/15 text-brand'
                  : 'border border-border bg-muted text-fg-muted'
              }`}
            >
              {job.isPublished && job.status === 'OPEN' ? (
                <>
                  <Globe className="h-3 w-3" /> Published
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" /> Internal only
                </>
              )}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-fg-secondary">
            {job.status} · {job.employmentType} · {job.remoteType}
            {job.location ? ` · ${job.location}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {job.isPublished && job.status === 'OPEN' ? (
            <>
              <Button type="button" variant="secondary" onClick={() => void copyPublicLink()}>
                {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                {copied ? 'Link copied' : 'Copy public link'}
              </Button>
              <a
                href={publicPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg hover:bg-muted"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Preview
              </a>
            </>
          ) : null}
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
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <form onSubmit={onSave} className="mt-4 grid gap-4 rounded-[16px] border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-muted/30 px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-fg">
            <input
              type="checkbox"
              checked={job.isPublished}
              onChange={(event) => setJob({ ...job, isPublished: event.target.checked })}
              className="h-4 w-4 accent-brand"
            />
            Publish on company careers website
          </label>
          <span className="text-[12px] text-fg-muted">
            {job.isPublished
              ? job.status === 'OPEN'
                ? 'Visible on your public careers page.'
                : 'Set status to OPEN for it to appear on the public careers page.'
              : 'Hidden from the public website. Still accepts internal candidates.'}
          </span>
        </div>

        <label className="text-[12px] text-fg-secondary">
          Job title
          <input
            required
            value={job.title}
            onChange={(event) => setJob({ ...job, title: event.target.value })}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          />
        </label>

        <div>
          <span className="mb-1 block text-[12px] text-fg-secondary">Description (Rich Text)</span>
          <RichTextEditor
            value={job.description ?? ''}
            onChange={(html) => setJob({ ...job, description: html })}
            placeholder="Role summary, responsibilities, and qualifications…"
          />
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-[12px] text-fg-secondary">
            Status
            <select
              value={job.status}
              onChange={(event) => setJob({ ...job, status: event.target.value })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            >
              <option value="DRAFT">DRAFT</option>
              <option value="OPEN">OPEN</option>
              <option value="ON_HOLD">ON_HOLD</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </label>
          <label className="text-[12px] text-fg-secondary">
            Employment type
            <select
              value={job.employmentType}
              onChange={(event) => setJob({ ...job, employmentType: event.target.value })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            >
              <option value="FULL_TIME">FULL_TIME</option>
              <option value="CONTRACT">CONTRACT</option>
            </select>
          </label>
          <label className="text-[12px] text-fg-secondary">
            Remote type
            <select
              value={job.remoteType}
              onChange={(event) => setJob({ ...job, remoteType: event.target.value })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            >
              <option value="ONSITE">ONSITE</option>
              <option value="HYBRID">HYBRID</option>
              <option value="REMOTE">REMOTE</option>
            </select>
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-[12px] text-fg-secondary">
            Location
            <input
              placeholder="e.g. Buenos Aires / Remote LATAM"
              value={job.location ?? ''}
              onChange={(event) => setJob({ ...job, location: event.target.value || null })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            />
          </label>
          <label className="text-[12px] text-fg-secondary">
            Openings
            <input
              type="number"
              min={1}
              max={999}
              value={job.openings}
              onChange={(event) => setJob({ ...job, openings: Math.max(1, Number(event.target.value) || 1) })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            />
          </label>
          <label className="text-[12px] text-fg-secondary">
            Priority
            <select
              value={job.priority}
              onChange={(event) => setJob({ ...job, priority: event.target.value })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            >
              <option value="LOW">LOW</option>
              <option value="NORMAL">NORMAL</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </select>
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <label className="text-[12px] text-fg-secondary">
            Compensation min
            <input
              type="number"
              min={0}
              placeholder="e.g. 60000"
              value={job.compensationMin ?? ''}
              onChange={(event) =>
                setJob({
                  ...job,
                  compensationMin: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            />
          </label>
          <label className="text-[12px] text-fg-secondary">
            Compensation max
            <input
              type="number"
              min={0}
              placeholder="e.g. 90000"
              value={job.compensationMax ?? ''}
              onChange={(event) =>
                setJob({
                  ...job,
                  compensationMax: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            />
          </label>
          <label className="text-[12px] text-fg-secondary">
            Currency
            <select
              value={job.currency ?? 'USD'}
              onChange={(event) => setJob({ ...job, currency: event.target.value })}
              className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
            >
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="ARS">ARS</option>
              <option value="MXN">MXN</option>
              <option value="GBP">GBP</option>
            </select>
          </label>
          {hasCrm ? (
            <label className="text-[12px] text-fg-secondary">
              Client account
              <select
                value={job.accountId ?? ''}
                onChange={(event) => setJob({ ...job, accountId: event.target.value || null })}
                className="mt-1 h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
              >
                <option value="">Internal / No client</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <Button type="submit">Save job</Button>
          {savedNotice ? <span className="text-[13px] text-success">Saved.</span> : null}
        </div>
      </form>

      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-fg">
            Candidates ({submissions.length})
          </h2>
          <Link to="/recruiting/board" className="text-[12px] font-medium text-brand hover:underline">
            Open Kanban board →
          </Link>
        </div>

        {submissions.length === 0 ? (
          <p className="mt-3 text-[13px] text-fg-secondary">
            No candidates submitted to this job yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {submissions.map((sub) => (
              <li key={sub.id} className="flex items-center justify-between py-2.5 text-[13px]">
                <Link to={`/recruiting/candidates/${sub.candidateId}`} className="font-medium text-fg hover:text-brand">
                  {sub.candidateName}
                </Link>
                <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] uppercase text-fg-secondary">
                  {sub.stageKey}
                </span>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={onSubmitInternalCandidate} className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
          <select
            value={selectedCandidateId}
            onChange={(event) => setSelectedCandidateId(event.target.value)}
            className="h-9 min-w-[240px] rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          >
            <option value="">Select internal candidate to submit…</option>
            {availableCandidates.map((cand) => (
              <option key={cand.id} value={cand.id}>
                {cand.firstName} {cand.lastName} ({cand.email})
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={submittingCandidate || !selectedCandidateId}>
            {submittingCandidate ? 'Submitting…' : '+ Submit candidate'}
          </Button>
        </form>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <h2 className="text-[14px] font-semibold text-fg">Skill requirements</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {job.requirements.length === 0 ? (
            <p className="text-[13px] text-fg-secondary">No skill requirements added yet.</p>
          ) : (
            job.requirements.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-[12px]"
              >
                {item.name} · {item.priority}
                <button
                  type="button"
                  onClick={() => void api.removeJobRequirement(job.id, item.id).then(setJob)}
                  className="ml-1 text-danger"
                  aria-label={`Remove ${item.name}`}
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!skillName.trim()) {
              return;
            }
            setJob(await api.addJobRequirement(job.id, { name: skillName.trim() }));
            setSkillName('');
          }}
        >
          <input
            placeholder="Add required skill…"
            value={skillName}
            onChange={(event) => setSkillName(event.target.value)}
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <Button type="submit" variant="secondary">
            Add skill
          </Button>
        </form>
      </article>
    </div>
  );
}
