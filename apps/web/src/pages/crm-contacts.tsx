import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { AccountRecord, ContactRecord, Pagination } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { ListPager } from '../components/list-pager.js';

const PAGE_SIZE = 25;

export function CrmContactsPage() {
  const [rows, setRows] = useState<ContactRecord[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const [accountId, setAccountId] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ accountId: '', firstName: '', lastName: '', email: '', title: '' });

  async function load(nextPage = page, nextQ = q, nextAccount = accountId) {
    setLoading(true);
    try {
      const [result, accountPage] = await Promise.all([
        api.listContacts({
          q: nextQ || undefined,
          accountId: nextAccount || undefined,
          page: String(nextPage),
          pageSize: String(PAGE_SIZE),
        }),
        api.listAccounts({ pageSize: '100' }),
      ]);
      setRows(result.data);
      setPagination(result.pagination ?? null);
      setAccounts(accountPage.data);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load contacts.');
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
      await api.createContact(form);
      setCreating(false);
      setForm({ accountId: '', firstName: '', lastName: '', email: '', title: '' });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create contact.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Contacts</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">People at your accounts.</p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Add contact</Button>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <p className="w-full text-[11px] font-medium tracking-[0.12em] text-fg-muted">FILTERS</p>
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              setPage(1);
              void load(1, q, accountId);
            }
          }}
          placeholder="Search name, email…"
          className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
        />
        <select
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px]"
          aria-label="Account"
        >
          <option value="">All accounts</option>
          {accounts.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          onClick={() => {
            setPage(1);
            void load(1, q, accountId);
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
            placeholder="Title"
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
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
          Contacts
        </div>
        {loading || !rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No contacts yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Add contact
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Name</th>
                <th className="px-5 py-2">Account</th>
                <th className="px-5 py-2">Title</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/crm/contacts/${row.id}`} className="font-medium">
                      {row.firstName} {row.lastName}
                    </Link>
                    <div className="text-fg-muted">{row.email}</div>
                  </td>
                  <td className="px-5 py-3 text-fg-secondary">{row.accountName}</td>
                  <td className="px-5 py-3 text-fg-muted">{row.title ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 ? (
          <ListPager
            pagination={pagination}
            noun="contacts"
            onPage={(next) => {
              setPage(next);
              void load(next, q, accountId);
            }}
          />
        ) : null}
      </article>
    </div>
  );
}
