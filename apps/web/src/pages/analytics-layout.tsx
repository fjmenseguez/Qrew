import { Navigate, NavLink, Outlet } from 'react-router-dom';
import { ANALYTICS_SOURCES, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { useSession } from '../lib/session.js';

const SOURCE_TABS = [
  { source: ANALYTICS_SOURCES.RECRUITING, module: MODULE_KEYS.RECRUITING, label: 'Recruiting' },
  { source: ANALYTICS_SOURCES.CRM, module: MODULE_KEYS.CRM, label: 'CRM' },
  { source: ANALYTICS_SOURCES.TALENT, module: MODULE_KEYS.TALENT, label: 'Talent' },
  { source: ANALYTICS_SOURCES.STAFFING, module: MODULE_KEYS.STAFFING, label: 'Staffing' },
  { source: ANALYTICS_SOURCES.DELIVERY, module: MODULE_KEYS.DELIVERY, label: 'Delivery' },
  { source: ANALYTICS_SOURCES.FINANCE, module: MODULE_KEYS.FINANCE, label: 'Finance' },
];

const TIMESHEETS_TAB = { to: '/analytics/timesheets', label: 'Timesheets' };

export function AnalyticsIndexRedirect() {
  const { session } = useSession();
  const first = SOURCE_TABS.find((tab) => session?.modules.includes(tab.module));
  return <Navigate to={first ? `/analytics/${first.source}` : '/analytics/reports'} replace />;
}

export function AnalyticsLayout() {
  const { session } = useSession();
  if (!session?.modules.includes(MODULE_KEYS.ANALYTICS)) {
    return <Navigate to="/" replace />;
  }

  const tabs = SOURCE_TABS.filter((tab) => session.modules.includes(tab.module));
  const showTimesheets =
    session.modules.includes(MODULE_KEYS.TIMESHEETS) &&
    session.permissions.includes(PERMISSIONS.TIMESHEETS_READ);

  return (
    <section>
      <nav className="mb-5 flex flex-wrap gap-1">
        {showTimesheets ? (
          <NavLink
            to={TIMESHEETS_TAB.to}
            className={({ isActive }) =>
              [
                'rounded-full px-3 py-1.5 text-[13px] font-medium',
                isActive ? 'bg-brand-soft text-brand' : 'text-fg-secondary hover:bg-muted',
              ].join(' ')
            }
          >
            {TIMESHEETS_TAB.label}
          </NavLink>
        ) : null}
        {tabs.map((tab) => (
          <NavLink
            key={tab.source}
            to={`/analytics/${tab.source}`}
            className={({ isActive }) =>
              [
                'rounded-full px-3 py-1.5 text-[13px] font-medium',
                isActive ? 'bg-brand-soft text-brand' : 'text-fg-secondary hover:bg-muted',
              ].join(' ')
            }
          >
            {tab.label}
          </NavLink>
        ))}
        <NavLink
          to="/analytics/reports"
          className={({ isActive }) =>
            [
              'rounded-full px-3 py-1.5 text-[13px] font-medium',
              isActive ? 'bg-brand-soft text-brand' : 'text-fg-secondary hover:bg-muted',
            ].join(' ')
          }
        >
          Reports
        </NavLink>
      </nav>
      <Outlet />
    </section>
  );
}
