import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TalentListItem } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

const statusTone: Record<string, string> = {
  ACTIVE: 'text-success',
  BENCH: 'text-info',
  LEAVE: 'text-purple',
  TERMINATED: 'text-fg-muted',
};

export function TalentPeoplePage() {
  const [rows, setRows] = useState<TalentListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', jobTitle: '', department: '' });

  async function load() {
    try {
      const result = await api.listTalent({ q: q || undefined });
      setRows(result.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load people.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createTalent(form);
      setForm({ firstName: '', lastName: '', email: '', jobTitle: '', department: '' });
      setCreating(false);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create profile.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">People</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Internal employees and contractors.</p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add person</Button>
      </div>
      <div className="mt-4 flex gap-2">
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search people…"
          className="h-9 w-64 rounded-[10px] border border-border px-3 text-[13px]"
        />
        <Button variant="secondary" onClick={() => void load()}>
          Apply
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
          <input
            required
            placeholder="First name"
            value={form.firstName}
            onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            placeholder="Last name"
            value={form.lastName}
            onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Job title"
            value={form.jobTitle}
            onChange={(event) => setForm((current) => ({ ...current, jobTitle: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Department"
            value={form.department}
            onChange={(event) => setForm((current) => ({ ...current, department: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px] md:col-span-2"
          />
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit">Create</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          All people {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <div className="h-24 animate-pulse bg-muted" />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No talent profiles yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add person
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Name</th>
                <th className="px-5 py-2">Title</th>
                <th className="px-5 py-2">Department</th>
                <th className="px-5 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/talent/people/${row.id}`} className="font-medium">
                      {row.firstName} {row.lastName}
                    </Link>
                    <p className="text-[12px] text-fg-muted">{row.email}</p>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{row.jobTitle ?? '—'}</td>
                  <td className="px-5 py-3 text-fg-secondary">{row.department ?? '—'}</td>
                  <td className={`px-5 py-3 ${statusTone[row.status] ?? 'text-fg-muted'}`}>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
