import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { TalentRecord } from '@qrew/types';
import { FEATURE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function TalentPersonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useSession();
  const features = session?.features ?? [];
  const canSkills = features.includes(FEATURE_KEYS.TALENT_SKILLS);
  const canAssess = features.includes(FEATURE_KEYS.TALENT_ASSESSMENTS);
  const canCareer = features.includes(FEATURE_KEYS.TALENT_CAREER);
  const canPerformance = features.includes(FEATURE_KEYS.TALENT_PERFORMANCE);
  const [person, setPerson] = useState<TalentRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');
  const [certName, setCertName] = useState('');
  const [goalTitle, setGoalTitle] = useState('');

  async function load() {
    if (!id) {
      return;
    }
    try {
      setPerson(await api.getTalent(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load profile.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!person) {
      return;
    }
    try {
      setPerson(await api.updateTalent(person.id, person));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!person && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!person) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/talent/people" className="text-[13px] text-fg-secondary">
        ← People
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">
            {person.firstName} {person.lastName}
          </h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            {person.jobTitle ?? 'No title'} · {person.status}
          </p>
        </div>
        <Button
          variant="danger"
          onClick={() => void api.archiveTalent(person.id).then(() => navigate('/talent/people'))}
        >
          Archive
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={person.email}
          onChange={(event) => setPerson({ ...person, email: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Job title"
          value={person.jobTitle ?? ''}
          onChange={(event) => setPerson({ ...person, jobTitle: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Department"
          value={person.department ?? ''}
          onChange={(event) => setPerson({ ...person, department: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Seniority"
          value={person.seniority ?? ''}
          onChange={(event) => setPerson({ ...person, seniority: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Location"
          value={person.location ?? ''}
          onChange={(event) => setPerson({ ...person, location: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <select
          value={person.status}
          onChange={(event) => setPerson({ ...person, status: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="ACTIVE">ACTIVE</option>
          <option value="BENCH">BENCH</option>
          <option value="LEAVE">LEAVE</option>
          <option value="TERMINATED">TERMINATED</option>
        </select>
        <select
          value={person.employmentType}
          onChange={(event) => setPerson({ ...person, employmentType: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        >
          <option value="FULL_TIME">Full time</option>
          <option value="CONTRACT">Contract</option>
        </select>
        <input
          type="date"
          value={person.hireDate ?? ''}
          onChange={(event) => setPerson({ ...person, hireDate: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <textarea
          placeholder="Notes"
          value={person.notes ?? ''}
          onChange={(event) => setPerson({ ...person, notes: event.target.value })}
          className="min-h-20 rounded-[10px] border border-border px-3 py-2 text-[14px] md:col-span-2"
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>

      {canSkills ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Skills</div>
          <form
            className="flex gap-2 px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .addTalentSkill(person.id, { name: skillName, level: 'INTERMEDIATE' })
                .then(setPerson)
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
          {person.skills.length === 0 ? (
            <p className="px-5 pb-5 text-[13px] text-fg-secondary">No skills yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {person.skills.map((skill) => (
                <li key={skill.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-[13px] font-medium">{skill.name}</p>
                    <p className="text-[12px] text-fg-muted">
                      {skill.level}
                      {skill.years != null ? ` · ${skill.years}y` : ''}
                      {skill.verified ? ' · verified' : ''}
                      {skill.latestAssessment?.finalScore
                        ? ` · score ${skill.latestAssessment.finalScore}`
                        : ''}
                    </p>
                    {canAssess ? (
                      <button
                        type="button"
                        className="mt-1 text-[12px] text-brand"
                        onClick={() => {
                          const selfScore = window.prompt('Self score (1-5)');
                          if (!selfScore) {
                            return;
                          }
                          void api
                            .addTalentAssessment(person.id, skill.id, { selfScore: Number(selfScore) })
                            .then(setPerson)
                            .catch((cause) => {
                              setError(
                                cause instanceof ApiClientError ? cause.message : 'Unable to add assessment.',
                              );
                            });
                        }}
                      >
                        Add assessment
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="text-[13px] text-danger"
                    onClick={() => void api.removeTalentSkill(person.id, skill.id).then(setPerson)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}

      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Certifications</div>
        <form
          className="flex gap-2 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            void api
              .addCertification(person.id, { name: certName })
              .then(setPerson)
              .then(() => setCertName(''))
              .catch((cause) => {
                setError(cause instanceof ApiClientError ? cause.message : 'Unable to add certification.');
              });
          }}
        >
          <input
            required
            placeholder="Certification name"
            value={certName}
            onChange={(event) => setCertName(event.target.value)}
            className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit">Add</Button>
        </form>
        {person.certifications.length === 0 ? (
          <p className="px-5 pb-5 text-[13px] text-fg-secondary">No certifications yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {person.certifications.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-[13px] font-medium">{row.name}</p>
                  <p className="text-[12px] text-fg-muted">
                    {row.issuer ?? 'No issuer'}
                    {row.expiresAt ? ` · expires ${row.expiresAt}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-[13px] text-danger"
                  onClick={() => void api.archiveCertification(person.id, row.id).then(setPerson)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      {canCareer ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Career</div>
          <form
            className="flex gap-2 px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .addCareerGoal(person.id, { title: goalTitle })
                .then(setPerson)
                .then(() => setGoalTitle(''))
                .catch((cause) => {
                  setError(cause instanceof ApiClientError ? cause.message : 'Unable to add goal.');
                });
            }}
          >
            <input
              required
              placeholder="Development goal"
              value={goalTitle}
              onChange={(event) => setGoalTitle(event.target.value)}
              className="h-10 flex-1 rounded-[10px] border border-border px-3 text-[14px]"
            />
            <Button type="submit">Add</Button>
          </form>
          {person.careerGoals.length === 0 ? (
            <p className="px-5 pb-5 text-[13px] text-fg-secondary">No career goals yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {person.careerGoals.map((row) => (
                <li key={row.id} className="px-5 py-3">
                  <p className="text-[13px] font-medium">{row.title}</p>
                  <p className="text-[12px] text-fg-muted">{row.status}</p>
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}

      {canPerformance && person.reviews.length > 0 ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface">
          <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Performance</div>
          <ul className="divide-y divide-border">
            {person.reviews.map((row) => (
              <li key={row.id} className="px-5 py-3">
                <Link to={`/talent/cycles/${row.cycleId}`} className="text-[13px] font-medium">
                  {row.cycleName}
                </Link>
                <p className="text-[12px] text-fg-muted">{row.status}</p>
              </li>
            ))}
          </ul>
        </article>
      ) : null}
    </div>
  );
}
