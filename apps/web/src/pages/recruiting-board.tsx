import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CandidateListItem, JobListItem, PipelineStageRecord, SubmissionRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { KanbanBoard } from '../components/kanban-board.js';

export function RecruitingBoardPage() {
  const navigate = useNavigate();
  const [stages, setStages] = useState<PipelineStageRecord[] | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [candidates, setCandidates] = useState<CandidateListItem[]>([]);
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [candidateId, setCandidateId] = useState('');
  const [jobId, setJobId] = useState('');

  async function load() {
    try {
      const [pipeline, items, candidatePage, jobPage] = await Promise.all([
        api.listPipeline(),
        api.listSubmissions(),
        api.listCandidates({ pageSize: '100' }),
        api.listJobs({ pageSize: '100' }),
      ]);
      setStages(pipeline);
      setSubmissions(items);
      setCandidates(candidatePage.data);
      setJobs(jobPage.data);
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
      await api.createSubmission({ candidateId, jobId });
      setCandidateId('');
      setJobId('');
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create submission.');
    }
  }

  function moveSubmission(card: SubmissionRecord, stageKey: string) {
    if (card.stageKey === stageKey) {
      return;
    }
    const previousStage = card.stageKey;
    setError(null);
    setSubmissions((rows) => rows.map((row) => (row.id === card.id ? { ...row, stageKey } : row)));
    void api
      .moveSubmission(card.id, stageKey)
      .then((updated) => {
        setSubmissions((rows) => rows.map((row) => (row.id === card.id ? updated : row)));
      })
      .catch((cause) => {
        setSubmissions((rows) =>
          rows.map((row) => (row.id === card.id ? { ...row, stageKey: previousStage } : row)),
        );
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to move submission.');
      });
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Pipeline</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Drag submissions between stages. Click a card for candidate and job detail.
          </p>
        </div>
      </div>
      <form onSubmit={onSubmit} className="mt-4 flex flex-wrap gap-2">
        <select
          required
          value={candidateId}
          onChange={(event) => setCandidateId(event.target.value)}
          className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
        >
          <option value="">Candidate</option>
          {candidates.map((row) => (
            <option key={row.id} value={row.id}>
              {row.firstName} {row.lastName}
            </option>
          ))}
        </select>
        <select
          required
          value={jobId}
          onChange={(event) => setJobId(event.target.value)}
          className="h-9 rounded-[10px] border border-border px-3 text-[13px]"
        >
          <option value="">Job</option>
          {jobs.map((row) => (
            <option key={row.id} value={row.id}>
              {row.title}
            </option>
          ))}
        </select>
        <Button type="submit">+ Add submission</Button>
      </form>
      {error ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-[13px] text-danger">{error}</p>
          <Button variant="ghost" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : null}
      <KanbanBoard
        aria-label="Recruiting pipeline"
        loading={stages === null}
        columns={(stages ?? []).map((stage) => ({
          key: stage.key,
          name: stage.name,
          rail: stage.rail,
          items: submissions.filter((item) => item.stageKey === stage.key),
        }))}
        getItemId={(item) => item.id}
        onMove={(item, toKey) => moveSubmission(item, toKey)}
        onActivate={(item) => navigate(`/recruiting/candidates/${item.candidateId}`)}
        empty={
          <div className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No submissions yet.</p>
            <p className="mt-1 text-[12px] text-fg-muted">
              Add a submission above to start moving candidates through this pipeline.
            </p>
          </div>
        }
        renderCard={(card) => (
          <>
            <p className="text-[13px] font-medium text-fg">{card.candidateName}</p>
            <p className="mt-1 text-[12px] text-fg-muted">{card.jobTitle}</p>
            <p className="mt-2 text-[12px] text-fg-muted">{card.updatedAt.slice(0, 10)}</p>
          </>
        )}
      />
    </div>
  );
}
