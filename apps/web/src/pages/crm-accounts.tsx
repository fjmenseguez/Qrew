import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AccountRecord, Pagination } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { DataTable } from '../components/data-table.js';
import { emptyGrid, toListParams, type GridState } from '../lib/grid-query.js';
import { useSession } from '../lib/session.js';

export function CrmAccountsPage() {
  const { session } = useSession();
  const canWrite = session?.permissions.includes(PERMISSIONS.ACCOUNTS_WRITE) ?? false;
  const [rows, setRows] = useState<AccountRecord[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [grid, setGrid] = useState<GridState>(emptyGrid);
  const [form, setForm] = useState({ name: '', industry: '', country: '' });

  const load = useCallback(async (nextGrid: GridState, nextQ: string, nextStatus: string) => {
    setLoading(true);
    try {
      const result = await api.listAccounts(
        toListParams(nextGrid, { q: nextQ || undefined, status: nextStatus || undefined }),
      );
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load accounts.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(grid, q, status);
    // q/status apply from the FILTERS row; grid covers sort, column filters, and page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, load]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createAccount(form);
      setForm({ name: '', industry: '', country: '' });
      setCreating(false);
      await load(grid, q, status);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create account.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Accounts</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Client companies for this organization.</p>
        </div>
        {canWrite ? <Button onClick={() => setCreating(true)}>+ Add account</Button> : null}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              setGrid((current) => ({ ...current, page: 1 }));
            }
          }}
          placeholder="Search name, industry…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
        <Button
          variant="secondary"
          onClick={() => {
            setGrid((current) => ({ ...current, page: 1 }));
            void load({ ...grid, page: 1 }, q, status);
          }}
        >
          Apply
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-3">
          <input
            required
            placeholder="Company name"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Industry"
            value={form.industry}
            onChange={(event) => setForm((current) => ({ ...current, industry: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            placeholder="Country"
            value={form.country}
            onChange={(event) => setForm((current) => ({ ...current, country: event.target.value }))}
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
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Accounts</div>
        <DataTable
          columns={[
            {
              key: 'name',
              header: 'Name',
              render: (row) => (
                <Link to={`/crm/accounts/${row.id}`} className="font-medium">
                  {row.name}
                </Link>
              ),
            },
            {
              key: 'industry',
              header: 'Industry',
              render: (row) => <span className="text-fg-secondary">{row.industry ?? '—'}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <span className="text-fg-muted">{row.status}</span>,
            },
          ]}
          rows={rows}
          loading={loading}
          pagination={pagination}
          grid={grid}
          noun="accounts"
          empty="No accounts yet."
          emptyAction={
            canWrite ? <Button onClick={() => setCreating(true)}>+ Add account</Button> : undefined
          }
          rowKey={(row) => row.id}
          onGridChange={setGrid}
        />
      </article>
    </div>
  );
}
