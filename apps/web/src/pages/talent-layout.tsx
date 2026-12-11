import { NavLink, Outlet } from 'react-router-dom';
import { FEATURE_KEYS } from '@qrew/types';
import { useSession } from '../lib/session.js';

export function TalentLayout() {
  const { session } = useSession();
  const tabs = [
    { to: '/talent/people', label: 'People' },
    ...(session?.features.includes(FEATURE_KEYS.TALENT_SKILLS)
      ? [{ to: '/talent/matrix', label: 'Matrix' }]
      : []),
    ...(session?.features.includes(FEATURE_KEYS.TALENT_PERFORMANCE)
      ? [{ to: '/talent/cycles', label: 'Performance' }]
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
