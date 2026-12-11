import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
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

function toSlugPreview(value: string) {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'workspace'
  );
}

export function RegisterPage() {
  const { session, setSession, loading } = useSession();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      const next = await api.register({
        name,
        email,
        password,
        organizationName,
        ...(slugTouched && slug.trim() ? { slug: slug.trim() } : {}),
      });
      setSession(next);
      navigate('/', { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  }

  const ssoEnabled = providers.google || providers.microsoft;
  const displayedSlug = slugTouched ? slug : toSlugPreview(organizationName);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8">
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
        <h1 className="text-[22px] font-semibold text-fg">Create your workspace</h1>
        <p className="mt-1 text-[13px] text-fg-secondary">
          Start with your own isolated organization. You can invite teammates and configure modules after
          signing up.
        </p>

        {ssoEnabled ? (
          <div className="mt-6 grid gap-2">
            {providers.google ? (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  window.location.href = api.oauthStartPath('google');
                }}
              >
                Continue with Google
              </Button>
            ) : null}
            {providers.microsoft ? (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  window.location.href = api.oauthStartPath('microsoft');
                }}
              >
                Continue with Microsoft
              </Button>
            ) : null}
            <div className="relative my-2 text-center">
              <span className="absolute inset-x-0 top-1/2 border-t border-border" />
              <span className="relative bg-surface px-2 text-[12px] text-fg-muted">
                or register with email
              </span>
            </div>
          </div>
        ) : null}

        <label className="mt-4 block text-[13px] font-medium text-fg">
          Full name
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ada Lovelace"
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            required
          />
        </label>

        <label className="mt-4 block text-[13px] font-medium text-fg">
          Work email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="ada@company.com"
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
            placeholder="At least 10 characters"
            minLength={10}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            required
          />
        </label>

        <label className="mt-4 block text-[13px] font-medium text-fg">
          Organization name
          <input
            type="text"
            value={organizationName}
            onChange={(event) => setOrganizationName(event.target.value)}
            placeholder="Analytical Labs"
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            required
          />
        </label>

        <label className="mt-4 block text-[13px] font-medium text-fg">
          Workspace slug
          <input
            type="text"
            value={displayedSlug}
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.target.value.toLowerCase());
            }}
            placeholder="analytical-labs"
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          />
          <span className="mt-1 block text-[12px] font-normal text-fg-muted">
            Lowercase letters, numbers, and hyphens.
          </span>
        </label>

        {error ? (
          <p className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>
        ) : null}

        <Button type="submit" className="mt-6 w-full" disabled={submitting}>
          {submitting ? 'Creating workspace…' : 'Create workspace'}
        </Button>

        <p className="mt-4 text-center text-[13px] text-fg-secondary">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
