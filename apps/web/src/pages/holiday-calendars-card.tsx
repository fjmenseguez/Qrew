import { FormEvent, useEffect, useState } from 'react';
import type { HolidayCalendarRecord } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { SettingsSection } from './settings-section.js';

const INPUT = 'h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg';

function parseCodes(value: string): string[] {
  return value
    .split(/[\s,]+/)
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
}

export function HolidayCalendarsCard() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.SETTINGS_UPDATE) ?? false;
  const [calendars, setCalendars] = useState<HolidayCalendarRecord[]>([]);
  const [name, setName] = useState('Peru');
  const [memberCountries, setMemberCountries] = useState('PE');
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
          memberCountries: parseCodes(memberCountries),
          countries: parseCodes(countries),
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save calendar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection
      title="Holiday country groups"
      helper="Match employee countries to the holiday catalog they should see. Example: employees in PE use US organization holidays."
    >
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      <ul className="mt-3 divide-y divide-border text-[13px]">
        {calendars.map((calendar) => (
          <li key={calendar.id} className="flex items-center justify-between py-2">
            <span>
              <span className="font-medium text-fg">{calendar.name}</span>
              <span className="ml-2 text-fg-muted">
                {calendar.memberCountries.join(', ') || '—'} → {calendar.countries.join(', ')}
              </span>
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
            className={`${INPUT} flex-1`}
          />
          <input
            required
            value={memberCountries}
            onChange={(event) => setMemberCountries(event.target.value)}
            placeholder="Employee countries (PE)"
            className={`${INPUT} w-52`}
          />
          <input
            required
            value={countries}
            onChange={(event) => setCountries(event.target.value)}
            placeholder="Holiday catalog (US)"
            className={`${INPUT} w-44`}
          />
          <Button type="submit" disabled={busy}>
            Add group
          </Button>
        </form>
      ) : null}
    </SettingsSection>
  );
}