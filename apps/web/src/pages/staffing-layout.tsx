import { NavLink, Outlet } from 'react-router-dom';
import { FEATURE_KEYS } from '@qrew/types';
import { useSession } from '../lib/session.js';

export function StaffingLayout() {
  const { session } = useSession();
  const tabs = [
    { to: '/staffing/requests', label: 'Requests' },
    { to: '/staffing/allocations', label: 'Allocations' },
    ...(session?.features.includes(FEATURE_KEYS.STAFFING_BENCH)
      ? [{ to: '/staffing/bench', label: 'Bench' }]
      : []),
    ...(session?.features.includes(FEATURE_KEYS.STAFFING_FORECAST)
      ? [{ to: '/staffing/forecast', label: 'Forecast' }]
      : []),
  ];

  return (
    <section>
      <nav className="mb-5 flex gap-1">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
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
      </nav>
      <Outlet />
    </section>
  );
}
