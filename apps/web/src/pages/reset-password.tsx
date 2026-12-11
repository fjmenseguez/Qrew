import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) {
      setError('Reset token is missing. Request a new password reset link.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.resetPassword(token, password);
      navigate('/login?reset=1', { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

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

        <h1 className="text-[22px] font-semibold text-fg">Choose a new password</h1>
        <p className="mt-1 text-[13px] text-fg-secondary">
          Setting a new password signs you out of all existing sessions.
        </p>

        <label className="mt-6 block text-[13px] font-medium text-fg">
          New password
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

        <label className="mt-4 block text-[13px] font-medium text-fg">
          Confirm password
          <input
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            minLength={10}
            className="mt-1 h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
            required
          />
        </label>

        {error ? (
          <p className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>
        ) : null}

        <Button type="submit" className="mt-6 w-full" disabled={submitting || !token}>
          {submitting ? 'Updating password…' : 'Update password'}
        </Button>

        <p className="mt-4 text-center text-[13px] text-fg-secondary">
          <Link to="/forgot-password" className="font-medium text-brand hover:underline">
            Request a new reset link
          </Link>
        </p>
      </form>
    </div>
  );
}
