import { FormEvent, useEffect, useState } from 'react';
import { TableSkeleton } from '../components/page-skeleton.js';
import type { OfferRecord, PlacementRecord, SubmissionRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const nextStatuses: Record<string, Array<{ status: string; label: string }>> = {
  DRAFT: [{ status: 'APPROVAL', label: 'Send to approval' }],
  APPROVAL: [
    { status: 'SENT', label: 'Mark sent' },
    { status: 'DRAFT', label: 'Back to draft' },
  ],
  SENT: [
    { status: 'ACCEPTED', label: 'Accept' },
    { status: 'DECLINED', label: 'Decline' },
    { status: 'EXPIRED', label: 'Expire' },
  ],
};

const statusClass: Record<string, string> = {
  DRAFT: 'text-fg-muted',
  APPROVAL: 'text-purple',
  SENT: 'text-info',
  ACCEPTED: 'text-success',
  DECLINED: 'text-danger',
  EXPIRED: 'text-fg-muted',
};

export function OffersPage() {
  const { session } = useSession();
  const canSeePay = session?.permissions.includes(PERMISSIONS.OFFERS_SENSITIVE) ?? false;
  const [rows, setRows] = useState<OfferRecord[] | null>(null);
  const [placements, setPlacements] = useState<PlacementRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    submissionId: '',
    compensationAmount: '',
    compensationCurrency: 'USD',
    startDate: '',
    employmentType: 'FULL_TIME',
  });

  async function load() {
    try {
      const [offers, nextPlacements, nextSubmissions] = await Promise.all([
        api.listOffers(),
        api.listPlacements(),
        api.listSubmissions(),
      ]);
      setRows(offers);
      setPlacements(nextPlacements);
      setSubmissions(nextSubmissions);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load offers.');
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    try {
      await api.createOffer({
        submissionId: form.submissionId,
        employmentType: form.employmentType,
        startDate: form.startDate || undefined,
        ...(canSeePay && form.compensationAmount
          ? {
              compensationAmount: Number(form.compensationAmount),
              compensationCurrency: form.compensationCurrency,
            }
          : {}),
      });
      setCreating(false);
      setForm({
        submissionId: '',
        compensationAmount: '',
        compensationCurrency: 'USD',
        startDate: '',
        employmentType: 'FULL_TIME',
      });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to create offer.');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">Offers</h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Draft, approve, send, and hire. Accepted offers create a placement.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>+ Create offer</Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {creating ? (
        <form
          onSubmit={onCreate}
          className="mt-4 grid gap-2 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2"
        >
          <select
            required
            value={form.submissionId}
            onChange={(event) => setForm((current) => ({ ...current, submissionId: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px] md:col-span-2"
          >
            <option value="">Submission</option>
            {submissions.map((row) => (
              <option key={row.id} value={row.id}>
                {row.candidateName} · {row.jobTitle}
              </option>
            ))}
          </select>
          {canSeePay ? (
            <>
              <input
                type="number"
                min="0"
                placeholder="Compensation"
                value={form.compensationAmount}
                onChange={(event) =>
                  setForm((current) => ({ ...current, compensationAmount: event.target.value }))
                }
                className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
              />
              <input
                placeholder="Currency"
                value={form.compensationCurrency}
                onChange={(event) =>
                  setForm((current) => ({ ...current, compensationCurrency: event.target.value }))
                }
                className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
              />
            </>
          ) : null}
          <input
            type="date"
            value={form.startDate}
            onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          />
          <select
            value={form.employmentType}
            onChange={(event) => setForm((current) => ({ ...current, employmentType: event.target.value }))}
            className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
          >
            <option value="FULL_TIME">Full time</option>
            <option value="CONTRACT">Contract</option>
          </select>
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit">Create draft</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Offers {rows ? `(${rows.length})` : ''}
        </div>
        {!rows ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-fg-secondary">No offers yet.</p>
            <Button className="mt-3" onClick={() => setCreating(true)}>
              + Create offer
            </Button>
          </div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Candidate</th>
                <th className="px-5 py-2">Job</th>
                <th className="px-5 py-2">Compensation</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3 font-medium">{row.candidateName}</td>
                  <td className="px-5 py-3 text-fg-secondary">{row.jobTitle}</td>
                  <td className="px-5 py-3 text-fg-muted">
                    {canSeePay && row.compensationAmount != null
                      ? `${row.compensationAmount} ${row.compensationCurrency ?? ''}`.trim()
                      : canSeePay
                        ? '—'
                        : 'Restricted'}
                  </td>
                  <td className={`px-5 py-3 font-medium ${statusClass[row.status] ?? 'text-fg'}`}>
                    {row.status}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      {(nextStatuses[row.status] ?? []).map((action) => (
                        <Button
                          key={action.status}
                          variant={action.status === 'ACCEPTED' ? 'primary' : 'secondary'}
                          onClick={() =>
                            void api
                              .transitionOffer(row.id, action.status)
                              .then(load)
                              .catch((cause) => {
                                setError(
                                  cause instanceof ApiClientError
                                    ? cause.message
                                    : 'Unable to update offer.',
                                );
                              })
                          }
                        >
                          {action.label}
                        </Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
      <article className="mt-4 rounded-[16px] border border-border bg-surface">
        <div className="border-b border-border px-5 py-3 text-[14px] font-semibold">
          Placements {placements.length ? `(${placements.length})` : ''}
        </div>
        {placements.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-fg-secondary">No placements yet. Accept an offer to hire.</p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Candidate</th>
                <th className="px-5 py-2">Job</th>
                <th className="px-5 py-2">Start</th>
              </tr>
            </thead>
            <tbody>
              {placements.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-5 py-3 font-medium">{row.candidateName}</td>
                  <td className="px-5 py-3 text-fg-secondary">{row.jobTitle}</td>
                  <td className="px-5 py-3 text-fg-muted">{row.startDate ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
