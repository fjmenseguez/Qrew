import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '@qrew/api-client';
import type { InvitationPreview } from '@qrew/types';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function AcceptInvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useSession();
  const token = params.get('token') ?? '';

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : 'Invitation token is missing.',
  );

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    void api
      .previewInvitation(token)
      .then((data) => {
        if (!cancelled) {
          setPreview(data);
          setError(null);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(
            cause instanceof ApiClientError
              ? cause.message
              : 'Invitation is invalid or expired.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setError(null);
    try {
      const next = await api.acceptInvitation(token, name, password);
      setSession(next);
      navigate('/', { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to accept invitation.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md rounded-[16px] border border-border bg-surface p-8">
        <div className="mb-6 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-brand text-[11px] font-bold text-on-brand">
            Q
          </span>
          <span className="text-[13px] font-semibold tracking-[0.14em] text-nav">DISTILLERY</span>
          <span className="text-[13px] font-semibold tracking-[0.16em] text-brand">QREW</span>
        </div>

        <h1 className="text-[22px] font-semibold text-fg">Accept invitation</h1>

        {loading ? (
          <div className="mt-4 h-24 animate-pulse rounded-[10px] bg-canvas" />
        ) : preview ? (
          <form onSubmit={onSubmit}>
            <p className="mt-1 text-[13px] text-fg-secondary">
              You have been invited to join{' '}
              <span className="font-medium text-fg">{preview.organizationName}</span> as{' '}
              <span className="font-medium text-fg">{preview.roleName}</span>.
            </p>

            <div className="mt-4 rounded-[10px] border border-border bg-canvas px-3 py-2 text-[13px] text-fg-secondary">
              Email: <span className="font-medium text-fg">{preview.email}</span>
            </div>

            <label className="mt-4 block text-[13px] font-medium text-fg">
              Full name
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                required
              />
            </label>

            <label className="mt-4 block text-[13px] font-medium text-fg">
              Password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={10}
                placeholder="At least 10 characters"
                className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
                required
              />
            </label>

            {error ? (
              <p className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">
                {error}
              </p>
            ) : null}

            <Button type="submit" className="mt-6 w-full" disabled={submitting}>
              {submitting ? 'Joining organization…' : `Join ${preview.organizationName}`}
            </Button>
          </form>
        ) : (
          <div className="mt-4">
            <p className="rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">
              {error ?? 'Invitation is invalid or expired.'}
            </p>
            <p className="mt-6 text-center text-[13px] text-fg-secondary">
              <Link to="/login" className="font-medium text-brand hover:underline">
                Back to sign in
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
