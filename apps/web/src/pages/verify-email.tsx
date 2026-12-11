import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { session, refresh } = useSession();
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState<'verifying' | 'verified' | 'error'>(
    token ? 'verifying' : 'error',
  );
  const [error, setError] = useState<string | null>(
    token ? null : 'Verification token is missing.',
  );

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    void api
      .verifyEmail(token)
      .then(async () => {
        if (cancelled) return;
        setStatus('verified');
        if (session) {
          await refresh().catch(() => undefined);
        }
      })
      .catch((cause) => {
        if (cancelled) return;
        setStatus('error');
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to verify email.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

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

        <h1 className="text-[22px] font-semibold text-fg">Email verification</h1>

        {status === 'verifying' ? (
          <p className="mt-3 text-[13px] text-fg-secondary">Verifying your email address…</p>
        ) : null}

        {status === 'verified' ? (
          <div className="mt-4">
            <p className="rounded-[10px] border border-border bg-canvas px-3 py-3 text-[13px] text-fg">
              Your email address is verified.
            </p>
            <p className="mt-6 text-center text-[13px]">
              <Link
                to={session ? '/' : '/login'}
                className="font-medium text-brand hover:underline"
              >
                {session ? 'Go to dashboard' : 'Continue to sign in'}
              </Link>
            </p>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="mt-4">
            <p className="rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">
              {error ?? 'Verification link is invalid or expired.'}
            </p>
            <p className="mt-6 text-center text-[13px] text-fg-secondary">
              <Link to={session ? '/' : '/login'} className="font-medium text-brand hover:underline">
                {session ? 'Return to dashboard' : 'Back to sign in'}
              </Link>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
