import { FormEvent, useEffect, useState } from 'react';
import type { HumandImportResult, OrganizationHolidayRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { SettingsSection } from './settings-section.js';

export function TimesheetHolidaysCard() {
  const currentYear = new Date().getUTCFullYear();
  const [year, setYear] = useState(currentYear);
  const [holidays, setHolidays] = useState<OrganizationHolidayRecord[]>([]);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [humandCsv, setHumandCsv] = useState('');
  const [importResult, setImportResult] = useState<HumandImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(targetYear = year) {
    try {
      setHolidays(await api.listHolidays(targetYear));
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load holidays.');
    }
  }

  useEffect(() => {
    void load(year);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  async function onPreset(preset: 'US' | 'AR' | 'MX') {
    setBusy(true);
    setError(null);
    try {
      setHolidays(await api.preloadHolidays({ preset, year }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to preload holidays.');
    } finally {
      setBusy(false);
    }
  }

  async function onAddHoliday(event: FormEvent) {
    event.preventDefault();
    if (!date || !name.trim() || !country.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setHolidays(
        await api.preloadHolidays({
          year,
          holidays: [{ date, name: name.trim(), country: country.trim() }],
        }),
      );
      setDate('');
      setName('');
      setCountry('');
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to add holiday.');
    } finally {
      setBusy(false);
    }
  }

  async function onImportHumand(event: FormEvent) {
    event.preventDefault();
    const lines = humandCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.toLowerCase().startsWith('email'));
    const entries = lines
      .map((line) => {
        const parts = line.split(',').map((s) => s.trim());
        return {
          email: parts[0] ?? '',
          startDate: parts[1] ?? '',
          endDate: parts[2] ?? '',
          type: parts[3] || 'Vacation',
        };
      })
      .filter((e) => e.email.length > 0 && e.startDate.length > 0 && e.endDate.length > 0);

    if (entries.length === 0) {
      setError('Paste at least one line in format: email,startDate(YYYY-MM-DD),endDate(YYYY-MM-DD),type');
      return;
    }

    setBusy(true);
    setError(null);
    setImportResult(null);
    try {
      setImportResult(await api.importHumandVacations({ entries }));
      setHumandCsv('');
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to import Humand vacations.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsSection
        title="Organization holidays"
        helper="Preload holidays per country (AR and MX can share a date but different names). Timesheets use each employee's country and holiday groups."
      >
        <div className="flex flex-wrap items-center justify-end gap-2">
          <input
            type="number"
            min={2020}
            max={2035}
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || currentYear)}
            className="h-9 w-24 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void onPreset('US')}>
            + US {year}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void onPreset('AR')}>
            + AR {year}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void onPreset('MX')}>
            + MX {year}
          </Button>
        </div>

        {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}

        <form onSubmit={onAddHoliday} className="mt-4 flex flex-wrap gap-2">
          <input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <input
            required
            placeholder="Holiday name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 flex-1 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <input
            required
            placeholder="Country (US, AR, MX)"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="h-9 w-36 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <Button type="submit" disabled={busy}>
            Add holiday
          </Button>
        </form>

        {holidays.length === 0 ? (
          <p className="mt-4 text-[13px] text-fg-secondary">No holidays preloaded for {year}.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border text-[13px]">
            {holidays.map((h) => (
              <li key={h.id} className="flex items-center justify-between py-2">
                <span>
                  <span className="font-mono text-fg-muted">{h.date}</span> ·{' '}
                  <span className="font-medium text-fg">{h.name}</span>
                  {h.country ? <span className="ml-2 text-[11px] text-fg-muted">({h.country})</span> : null}
                </span>
                <button
                  type="button"
                  onClick={() => void api.deleteHoliday(h.id).then(() => load(year))}
                  className="text-[12px] text-danger hover:underline"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      <SettingsSection
        title="Import vacations from Humand"
        helper="Paste CSV rows (email,startDate,endDate,type). Weekends and holidays for that employee's calendar are skipped."
      >
        <form onSubmit={onImportHumand} className="space-y-3">
          <textarea
            rows={4}
            placeholder={'jane@company.com,2026-12-21,2026-12-24,Vacation\njohn@company.com,2026-12-28,2026-12-30,Sick Leave'}
            value={humandCsv}
            onChange={(e) => setHumandCsv(e.target.value)}
            className="w-full rounded-[10px] border border-border bg-surface px-3 py-2 font-mono text-[12px] text-fg"
          />
          <Button type="submit" disabled={busy}>
            {busy ? 'Importing…' : 'Import Humand time off'}
          </Button>
        </form>

        {importResult ? (
          <div className="mt-3 rounded-[10px] border border-border bg-muted/30 p-3 text-[13px] text-fg">
            <p className="font-medium text-success">
              Imported {importResult.importedDays} leave day(s) across {importResult.affectedTimesheets} timesheet(s).
            </p>
            {importResult.skipped.length > 0 ? (
              <ul className="mt-2 list-disc pl-5 text-[12px] text-fg-secondary">
                {importResult.skipped.map((s, idx) => (
                  <li key={`${s.email}-${idx}`}>
                    {s.email}: {s.reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </SettingsSection>
    </>
  );
}