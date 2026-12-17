import { FormEvent, useEffect, useState } from 'react';
import type { HolidayCalendarRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function HolidayCalendarsCard() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.SETTINGS_UPDATE) ?? false;
  const [calendars, setCalendars] = useState<HolidayCalendarRecord[]>([]);
  const [name, setName] = useState('Peru (US holidays)');
  const [countries, setCountries] = useState('US');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api
      .listHolidayCalendars()
      .then(setCalendars)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load holiday calendars.');
      });
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setCalendars(
        await api.saveHolidayCalendar({
          name: name.trim(),
          countries: countries
            .split(/[\s,]+/)
            .map((code) => code.trim().toUpperCase())
            .filter(Boolean),
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save calendar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-[16px] border border-border bg-surface p-5">
      <h2 className="text-[14px] font-semibold text-fg">Holiday country groups</h2>
      <p className="mt-1 text-[13px] text-fg-secondary">
        People are assigned a group, not a single country. Example: Peru uses the US holiday calendar.
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <ul className="mt-4 divide-y divide-border text-[13px]">
        {calendars.map((calendar) => (
          <li key={calendar.id} className="flex items-center justify-between py-2">
            <span>
              <span className="font-medium text-fg">{calendar.name}</span>
              <span className="ml-2 text-fg-muted">{calendar.countries.join(', ')}</span>
            </span>
            {canManage ? (
              <button
                type="button"
                className="text-[12px] text-danger hover:underline"
                onClick={() =>
                  void api
                    .deleteHolidayCalendar(calendar.id)
                    .then(setCalendars)
                    .catch((cause) => {
                      setError(cause instanceof ApiClientError ? cause.message : 'Unable to delete calendar.');
                    })
                }
              >
                Delete
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {canManage ? (
        <form onSubmit={onCreate} className="mt-4 flex flex-wrap gap-2">
          <input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Group name"
            className="h-9 flex-1 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <input
            required
            value={countries}
            onChange={(event) => setCountries(event.target.value)}
            placeholder="Country codes (US, AR)"
            className="h-9 w-48 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <Button type="submit" disabled={busy}>
            Add group
          </Button>
        </form>
      ) : null}
    </article>
  );
}
