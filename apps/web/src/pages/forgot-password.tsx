import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.forgotPassword(email);
      setSubmitted(true);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to send reset link.');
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

        <h1 className="text-[22px] font-semibold text-fg">Reset your password</h1>

        {submitted ? (
          <div className="mt-4">
            <p className="rounded-[10px] border border-border bg-canvas px-3 py-3 text-[13px] text-fg-secondary">
              If an account exists for <span className="font-medium text-fg">{email}</span>, we sent a
              password reset link. The link expires in 1 hour.
            </p>
            <p className="mt-6 text-center text-[13px] text-fg-secondary">
              <Link to="/login" className="font-medium text-brand hover:underline">
                Back to sign in
              </Link>
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit}>
            <p className="mt-1 text-[13px] text-fg-secondary">
              Enter your email address and we will send you a link to set a new password.
            </p>

            <label className="mt-6 block text-[13px] font-medium text-fg">
              Email
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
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
              {submitting ? 'Sending link…' : 'Send reset link'}
            </Button>

            <p className="mt-4 text-center text-[13px] text-fg-secondary">
              <Link to="/login" className="font-medium text-brand hover:underline">
                Back to sign in
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
