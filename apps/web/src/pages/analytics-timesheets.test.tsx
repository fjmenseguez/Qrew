import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODULE_KEYS, PERMISSIONS, type AuthSession, type TimesheetHoursReport } from '@qrew/types';
import { SessionContext } from '../lib/session.js';
import { AnalyticsTimesheetsPage } from './analytics-timesheets.js';

vi.mock('../lib/api.js', () => ({
  api: {
    timesheetHoursReport: vi.fn(),
  },
}));

import { api } from '../lib/api.js';

afterEach(() => {
  cleanup();
});

const report: TimesheetHoursReport = {
  month: '2026-12',
  includeAmounts: true,
  totals: {
    hours: 2,
    billableHours: 2,
    billAmount: 240,
    peopleLogged: 1,
    peopleMissing: 0,
    allocatedWithoutHours: 0,
  },
  accounts: [
    {
      accountId: 'a1',
      accountName: 'Acme',
      hours: 2,
      billableHours: 2,
      billAmount: 240,
      items: [
        {
          item: '1.Regular',
          hours: 2,
          billableHours: 2,
          billAmount: 240,
          people: [{ talentProfileId: 'maya', name: 'Maya Chen', hours: 2, billableHours: 2, billAmount: 240 }],
        },
      ],
    },
  ],
  items: [],
  people: [
    {
      talentProfileId: 'maya',
      name: 'Maya Chen',
      hours: 2,
      billableHours: 2,
      billAmount: 240,
      logged: true,
      allocatedWithoutHours: [],
      allocatedGaps: [],
      accounts: [],
    },
  ],
};

function renderPage() {
  const session: AuthSession = {
    user: {
      id: 'u1',
      email: 'a@test.com',
      name: 'Admin',
      status: 'ACTIVE',
      emailVerified: true,
      avatarUrl: null,
    },
    organization: { id: 'o1', name: 'Acme', slug: 'acme', logoUrl: null },
    membership: { id: 'm1', roles: ['admin'] },
    permissions: [PERMISSIONS.TIMESHEETS_READ],
    modules: [MODULE_KEYS.TIMESHEETS, MODULE_KEYS.ANALYTICS],
    features: [],
  };
  vi.mocked(api.timesheetHoursReport).mockResolvedValue(report);
  return render(
    <SessionContext.Provider
      value={{ session, loading: false, refresh: async () => undefined, setSession: () => undefined }}
    >
      <AnalyticsTimesheetsPage />
    </SessionContext.Provider>,
  );
}

describe('AnalyticsTimesheetsPage', () => {
  it('keeps report sections closed until expanded', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByRole('button', { name: /hours by account/i })).toBeTruthy());
    expect(screen.queryByText('Acme')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /hours by account/i }));
    expect(screen.getByText('Acme')).toBeTruthy();
    expect(screen.queryByText('1.Regular')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Acme' }));
    expect(screen.getByText('1.Regular')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Excel' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'PDF' }).length).toBeGreaterThan(0);
  });
});
