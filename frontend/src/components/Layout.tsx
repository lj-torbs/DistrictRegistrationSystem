import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  GitBranch,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  Wallet,
  X,
  Moon,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OnboardingGuideModal } from './OnboardingGuideModal';

interface NavGroup {
  label: string;
  items: {
    to: string;
    label: string;
    icon: React.ReactNode;
    end?: boolean;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      {
        to: '/dashboard',
        label: 'Dashboard',
        icon: <LayoutDashboard className="h-[18px] w-[18px]" />,
      },
    ],
  },
  {
    label: 'Registration',
    items: [
      {
        to: '/delegates',
        label: 'Delegates',
        icon: <Users className="h-[18px] w-[18px]" />,
        end: true,
      },
      {
        to: '/delegates/create',
        label: 'Register Delegate',
        icon: <UserPlus className="h-[18px] w-[18px]" />,
      },
      {
        to: '/pre-registrations',
        label: 'Pre-Registrations',
        icon: <ClipboardCheck className="h-[18px] w-[18px]" />,
      },
    ],
  },
  {
    label: 'Finance',
    items: [
      {
        to: '/expenses',
        label: 'Expenses & Cash Flow',
        icon: <Wallet className="h-[18px] w-[18px]" />,
      },
    ],
  },
  {
    label: 'Organization',
    items: [
      {
        to: '/zones',
        label: 'Zones',
        icon: <MapPin className="h-[18px] w-[18px]" />,
      },
      {
        to: '/circuits',
        label: 'Circuits',
        icon: <GitBranch className="h-[18px] w-[18px]" />,
      },
      {
        to: '/churches',
        label: 'Churches & Checklist',
        icon: <Building2 className="h-[18px] w-[18px]" />,
      },
      {
        to: '/settings',
        label: 'Fees & Settings',
        icon: <SlidersHorizontal className="h-[18px] w-[18px]" />,
      },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/delegates': 'Delegates',
  '/delegates/create': 'Register Delegates',
  '/delegates/summary': 'Registration Summary',
  '/pre-registrations': 'Pre-Registrations',
  '/zones': 'Zones',
  '/circuits': 'Circuits',
  '/churches': 'Churches & Contribution Checklist',
  '/expenses': 'Expenses & Cash Flow',
  '/settings': 'Event & Fee Settings',
  '/officers': 'Officer Management',
};

export const Layout: React.FC = () => {
  const { user, logout, completeTutorial } = useAuth();
  const location = useLocation();
  const [manualGuideOpen, setManualGuideOpen] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggleTheme = () => {
    const root = document.documentElement;
    const next = !root.classList.contains('dark');
    root.classList.add('theme-changing');
    root.classList.toggle('dark', next);
    try {
      localStorage.setItem('sidlak_theme', next ? 'dark' : 'light');
    } catch {
      /* storage unavailable: theme still applies for this visit */
    }
    setDark(next);
    window.setTimeout(() => root.classList.remove('theme-changing'), 400);
  };
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('zoneid_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('zoneid_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const canViewFinance = Boolean(user?.is_admin || user?.can_view_finance !== false);
  const baseGroups = canViewFinance
    ? NAV_GROUPS
    : NAV_GROUPS.filter((g) => g.label !== 'Finance');

  const navGroups: NavGroup[] = user?.is_admin
    ? [
        ...baseGroups,
        {
          label: 'Administration',
          items: [
            {
              to: '/officers',
              label: 'Officers',
              icon: <ShieldCheck className="h-[18px] w-[18px]" />,
            },
          ],
        },
      ]
    : baseGroups;

  const pageTitle = ROUTE_TITLES[location.pathname] || 'SIDLAK 2026';
  const roleCaption = user?.role_label || (user?.is_admin ? 'Administrator' : 'Officer');
  const initials = (user?.name || 'Admin')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-gradient-to-b from-white via-[#fffdf6] to-[#fef6df]/65">
      {/* Brand Header */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-amber-200/70 px-4 ${
          collapsed && !isMobile ? 'justify-center' : 'justify-between'
        }`}
      >
        <Link
          to="/dashboard"
          className="flex items-center gap-2.5 overflow-hidden"
          onClick={() => setMobileOpen(false)}
        >
          <img
            src="/nemd-logo.png"
            alt="NEMD Alliance Youth"
            className="h-9 w-9 shrink-0 rounded-full object-contain drop-shadow-sm"
          />
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="flex items-baseline gap-1 truncate">
                <span className="font-display text-base font-extrabold tracking-wide text-[#5a3208]">
                  SIDLAK
                </span>
                <span className="text-xs font-extrabold text-amber-600">2026</span>
              </div>
              <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-amber-800/70">
                NEMD Alliance Youth
              </div>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-amber-100/60"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="rounded-lg p-1.5 text-amber-800/50 transition hover:bg-amber-100/70 hover:text-amber-900"
              title="Collapse sidebar"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Nav links */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            {(!collapsed || isMobile) && (
              <div className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-widest text-amber-900/45">
                {group.label}
              </div>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={({ isActive }) =>
                      `group flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition ${
                        collapsed && !isMobile ? 'justify-center' : ''
                      } ${
                        isActive
                          ? 'bg-gradient-to-r from-amber-100/90 via-amber-50 to-yellow-50/80 font-semibold text-[#7a440b] shadow-sm shadow-amber-900/5 ring-1 ring-inset ring-amber-400/50'
                          : 'text-stone-600 hover:bg-amber-50/70 hover:text-[#5a3208]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={`shrink-0 transition ${
                            isActive
                              ? 'text-amber-600'
                              : 'text-stone-400 group-hover:text-amber-600'
                          }`}
                        >
                          {item.icon}
                        </span>
                        {(!collapsed || isMobile) && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Bottom Theme Card & Public Form Link */}
      <div className="space-y-2 border-t border-amber-200/70 p-3">
        {(!collapsed || isMobile) && (
          <div className="overflow-hidden rounded-xl border border-amber-300/60 shadow-sm">
            <img
              src="/sidlak-2026-banner.jpg"
              alt="SIDLAK 2026 — Radiating Christ's Light in Every Season"
              className="h-16 w-full object-cover"
            />
            <div className="bg-gradient-to-r from-[#5c3208] to-[#8f500d] px-2.5 py-1.5 text-center">
              <p className="truncate text-[10px] font-medium italic text-amber-100">
                Radiating Christ&apos;s Light in Every Season
              </p>
            </div>
          </div>
        )}

        <Link
          to="/pre-registration"
          target="_blank"
          rel="noreferrer"
          title="Public Pre-Registration Portal"
          className={`flex items-center gap-2.5 rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-50 to-yellow-50/70 px-2.5 py-2 text-xs font-semibold text-[#7a440b] transition hover:from-amber-100 hover:to-yellow-100/80 ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
        >
          <ExternalLink className="h-4 w-4 shrink-0 text-amber-600" />
          {(!collapsed || isMobile) && (
            <span className="truncate">Public Pre-Reg Portal</span>
          )}
        </Link>

        {!isMobile && collapsed && (
          <button
            type="button"
            onClick={toggleCollapsed}
            className="flex w-full items-center justify-center rounded-lg p-2 text-amber-800/60 transition hover:bg-amber-100/60 hover:text-amber-900"
            title="Expand sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="flex min-h-screen"
      style={
        {
          '--sidebar-width': collapsed ? '72px' : '256px',
        } as React.CSSProperties
      }
    >
      {/* Desktop Sidebar */}
      <aside
        className={`app-sidebar hidden shrink-0 overflow-x-clip border-r border-amber-200/80 bg-white transition-[width] duration-300 ease-out lg:block ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer (always mounted for smooth slide open/close) */}
      <div
        aria-hidden={!mobileOpen}
        className={`fixed inset-0 z-50 flex transition-opacity duration-300 ease-out lg:hidden ${
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div
          className="fixed inset-0 bg-[#2d1b0a]/50 backdrop-blur-[1px] transition-opacity duration-300 ease-out"
          onClick={() => setMobileOpen(false)}
        />
        <aside
          className={`relative z-10 w-64 bg-white shadow-2xl transition-transform duration-300 ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(true)}
        </aside>
      </div>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Radiant Sunbeam Top Accent Ribbon */}
        <div className="h-1 w-full bg-gradient-to-r from-[#8f4e0c] via-[#e59e1c] to-[#fef08a]" />

        {/* Top Header */}
        <header className="app-topbar sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-amber-200/75 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-stone-500 hover:bg-amber-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            {collapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                className="hidden rounded-lg border border-amber-200 bg-white p-1.5 text-amber-800 transition hover:bg-amber-50 lg:inline-flex"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden font-display font-bold tracking-wide text-amber-700 sm:inline">
                SIDLAK 2026
              </span>
              <span className="hidden text-amber-300 sm:inline">/</span>
              <span className="font-semibold text-stone-900">{pageTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs italic text-amber-900/70 xl:inline">
              Radiating Christ&apos;s Light in Every Season
            </span>

            <div className="flex items-center gap-2.5 rounded-full border border-amber-200/80 bg-[#fffdf7] py-1 pl-1.5 pr-3">
              <div className="sidlak-sunburst flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm">
                {initials}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold leading-tight text-stone-800">
                  {user?.name || 'Admin'}
                </p>
                <p className="text-[11px] leading-tight text-stone-500">
                  {user?.email} · {roleCaption}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setManualGuideOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/90 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
              title="Open System Guide"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-700" />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/90 bg-white text-stone-600 transition hover:bg-amber-50"
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main
          key={location.pathname}
          className="page-enter mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          <Outlet />
        </main>
      </div>

      {/* 1-Time Officer Tutorial (auto-plays once for new officers) + Replayable Guide */}
      <OnboardingGuideModal
        open={Boolean(user && (user.has_completed_tutorial === false || manualGuideOpen))}
        userName={user?.name}
        isFirstTime={user?.has_completed_tutorial === false}
        onFinish={() => {
          setManualGuideOpen(false);
          if (user && user.has_completed_tutorial === false) {
            void completeTutorial();
          }
        }}
      />
    </div>
  );
};
