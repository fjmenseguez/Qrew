import { NavLink, Outlet } from 'react-router-dom';

export function DeliveryLayout() {
  return (
    <section>
      <nav className="mb-5 flex gap-1">
        <NavLink
          to="/delivery/projects"
          className={({ isActive }) =>
            [
              'rounded-full px-3 py-1.5 text-[13px] font-medium',
              isActive ? 'bg-brand-soft text-brand' : 'text-fg-secondary hover:bg-muted',
            ].join(' ')
          }
        >
          Projects
        </NavLink>
      </nav>
      <Outlet />
    </section>
  );
}
