import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PublicCareersJob, PublicCareersResponse } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { sanitizeHtml } from '../components/rich-text-editor.js';
import { api } from '../lib/api.js';

export function PublicCareersPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<PublicCareersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) {
      return;
    }
    api
      .getPublicCareers(slug)
      .then(setData)
      .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Careers page not found.'));
  }, [slug]);

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 text-fg">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-2 text-[13px] font-semibold tracking-[0.14em] text-brand">
          <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-brand text-[11px] font-bold text-on-brand">
            Q
          </span>
          {data?.organization.name ?? 'CAREERS'}
        </div>

        <h1 className="mt-6 text-[26px] font-semibold text-fg">Open positions</h1>
        <p className="mt-1 text-[14px] text-fg-secondary">
          Explore current opportunities and apply directly.
        </p>

        {error ? (
          <p className="mt-6 rounded-[16px] border border-border bg-surface p-6 text-[13px] text-danger">
            {error}
          </p>
        ) : !data ? (
          <div className="mt-6 h-32 animate-pulse rounded-[16px] border border-border bg-surface" />
        ) : data.jobs.length === 0 ? (
          <div className="mt-6 rounded-[16px] border border-border bg-surface p-8 text-center text-[13px] text-fg-secondary">
            No open positions published right now.
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {data.jobs.map((job) => (
              <Link
                key={job.id}
                to={`/careers/${data.organization.slug}/jobs/${job.id}`}
                className="block rounded-[16px] border border-border bg-surface p-5 transition-colors hover:border-brand"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[16px] font-semibold text-fg">{job.title}</h2>
                  <span className="text-[12px] font-medium text-brand">View & apply →</span>
                </div>
                <p className="mt-1 text-[13px] text-fg-secondary">
                  {job.employmentType} · {job.remoteType}
                  {job.location ? ` · ${job.location}` : ''}
                  {job.compensationMin || job.compensationMax
                    ? ` · ${job.currency ?? 'USD'} ${job.compensationMin?.toLocaleString() ?? ''}${
                        job.compensationMax ? `–${job.compensationMax.toLocaleString()}` : ''
                      }`
                    : ''}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PublicJobDetailPage() {
  const { slug, jobId } = useParams<{ slug: string; jobId: string }>();
  const [orgName, setOrgName] = useState('');
  const [job, setJob] = useState<PublicCareersJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    linkedinUrl: '',
    notes: '',
  });

  useEffect(() => {
    if (!slug || !jobId) {
      return;
    }
    api
      .getPublicJob(slug, jobId)
      .then((res) => {
        setOrgName(res.organization.name);
        setJob(res.job);
      })
      .catch((cause) => setError(cause instanceof ApiClientError ? cause.message : 'Position not found.'));
  }, [slug, jobId]);

  async function onApply(event: FormEvent) {
    event.preventDefault();
    if (!slug || !jobId) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.applyPublicJob(slug, jobId, form);
      setApplied(true);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 text-fg">
      <div className="mx-auto max-w-3xl">
        <Link to={`/careers/${slug ?? ''}`} className="text-[13px] text-fg-secondary hover:text-fg">
          ← All openings at {orgName || slug}
        </Link>

        {error && !job ? (
          <p className="mt-6 rounded-[16px] border border-border bg-surface p-6 text-[13px] text-danger">
            {error}
          </p>
        ) : !job ? (
          <div className="mt-6 h-40 animate-pulse rounded-[16px] border border-border bg-surface" />
        ) : (
          <>
            <article className="mt-4 rounded-[16px] border border-border bg-surface p-6">
              <h1 className="text-[24px] font-semibold text-fg">{job.title}</h1>
              <p className="mt-1 text-[13px] text-fg-secondary">
                {job.employmentType} · {job.remoteType}
                {job.location ? ` · ${job.location}` : ''}
                {job.compensationMin || job.compensationMax
                  ? ` · ${job.currency ?? 'USD'} ${job.compensationMin?.toLocaleString() ?? ''}${
                      job.compensationMax ? `–${job.compensationMax.toLocaleString()}` : ''
                    }`
                  : ''}
              </p>

              {job.requirements.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {job.requirements.map((req) => (
                    <span
                      key={req.name}
                      className="rounded-full border border-border px-3 py-1 text-[12px] text-fg-secondary"
                    >
                      {req.name}
                    </span>
                  ))}
                </div>
              ) : null}

              {job.description ? (
                <div
                  className="mt-5 text-[14px] leading-relaxed text-fg [&_h3]:mt-4 [&_h3]:text-[15px] [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5"
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(job.description) }}
                />
              ) : null}
            </article>

            <article className="mt-4 rounded-[16px] border border-border bg-surface p-6">
              <h2 className="text-[16px] font-semibold text-fg">Apply for this position</h2>
              {applied ? (
                <p className="mt-3 text-[14px] text-success">
                  Application received! Our recruiting team will review your profile and get in touch.
                </p>
              ) : (
                <form onSubmit={onApply} className="mt-4 grid gap-3 md:grid-cols-2">
                  <input
                    required
                    placeholder="First name"
                    value={form.firstName}
                    onChange={(event) => setForm({ ...form, firstName: event.target.value })}
                    className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                  />
                  <input
                    required
                    placeholder="Last name"
                    value={form.lastName}
                    onChange={(event) => setForm({ ...form, lastName: event.target.value })}
                    className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                  />
                  <input
                    placeholder="Phone (optional)"
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                    className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                  />
                  <input
                    placeholder="LinkedIn or portfolio URL (optional)"
                    value={form.linkedinUrl}
                    onChange={(event) => setForm({ ...form, linkedinUrl: event.target.value })}
                    className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg md:col-span-2"
                  />
                  <textarea
                    placeholder="Short note or cover letter (optional)"
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                    className="min-h-24 rounded-[10px] border border-border bg-surface px-3 py-2 text-[14px] text-fg md:col-span-2"
                  />
                  {error ? <p className="text-[13px] text-danger md:col-span-2">{error}</p> : null}
                  <Button type="submit" disabled={submitting} className="w-fit">
                    {submitting ? 'Submitting…' : 'Submit application'}
                  </Button>
                </form>
              )}
            </article>
          </>
        )}
      </div>
    </div>
  );
}
