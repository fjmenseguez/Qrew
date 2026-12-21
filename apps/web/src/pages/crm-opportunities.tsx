import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { AccountRecord, OpportunityRecord, Pagination } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function CrmOpportunitiesPage() {
  const { session } = useSession();
  const canSeeAmount = session?.permissions.includes(PERMISSIONS.FORECAST_SENSITIVE) ?? false;
  const canWrite = session?.permissions.includes(PERMISSIONS.OPPORTUNITIES_WRITE) ?? false;
  const [rows, setRows] = useState<OpportunityRecord[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({
    accountId: '',
    name: '',
    type: 'NEW_BUSINESS',
    amount: '',
    expectedCloseDate: '',
  });

  async function load(nextPage = page, nextQ = q) {
    setLoading(true);
    try {
      const [items, accountPage] = await Promise.all([
        api.listOpportunities({
          q: nextQ || undefined,
          page: String(nextPage),
          pageSize: String(PAGE_SIZE),
        }),
        api.listAccounts({ pageSize: '100' }),
      ]);
      setRows(items.data);
      setPagination(items.pagination ?? null);
      setAccounts(accountPage.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load opportunities.');
      setRows([]);
      setPagination(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createOpportunity({
        accountId: form.accountId,
        name: form.name,
        type: form.type,
        expectedCloseDate: form.expectedCloseDate || undefined,
        ...(canSeeAmount && form.amount
          ? { amount: Number(form.amount), currency: 'USD' }
          : {}),
      });
      setCreating(false);
      setForm({ accountId: '', name: '', type: 'NEW_BUSINESS', amount: '', expectedCloseDate: '' });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create opportunity.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Opportunities</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">Deals moving through the sales pipeline.</p>
        </div>
        {canWrite ? <Button onClick={() => setCreating(true)}>+ Add opportunity</Button> : null}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              setPage(1);
              void load(1, q);
            }
          }}
          placeholder="Search name, account…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <Button
          variant="secondary"
          onClick={() => {
            setPage(1);
            void load(1, q);
          }}
        >
          Apply
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
          <select
            required
            value={form.accountId}
            onChange={(event) => setForm((current) => ({ ...current, accountId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px] md:col-span-2"
          >
            <option value="">Account</option>
            {accounts.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Opportunity name"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <select
            value={form.type}
            onChange={(event) => setForm((current) => ({ ...current, type: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="NEW_BUSINESS">New business</option>
            <option value="RENEWAL">Renewal</option>
            <option value="EXPANSION">Expansion</option>
          </select>
          <input
            type="date"
            value={form.expectedCloseDate}
            onChange={(event) => setForm((current) => ({ ...current, expectedCloseDate: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          {canSeeAmount ? (
            <input
              type="number"
              min="0"
              placeholder="Amount"
              value={form.amount}
              onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))}
              className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
            />
          ) : null}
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
          Opportunities
        </div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No opportunities yet.</p>
            {canWrite ? (
              <Button className="mt-3" onClick={() => setCreating(true)}>
                + Add opportunity
              </Button>
            ) : null}
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Name</th>
                <th className="px-5 py-2">Account</th>
                <th className="px-5 py-2">Amount</th>
                <th className="px-5 py-2">Stage</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/crm/opportunities/${row.id}`} className="font-medium">
                      {row.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{row.accountName}</td>
                  <td className="px-5 py-3 text-fg-muted">
                    {canSeeAmount && row.amount != null ? `${row.amount} ${row.currency ?? ''}`.trim() : canSeeAmount ? '—' : 'Restricted'}
                  </td>
                  <td className="px-5 py-3">{row.stageKey}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="opportunities"
            onPage={(next) => {
              setPage(next);
              void load(next, q);
            }}
          />
        ) : null}
      </article>
    </div>
  );
}
