import { NavLink, Outlet } from 'react-router-dom';

const tabs = [
  { to: '/recruiting/candidates', label: 'Candidates' },
  { to: '/recruiting/jobs', label: 'Jobs' },
  { to: '/recruiting/board', label: 'Board' },
  { to: '/recruiting/interviews', label: 'Interviews' },
  { to: '/recruiting/offers', label: 'Offers' },
];

export function RecruitingLayout() {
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
