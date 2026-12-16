import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CandidateRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function CandidateDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [candidate, setCandidate] = useState<CandidateRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const [school, setSchool] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [resumeError, setResumeError] = useState<{ code?: string; message: string } | null>(null);

  async function load() {
    if (!id) {
      return;
    }
    try {
      setCandidate(await api.getCandidate(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load candidate.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!candidate) {
      return;
    }
    try {
      setCandidate(
        await api.updateCandidate(candidate.id, {
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          email: candidate.email,
          currentTitle: candidate.currentTitle,
          currentCompany: candidate.currentCompany,
          location: candidate.location,
          source: candidate.source,
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!candidate && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }

  if (!candidate) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/recruiting/candidates" className="text-[13px] text-fg-secondary">
        ← Candidates
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">
            {candidate.firstName} {candidate.lastName}
          </h1>
          <p className="mt-1 text-[13px] text-fg-secondary">{candidate.email}</p>
        </div>
        <Button
          variant="danger"
          onClick={async () => {
            await api.archiveCandidate(candidate.id);
            navigate('/recruiting/candidates');
          }}
        >
          Archive
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}

      <form
        onSubmit={onSaveProfile}
        className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2"
      >
        <h2 className="md:col-span-2 text-[14px] font-semibold">Profile</h2>
        {(['firstName', 'lastName', 'email', 'currentTitle', 'currentCompany', 'location', 'source'] as const).map(
          (field) => (
            <label key={field} className="text-[13px] font-medium">
              {field}
              <input
                value={candidate[field] ?? ''}
                onChange={(event) => setCandidate({ ...candidate, [field]: event.target.value })}
                className="mt-1 h-10 w-full rounded-[10px] border border-border px-3 text-[14px] font-normal"
              />
            </label>
          ),
        )}
        <div className="md:col-span-2">
          <Button type="submit">Save profile</Button>
        </div>
      </form>

      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <h2 className="text-[14px] font-semibold">Experience</h2>
        <ul className="mt-3 space-y-2 text-[13px]">
          {candidate.experiences.map((item) => (
            <li key={item.id} className="flex justify-between border-b border-border py-2">
              <span>
                {item.title} · {item.company}
              </span>
              <button
                type="button"
                className="text-danger"
                onClick={async () => setCandidate(await api.removeExperience(candidate.id, item.id))}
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
            setCandidate(await api.addExperience(candidate.id, { company, title }));
            setCompany('');
            setTitle('');
          }}
        >
          <input
            required
            placeholder="Company"
            value={company}
            onChange={(event) => setCompany(event.target.value)}
            className="h-9 flex-1 rounded-[10px] border border-border px-3 text-[13px]"
          />
          <input
            required
            placeholder="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="h-9 flex-1 rounded-[10px] border border-border px-3 text-[13px]"
          />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <h2 className="text-[14px] font-semibold">Education</h2>
        <ul className="mt-3 space-y-2 text-[13px]">
          {candidate.education.map((item) => (
            <li key={item.id} className="flex justify-between border-b border-border py-2">
              <span>
                {item.school}
                {item.degree ? ` · ${item.degree}` : ''}
              </span>
              <button
                type="button"
                className="text-danger"
                onClick={async () => setCandidate(await api.removeEducation(candidate.id, item.id))}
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
            setCandidate(await api.addEducation(candidate.id, { school }));
            setSchool('');
          }}
        >
          <input
            required
            placeholder="School"
            value={school}
            onChange={(event) => setSchool(event.target.value)}
            className="h-9 flex-1 rounded-[10px] border border-border px-3 text-[13px]"
          />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <h2 className="text-[14px] font-semibold">Skills</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {candidate.skills.map((item) => (
            <span key={item.id} className="rounded-full bg-brand-soft px-3 py-1 text-[12px] text-brand">
              {item.name}
              <button
                type="button"
                className="ml-2 text-danger"
                onClick={async () => setCandidate(await api.removeCandidateSkill(candidate.id, item.id))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            setCandidate(await api.addCandidateSkill(candidate.id, { name: skillName }));
            setSkillName('');
          }}
        >
          <input
            required
            placeholder="Skill name"
            value={skillName}
            onChange={(event) => setSkillName(event.target.value)}
            className="h-9 flex-1 rounded-[10px] border border-border px-3 text-[13px]"
          />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
        <h2 className="text-[14px] font-semibold">Resumes</h2>
        <ul className="mt-3 space-y-2 text-[13px]">
          {candidate.resumes.length === 0 ? (
            <li className="py-2 text-fg-secondary">No resumes yet. Upload a PDF or DOCX, or paste the text below.</li>
          ) : null}
          {candidate.resumes.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
              <div>
                {item.fileName}
                {item.isPrimary ? ' · primary' : ''}
                {item.textContent ? <p className="mt-1 text-fg-secondary">{item.textContent}</p> : null}
              </div>
              <div className="flex items-center gap-3">
                {item.hasFile ? (
                  <a
                    className="text-[13px] font-medium text-brand hover:underline"
                    href={api.resumeFileUrl(candidate.id, item.id)}
                    download
                  >
                    {item.sizeBytes ? `Download · ${Math.max(1, Math.round(item.sizeBytes / 1024))} KB` : 'Download'}
                  </a>
                ) : null}
                <button
                  type="button"
                  className="text-[13px] text-danger hover:underline"
                  onClick={async () => {
                    setResumeError(null);
                    try {
                      setCandidate(await api.deleteResume(candidate.id, item.id));
                    } catch (cause) {
                      setResumeError(
                        cause instanceof ApiClientError
                          ? { code: cause.code, message: cause.message }
                          : { message: 'Unable to delete resume.' },
                      );
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
        {resumeError?.code === 'STORAGE_NOT_CONFIGURED' ? (
          <p role="alert" className="mt-3 rounded-[10px] border border-border bg-muted px-3 py-2 text-[13px] text-fg">
            File storage is not configured.{' '}
            <Link className="font-medium text-brand hover:underline" to="/settings">
              Set it up in Settings
            </Link>{' '}
            to upload original files.
          </p>
        ) : resumeError ? (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {resumeError.message}
          </p>
        ) : null}
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!resumeFile) {
              return;
            }
            setUploading(true);
            setResumeError(null);
            try {
              setCandidate(await api.uploadResumeFile(candidate.id, resumeFile, candidate.resumes.length === 0));
              setResumeFile(null);
            } catch (cause) {
              setResumeError(
                cause instanceof ApiClientError
                  ? { code: cause.code, message: cause.message }
                  : { message: 'Upload failed.' },
              );
            } finally {
              setUploading(false);
            }
          }}
        >
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="text-[13px] text-fg-secondary"
            onChange={(event) => setResumeFile(event.target.files?.[0] ?? null)}
          />
          <Button type="submit" variant="secondary" disabled={!resumeFile || uploading}>
            {uploading ? 'Uploading…' : 'Upload resume'}
          </Button>
        </form>
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            setCandidate(
              await api.addResume(candidate.id, {
                fileName: 'resume.txt',
                mimeType: 'text/plain',
                textContent: resumeText,
                isPrimary: candidate.resumes.length === 0,
              }),
            );
            setResumeText('');
          }}
        >
          <textarea
            required
            placeholder="Paste resume text"
            value={resumeText}
            onChange={(event) => setResumeText(event.target.value)}
            className="min-h-24 rounded-[10px] border border-border px-3 py-2 text-[14px]"
          />
          <Button type="submit" variant="secondary" className="w-fit">
            Add resume
          </Button>
        </form>
      </article>
    </div>
  );
}
