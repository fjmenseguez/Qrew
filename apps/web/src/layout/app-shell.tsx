import { MODULE_KEYS, PERMISSIONS, type GlobalSearchItem } from '@qrew/types';
import {
  Briefcase,
  Building2,
  BarChart3,
  CalendarClock,
  Clock,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  ScrollText,
  Settings,
  Sun,
  UserRound,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, useTheme } from '@qrew/ui';
import { BrandMark } from '../components/brand-mark.js';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const { session, setSession } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [session?.user.avatarUrl]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .search(trimmed, 8)
        .then((res) => {
          if (!cancelled) {
            setSearchResults(res.items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearching(false);
          }
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  if (!session) {
    return null;
  }

  const initials = session.user.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const hasPerm = (...keys: string[]) => keys.some((key) => session.permissions.includes(key));

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    ...(session.modules.includes(MODULE_KEYS.RECRUITING) &&
    hasPerm(PERMISSIONS.CANDIDATES_READ, PERMISSIONS.JOBS_READ)
      ? [{ to: '/recruiting/candidates', label: 'Recruiting', icon: Briefcase, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.CRM) &&
    hasPerm(
      PERMISSIONS.ACCOUNTS_READ,
      PERMISSIONS.CONTACTS_READ,
      PERMISSIONS.LEADS_READ,
      PERMISSIONS.OPPORTUNITIES_READ,
    )
      ? [{ to: '/crm/accounts', label: 'CRM', icon: Building2, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.TALENT) && hasPerm(PERMISSIONS.TALENT_READ)
      ? [{ to: '/talent/people', label: 'Talent', icon: UserRound, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.STAFFING) && hasPerm(PERMISSIONS.STAFFING_READ)
      ? [{ to: '/staffing/requests', label: 'Staffing', icon: CalendarClock, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.DELIVERY) && hasPerm(PERMISSIONS.DELIVERY_READ)
      ? [{ to: '/delivery/projects', label: 'Delivery', icon: FolderKanban, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.TIMESHEETS) &&
    hasPerm(PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER)
      ? [{ to: '/timesheets', label: 'Timesheets', icon: Clock, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.FINANCE) && hasPerm(PERMISSIONS.FINANCE_READ)
      ? [{ to: '/finance', label: 'Finance', icon: Wallet, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.AUTOMATION) && hasPerm(PERMISSIONS.AUTOMATION_READ)
      ? [{ to: '/automation', label: 'Automation', icon: Zap, end: false }]
      : []),
    ...(session.modules.includes(MODULE_KEYS.ANALYTICS) && hasPerm(PERMISSIONS.ANALYTICS_READ)
      ? [{ to: '/analytics', label: 'Analytics', icon: BarChart3, end: false }]
      : []),
  ];

  const adminItems = [
    ...(session.permissions.includes(PERMISSIONS.MEMBERSHIP_READ)
      ? [{ to: '/users', label: 'Users', icon: Users }]
      : []),
    ...(session.permissions.includes(PERMISSIONS.SETTINGS_READ)
      ? [{ to: '/settings', label: 'Settings', icon: Settings }]
      : []),
    ...(session.permissions.includes(PERMISSIONS.ERROR_LOGS_READ)
      ? [{ to: '/errors', label: 'Error logs', icon: ScrollText }]
      : []),
  ];

  async function signOut() {
    await api.logout().catch(() => undefined);
    setSession(null);
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-canvas text-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-[10px] focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 flex h-14 items-center gap-4 border-b border-border bg-header px-4">
        <NavLink to="/" className="flex h-14 w-[232px] min-w-0 items-center" aria-label="Qrew home">
          <BrandMark
            size="header"
            tenantSrc={session.organization.logoUrl}
            tenantAlt={session.organization.name}
          />
        </NavLink>

        <div className="flex flex-1 justify-center">
          <div ref={searchBoxRef} className="relative w-full max-w-[420px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setSearchOpen(false);
                }
              }}
              placeholder="Search by record, candidate name, or company…"
              aria-label="Global search"
              className="h-9 w-full rounded-full border border-border bg-surface pl-9 pr-4 text-[13px] text-fg placeholder:text-fg-muted focus:border-brand focus:outline-none"
            />
            {searchOpen && searchQuery.trim().length >= 2 ? (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-11 z-50 max-h-80 overflow-y-auto rounded-[16px] border border-border bg-surface p-1.5 shadow-card"
              >
                {searching ? (
                  <p className="px-3 py-2 text-[12px] text-fg-muted">Searching…</p>
                ) : searchResults.length === 0 ? (
                  <p className="px-3 py-2 text-[12px] text-fg-muted">No matching records.</p>
                ) : (
                  searchResults.map((item) => (
                    <button
                      key={`${item.type}:${item.id}`}
                      type="button"
                      role="option"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        navigate(item.href);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-left text-[13px] hover:bg-muted"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-fg">{item.title}</span>
                        {item.subtitle ? (
                          <span className="block truncate text-[12px] text-fg-muted">{item.subtitle}</span>
                        ) : null}
                      </span>
                      <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] uppercase tracking-wide text-fg-muted">
                        {item.type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="relative flex items-center gap-2">
          <span className="rounded-full bg-nav px-2.5 py-1 text-[11px] font-medium text-on-brand">
            {session.membership.roles.length > 0
              ? session.membership.roles.join(' · ')
              : 'member'}
          </span>
          <button
            type="button"
            className="flex items-center gap-2 rounded-full py-1 pr-1 pl-1 hover:bg-muted"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
          >
            {session.user.avatarUrl && !avatarFailed ? (
              <img
                src={session.user.avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-success text-[12px] font-semibold text-on-brand">
                {initials}
              </span>
            )}
            <span className="pr-2 text-left text-[13px] font-medium text-fg">{session.user.name}</span>
          </button>
          {menuOpen ? (
            <div className="absolute right-0 top-12 w-56 rounded-[16px] border border-border bg-surface p-2">
              <p className="px-2 py-1 text-[12px] text-fg-muted">{session.user.email}</p>
              <p className="px-2 pb-2 text-[12px] text-fg-secondary">{session.organization.name}</p>
              <Button
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/profile');
                }}
              >
                <UserRound className="h-4 w-4" />
                View profile
              </Button>
              <Button variant="ghost" className="w-full justify-start" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === 'dark' ? 'Switch to light' : 'Switch to dark'}
              </Button>
              <Button variant="ghost" className="w-full justify-start" onClick={() => void signOut()}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          ) : null}
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-56px)]">
        <aside className="w-[232px] shrink-0 border-r border-border bg-sidebar px-3 py-4">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={() => {
                  const active = item.end
                    ? location.pathname === item.to
                    : item.to.startsWith('/recruiting')
                      ? location.pathname.startsWith('/recruiting')
                    : item.to.startsWith('/crm')
                      ? location.pathname.startsWith('/crm')
                      : item.to.startsWith('/talent')
                        ? location.pathname.startsWith('/talent')
                        : item.to.startsWith('/staffing')
                          ? location.pathname.startsWith('/staffing')
                          : item.to.startsWith('/delivery')
                            ? location.pathname.startsWith('/delivery')
                            : item.to.startsWith('/timesheets')
                              ? location.pathname.startsWith('/timesheets')
                              : item.to.startsWith('/finance')
                                ? location.pathname.startsWith('/finance')
                                : item.to.startsWith('/automation')
                                  ? location.pathname.startsWith('/automation')
                                  : item.to.startsWith('/analytics')
                                    ? location.pathname.startsWith('/analytics')
                        : location.pathname === item.to;
                  return [
                    'flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium transition-colors duration-150',
                    active
                      ? 'bg-sidebar-active text-brand'
                      : 'text-nav hover:bg-muted',
                  ].join(' ');
                }}
              >
                <item.icon className="h-[18px] w-[18px]" />
                {item.label}
              </NavLink>
            ))}
          </nav>
          {adminItems.length > 0 ? (
            <>
          <p className="mt-6 px-3 text-[11px] font-medium tracking-[0.12em] text-fg-muted">ADMIN</p>
          <nav className="mt-2 flex flex-col gap-1">
            {adminItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  [
                    'flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium transition-colors duration-150',
                    isActive
                      ? 'bg-sidebar-active text-brand'
                      : 'text-nav hover:bg-muted',
                  ].join(' ')
                }
              >
                <item.icon className="h-[18px] w-[18px]" />
                {item.label}
              </NavLink>
            ))}
          </nav>
            </>
          ) : null}
        </aside>

        <main id="main" className="min-w-0 flex-1 px-6 py-5">
          {!session.user.emailVerified ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border bg-surface px-4 py-3 text-[13px]">
              <p className="text-fg-secondary">
                Please verify your email address (<span className="font-medium text-fg">{session.user.email}</span>) to secure your account.
              </p>
              <div className="flex items-center gap-2">
                {resendState === 'sent' ? (
                  <span className="text-[12px] text-fg-muted">Verification link sent.</span>
                ) : null}
                {resendState === 'error' ? (
                  <span className="text-[12px] text-danger">Could not send link. Try again later.</span>
                ) : null}
                <Button
                  variant="secondary"
                  disabled={resendState === 'sending'}
                  onClick={() => {
                    setResendState('sending');
                    void api
                      .resendVerification()
                      .then(() => setResendState('sent'))
                      .catch(() => setResendState('error'));
                  }}
                >
                  {resendState === 'sending' ? 'Sending…' : 'Resend verification email'}
                </Button>
              </div>
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
