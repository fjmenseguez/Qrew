import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { AccountRecord, DeliveryProjectListItem } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';

export function DeliveryProjectsPage() {
  const [rows, setRows] = useState<DeliveryProjectListItem[] | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [form, setForm] = useState({ name: '', accountId: '', billingModel: 'TIME_AND_MATERIAL', startDate: '' });

  async function load() {
    try {
      const [projRes, accRes] = await Promise.all([
        api.listDeliveryProjects({ q: q || undefined }),
        api.listAccounts().catch(() => ({ data: [] as AccountRecord[] })),
      ]);
      setRows(projRes.data);
      setAccounts(accRes.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load projects.');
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
      await api.createDeliveryProject({
        name: form.name,
        accountId: form.accountId || undefined,
        billingModel: form.billingModel,
        status: 'ACTIVE',
        startDate: form.startDate || undefined,
      });
      setForm({ name: '', accountId: '', billingModel: 'TIME_AND_MATERIAL', startDate: '' });
      setCreating(false);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create project.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Projects</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Engagements, teams, milestones, and health — with or without Staffing.</p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add project</Button>
      </div>
      <div className="mt-4 flex gap-2">
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search projects…"
          className="h-9 w-64 rounded-[10px] border border-border px-3 text-[13px]"
        />
        <Button variant="secondary" onClick={() => void load()}>
          Apply
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-4">
          <input
            required
            placeholder="Project name"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          />
          <select
            value={form.accountId}
            onChange={(event) => setForm((current) => ({ ...current, accountId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          >
            <option value="">Client (Account)…</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
          <select
            value={form.billingModel}
            onChange={(event) => setForm((current) => ({ ...current, billingModel: event.target.value }))}
            className="h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-fg"
          >
            <option value="TIME_AND_MATERIAL">Time and material</option>
            <option value="FIXED_PRICE">Fixed price</option>
            <option value="RETAINER">Retainer</option>
            <option value="INTERNAL">Internal</option>
          </select>
          <input
            type="date"
            value={form.startDate}
            onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit">Create</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          All projects {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No delivery projects yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add project
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Name</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2">Health</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/delivery/projects/${row.id}`} className="font-medium">
                      {row.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-muted">{row.status}</td>
                  <td className="px-5 py-3 text-info">{row.overallHealth ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
