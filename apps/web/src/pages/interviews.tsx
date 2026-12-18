import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import type {
  InterviewRecord,
  InterviewTemplateRecord,
  SubmissionRecord,
} from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

const statusClass: Record<string, string> = {
  SCHEDULED: 'text-info',
  COMPLETED: 'text-success',
  CANCELLED: 'text-fg-muted',
  NO_SHOW: 'text-danger',
};

function toLocalInput(iso: string) {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function InterviewsPage() {
  const [rows, setRows] = useState<InterviewRecord[] | null>(null);
  const [templates, setTemplates] = useState<InterviewTemplateRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [form, setForm] = useState({
    submissionId: '',
    templateId: '',
    scheduledAt: '',
    meetingUrl: '',
  });
  const [feedback, setFeedback] = useState({
    strengths: '',
    weaknesses: '',
    notes: '',
    recommendation: 'YES',
  });

  async function load() {
    try {
      const [interviews, nextTemplates, nextSubmissions] = await Promise.all([
        api.listInterviews(),
        api.listInterviewTemplates(),
        api.listSubmissions(),
      ]);
      setRows(interviews);
      setTemplates(nextTemplates);
      setSubmissions(nextSubmissions);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load interviews.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createInterview({
        submissionId: form.submissionId,
        templateId: form.templateId || undefined,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        meetingUrl: form.meetingUrl || undefined,
      });
      setCreating(false);
      setForm({ submissionId: '', templateId: '', scheduledAt: '', meetingUrl: '' });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to schedule interview.');
    }
  }

  async function onFeedback(event: FormEvent) {
    event.preventDefault();
    if (!feedbackFor) {
      return;
    }
    try {
      await api.addInterviewFeedback(feedbackFor, feedback);
      setFeedbackFor(null);
      setFeedback({ strengths: '', weaknesses: '', notes: '', recommendation: 'YES' });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save feedback.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Interviews</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Schedule interviews, capture scorecards, and complete them.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Schedule interview</Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form
          onSubmit={onCreate}
          className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2"
        >
          <select
            required
            value={form.submissionId}
            onChange={(event) => setForm((current) => ({ ...current, submissionId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="">Submission</option>
            {submissions.map((row) => (
              <option key={row.id} value={row.id}>
                {row.candidateName} · {row.jobTitle}
              </option>
            ))}
          </select>
          <select
            value={form.templateId}
            onChange={(event) => setForm((current) => ({ ...current, templateId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="">Template (optional)</option>
            {templates.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
          <input
            required
            type="datetime-local"
            value={form.scheduledAt}
            onChange={(event) => setForm((current) => ({ ...current, scheduledAt: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Meeting URL"
            value={form.meetingUrl}
            onChange={(event) => setForm((current) => ({ ...current, meetingUrl: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit">Schedule</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {feedbackFor ? (
        <form onSubmit={onFeedback} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5">
          <p className="text-[14px] font-semibold">Scorecard</p>
          <textarea
            placeholder="Strengths"
            value={feedback.strengths}
            onChange={(event) => setFeedback((current) => ({ ...current, strengths: event.target.value }))}
            className="min-h-16 rounded-[10px] border border-border px-3 py-2 text-[14px]"
          />
          <textarea
            placeholder="Weaknesses"
            value={feedback.weaknesses}
            onChange={(event) => setFeedback((current) => ({ ...current, weaknesses: event.target.value }))}
            className="min-h-16 rounded-[10px] border border-border px-3 py-2 text-[14px]"
          />
          <textarea
            placeholder="Notes"
            value={feedback.notes}
            onChange={(event) => setFeedback((current) => ({ ...current, notes: event.target.value }))}
            className="min-h-16 rounded-[10px] border border-border px-3 py-2 text-[14px]"
          />
          <select
            value={feedback.recommendation}
            onChange={(event) =>
              setFeedback((current) => ({ ...current, recommendation: event.target.value }))
            }
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="STRONG_YES">Strong yes</option>
            <option value="YES">Yes</option>
            <option value="NEUTRAL">Neutral</option>
            <option value="NO">No</option>
            <option value="STRONG_NO">Strong no</option>
          </select>
          <div className="flex gap-2">
            <Button type="submit">Save feedback</Button>
            <Button variant="ghost" onClick={() => setFeedbackFor(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Upcoming and recent {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No interviews scheduled.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Schedule interview
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Candidate</th>
                <th className="px-5 py-2">Job</th>
                <th className="px-5 py-2">When</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3 font-medium">{row.candidateName}</td>
                  <td className="px-5 py-3 text-fg-secondary">{row.jobTitle}</td>
                  <td className="px-5 py-3 text-fg-muted">{toLocalInput(row.scheduledAt).replace('T', ' ')}</td>
                  <td className={`px-5 py-3 font-medium ${statusClass[row.status] ?? 'text-fg'}`}>
                    {row.status}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {row.status === 'SCHEDULED' ? (
                      <div className="flex justify-end gap-2">
                        <Button variant="secondary" onClick={() => setFeedbackFor(row.id)}>
                          Feedback
                        </Button>
                        <Button
                          onClick={() =>
                            void api.completeInterview(row.id).then(load).catch((cause) => {
                              setError(
                                cause instanceof ApiClientError
                                  ? cause.message
                                  : 'Unable to complete interview.',
                              );
                            })
                          }
                        >
                          Complete
                        </Button>
                      </div>
                    ) : row.feedback[0] ? (
                      <span className="text-fg-muted">{row.feedback[0].recommendation}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
