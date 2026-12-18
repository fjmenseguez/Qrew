import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { PerformanceCycleRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function TalentCyclesPage() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.TALENT_PERFORMANCE_MANAGE) ?? false;
  const [rows, setRows] = useState<PerformanceCycleRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', periodStart: '', periodEnd: '' });

  async function load() {
    try {
      setRows(await api.listCycles());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load cycles.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createCycle(form);
      setCreating(false);
      setForm({ name: '', periodStart: '', periodEnd: '' });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create cycle.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Performance</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Review cycles, self and manager feedback.</p>
        </div>
        {canManage ? <Button onClick={() => setCreating(true)}>+ Add cycle</Button> : null}
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-3">
          <input
            required
            placeholder="Cycle name"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="date"
            value={form.periodStart}
            onChange={(event) => setForm((current) => ({ ...current, periodStart: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="date"
            value={form.periodEnd}
            onChange={(event) => setForm((current) => ({ ...current, periodEnd: event.target.value }))}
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
          Cycles {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No performance cycles yet.</p>
            {canManage ? (
              <Button className="mt-3" onClick={() => setCreating(true)}>
                + Add cycle
              </Button>
            ) : null}
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Name</th>
                <th className="px-5 py-2">Period</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2">Reviews</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/talent/cycles/${row.id}`} className="font-medium">
                      {row.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">
                    {row.periodStart} → {row.periodEnd}
                  </td>
                  <td className="px-5 py-3 text-fg-muted">{row.status}</td>
                  <td className="px-5 py-3">{row.reviewCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
