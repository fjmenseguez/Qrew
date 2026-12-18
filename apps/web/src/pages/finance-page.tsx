import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import type { FinanceForecastBucket, FinanceRateRecord, FinanceSnapshot } from '@qrew/types';
import { FEATURE_KEYS, PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

function money(cents: number | null) {
  return cents == null ? 'Restricted' : (cents / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

export function FinancePage() {
  const { session } = useSession();
  const canWrite = session?.permissions.includes(PERMISSIONS.FINANCE_WRITE) ?? false;
  const canForecast = session?.features.includes(FEATURE_KEYS.FINANCE_FORECAST) ?? false;
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [rates, setRates] = useState<FinanceRateRecord[] | null>(null);
  const [forecast, setForecast] = useState<FinanceForecastBucket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ scopeId: '', kind: 'BILLING', amountCents: '18500', effectiveFrom: '' });
  const [people, setPeople] = useState<Array<{ id: string; firstName: string; lastName: string }>>([]);

  async function load() {
    try {
      const [nextSnapshot, nextRates] = await Promise.all([api.financeSnapshot(), api.listFinanceRates()]);
      setSnapshot(nextSnapshot);
      setRates(nextRates);
      if (canForecast) {
        setForecast(await api.financeForecast());
      }
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load finance.');
      setRates([]);
    }
  }

  useEffect(() => {
    void load();
    void api
      .listTalent()
      .then((result) => setPeople(result.data))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createFinanceRate({
        scopeType: 'TALENT',
        scopeId: form.scopeId,
        kind: form.kind,
        amountCents: Number(form.amountCents),
        effectiveFrom: form.effectiveFrom,
      });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create rate.');
    }
  }

  return (
    <section>
      <h1 className="text-[22px] font-semibold text-fg">Finance</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        Staffing economics in integer cents. Margin stays hidden without finance.margin.read.
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {snapshot ? (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
            <p className="text-[12px] text-fg-secondary">Rates</p>
            <p className="mt-2 text-[28px] font-semibold leading-none text-info">{snapshot.rateCount}</p>
          </article>
          <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
            <p className="text-[12px] text-fg-secondary">Revenue</p>
            <p className="mt-2 text-[22px] font-semibold leading-none text-brand">{money(snapshot.revenueCents)}</p>
          </article>
          <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
            <p className="text-[12px] text-fg-secondary">Cost</p>
            <p className="mt-2 text-[22px] font-semibold leading-none text-purple">{money(snapshot.costCents)}</p>
          </article>
          <article className="rounded-[16px] border border-border bg-surface px-4 py-3">
            <p className="text-[12px] text-fg-secondary">Margin</p>
            <p className="mt-2 text-[22px] font-semibold leading-none text-success">{money(snapshot.marginCents)}</p>
          </article>
        </div>
      ) : (
        <div className="mt-4"><TableSkeleton /></div>
      )}
      {canWrite ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-4">
          <select
            required
            value={form.scopeId}
            onChange={(event) => setForm((current) => ({ ...current, scopeId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="">Talent</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.firstName} {person.lastName}
              </option>
            ))}
          </select>
          <select
            value={form.kind}
            onChange={(event) => setForm((current) => ({ ...current, kind: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="BILLING">Billing</option>
            <option value="COST">Cost</option>
          </select>
          <input
            required
            type="number"
            min={0}
            value={form.amountCents}
            onChange={(event) => setForm((current) => ({ ...current, amountCents: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <input
            required
            type="date"
            value={form.effectiveFrom}
            onChange={(event) => setForm((current) => ({ ...current, effectiveFrom: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <Button type="submit" className="w-fit">
            Add rate
          </Button>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">Rates</div>
        {!rates ? (
          <TableSkeleton />
        ) : rates.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-fg-secondary">No rates yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rates.map((row) => (
              <li key={row.id} className="px-5 py-3 text-[13px]">
                {row.kind} · {money(row.amountCents)} · {row.scopeType} · {row.effectiveFrom}
              </li>
            ))}
          </ul>
        )}
      </article>
      {canForecast ? (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {forecast.length === 0 ? (
            <p className="text-[13px] text-fg-secondary">No forecast buckets. Add allocations with rates.</p>
          ) : (
            forecast.map((row) => (
              <article key={row.period} className="rounded-[16px] border border-border bg-surface px-4 py-3">
                <p className="text-[12px] text-fg-secondary">{row.period}</p>
                <p className="mt-2 text-[18px] font-semibold text-brand">{money(row.revenueCents)}</p>
                <p className="mt-1 text-[12px] text-fg-muted">Margin {money(row.marginCents)}</p>
              </article>
            ))
          )}
        </div>
      ) : null}
    </section>
  );
}
