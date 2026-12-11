import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '@qrew/api-client';
import type { AuthProviderStatus } from '@qrew/types';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const DEFAULT_PROVIDERS: AuthProviderStatus = {
  password: true,
  google: false,
  microsoft: false,
};

export function LoginPage() {
  const { session, setSession, loading } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('alice@acme.test');
  const [password, setPassword] = useState('QrewAdmin123!');
  const [error, setError] = useState<string | null>(params.get('error'));
  const resetDone = params.get('reset') === '1';
  const [submitting, setSubmitting] = useState(false);
  const [providers, setProviders] = useState<AuthProviderStatus>(DEFAULT_PROVIDERS);

  useEffect(() => {
    void api
      .providers()
      .then(setProviders)
      .catch(() => undefined);
  }, []);

  if (!loading && session) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const next = await api.login(email, password);
      setSession(next);
      navigate('/', { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  const ssoEnabled = providers.google || providers.microsoft;

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-[16px] border border-border bg-surface p-8"
      >
        <div className="mb-6 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-brand text-[11px] font-bold text-on-brand">
            Q
          </span>
          <span className="text-[13px] font-semibold tracking-[0.14em] text-nav">DISTILLERY</span>
          <span className="text-[13px] font-semibold tracking-[0.16em] text-brand">QREW</span>
        </div>
        <h1 className="text-[22px] font-semibold text-fg">Sign in</h1>
        <p className="mt-1 text-[13px] text-fg-secondary">
          Sign in with Google, Microsoft, or email and password. Seed: alice@acme.test /
          QrewAdmin123!
        </p>

        <div className="mt-6 grid gap-2">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              window.location.href = api.oauthStartPath('google');
            }}
          >
            Continue with Google
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              window.location.href = api.oauthStartPath('microsoft');
            }}
          >
            Continue with Microsoft
          </Button>
          {!ssoEnabled ? (
            <p className="text-[12px] text-fg-muted">
              Add Google and Microsoft client credentials in the environment file to enable SSO.
            </p>
          ) : null}
          <div className="relative my-2 text-center">
            <span className="absolute inset-x-0 top-1/2 border-t border-border" />
            <span className="relative bg-surface px-2 text-[12px] text-fg-muted">
              or continue with email
            </span>
          </div>
        </div>

        <label className="mt-4 block text-[13px] font-medium text-fg">
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            required
          />
        </label>
        <label className="mt-4 block text-[13px] font-medium text-fg">
          <span className="flex items-center justify-between">
            <span>Password</span>
            <Link to="/forgot-password" className="text-[12px] font-medium text-brand hover:underline">
              Forgot password?
            </Link>
          </span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            required
          />
        </label>

        {resetDone ? (
          <p className="mt-4 rounded-[10px] border border-border bg-canvas px-3 py-2 text-[13px] text-fg">
            Your password has been updated. Sign in with your new password.
          </p>
        ) : null}

        {error ? (
          <p className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>
        ) : null}

        <Button type="submit" className="mt-6 w-full" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>

        <p className="mt-4 text-center text-[13px] text-fg-secondary">
          New to Qrew?{' '}
          <Link to="/register" className="font-medium text-brand hover:underline">
            Create a workspace
          </Link>
        </p>
      </form>
    </div>
  );
}
