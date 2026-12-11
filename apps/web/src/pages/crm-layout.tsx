import { NavLink, Outlet } from 'react-router-dom';
import { PERMISSIONS } from '@qrew/types';
import { useSession } from '../lib/session.js';

export function CrmLayout() {
  const { session } = useSession();
  const tabs = [
    { to: '/crm/accounts', label: 'Accounts' },
    { to: '/crm/contacts', label: 'Contacts' },
    { to: '/crm/leads', label: 'Leads' },
    { to: '/crm/opportunities', label: 'Opportunities' },
    { to: '/crm/board', label: 'Board' },
    ...(session?.permissions.includes(PERMISSIONS.CRM_PIPELINE_MANAGE)
      ? [{ to: '/crm/pipeline', label: 'Stages' }]
      : []),
    { to: '/crm/forecast', label: 'Forecast' },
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
