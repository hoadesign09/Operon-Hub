'use client';

import { Suspense, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  IconApps,
  IconBuilding,
  IconBuildingSkyscraper,
  IconCalendarEvent,
  IconCalendarStats,
  IconCalendarTime,
  IconCar,
  IconCash,
  IconChecklist,
  IconChevronDown,
  IconChevronRight,
  IconClockCheck,
  IconClockHour8,
  IconCreditCard,
  IconDeviceLaptop,
  IconDevices,
  IconFileCertificate,
  IconFileDescription,
  IconFileInvoice,
  IconGitBranch,
  IconHeadset,
  IconHierarchy2,
  IconIdBadge2,
  IconLayoutDashboard,
  IconLayoutKanban,
  IconListCheck,
  IconMenu2,
  IconReceipt2,
  IconRefresh,
  IconSettings,
  IconShieldLock,
  IconSpeakerphone,
  IconSparkles,
  IconTargetArrow,
  IconUserCircle,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import { LanguageSwitcher } from '@/components/portal/LanguageSwitcher';
import { NotificationBell } from '@/components/portal/NotificationBell';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { ThemeToggle } from '@/components/portal/ThemeToggle';
import { UserProfileMenu } from '@/components/portal/UserProfileMenu';
import { QuickTimerWidget } from '@/components/projects/QuickTimerWidget';
import { NavigationProgressBar } from '@/components/ui/Loading';
import { SkeletonPortalShell } from '@/components/ui/Skeleton';
import { useI18n } from '@/shared/i18n/I18nContext';
import {
  buildDualRailGroups,
  resolveActiveRailKey,
  resolvePageContextLabel,
  type PortalNavSection,
  type PortalRailGroup,
  type PortalRailKey,
} from './portal-navigation';

const NAV_SECTION_ORDER: readonly PortalNavSection[] = ['workspace', 'modules', 'system'];

function renderNavItemIcon(href: string) {
  if (href === '/dashboard') return <IconLayoutDashboard size={15} />;
  if (href === '/services') return <IconApps size={15} />;
  if (href.includes('services/it-requests')) return <IconHeadset size={15} />;
  if (href.includes('services/proposals')) return <IconFileDescription size={15} />;
  if (href.includes('services/payments')) return <IconCreditCard size={15} />;
  if (href.includes('services/car-booking')) return <IconCar size={15} />;
  if (href === '/projects/dashboard') return <IconLayoutDashboard size={15} />;
  if (href === '/projects') return <IconLayoutKanban size={15} />;
  if (href === '/projects/workload') return <IconUsers size={15} />;
  if (href === '/projects/timesheets') return <IconClockHour8 size={15} />;
  if (href === '/projects/templates') return <IconFileDescription size={15} />;
  if (href.includes('my/profile')) return <IconUserCircle size={15} />;
  if (href.includes('my/tasks')) return <IconListCheck size={15} />;
  if (href.includes('my/requests')) return <IconCalendarEvent size={15} />;
  if (href.includes('my/attendance')) return <IconClockCheck size={15} />;
  if (href.includes('my/payslips')) return <IconReceipt2 size={15} />;
  if (href.includes('my/assets')) return <IconDevices size={15} />;
  if (href.includes('hrm/attendance')) return <IconClockHour8 size={15} />;
  if (href.includes('hrm/payroll')) return <IconCash size={15} />;
  if (href.includes('hrm/office/assets')) return <IconDeviceLaptop size={15} />;
  if (href.includes('hrm/office/meeting-rooms')) return <IconCalendarTime size={15} />;
  if (href.includes('hrm/office/announcements')) return <IconSpeakerphone size={15} />;
  if (href.includes('hrm/requests')) return <IconCalendarStats size={15} />;
  if (href.includes('hrm/contracts')) return <IconFileCertificate size={15} />;
  if (href.includes('hrm/employees')) return <IconIdBadge2 size={15} />;
  if (href.includes('organization')) return <IconHierarchy2 size={15} />;
  if (href === '/crm/dashboard') return <IconLayoutDashboard size={15} />;
  if (href.startsWith('/crm/leads')) return <IconTargetArrow size={15} />;
  if (href.startsWith('/crm/accounts')) return <IconBuilding size={15} />;
  if (href.startsWith('/crm/deals')) return <IconLayoutKanban size={15} />;
  if (href.startsWith('/crm/quotes')) return <IconFileInvoice size={15} />;
  if (href.startsWith('/crm/contracts')) return <IconFileCertificate size={15} />;
  if (href.startsWith('/crm/activities')) return <IconHeadset size={15} />;
  if (href.startsWith('/crm/settings')) return <IconSettings size={15} />;
  if (href.includes('approvals')) return <IconChecklist size={15} />;
  if (href.includes('workflows')) return <IconGitBranch size={15} />;
  if (href.includes('branches')) return <IconBuilding size={15} />;
  if (href.includes('fiscal-years')) return <IconCalendarStats size={15} />;
  if (href.includes('users-roles')) return <IconUsers size={15} />;
  return <IconShieldLock size={15} />;
}

function isNavItemActive(pathname: string, href: string): boolean {
  return (
    pathname === href ||
    (href !== '/dashboard' &&
      href !== '/services' &&
      href !== '/projects' &&
      pathname.startsWith(`${href}/`)) ||
    (href === '/projects' &&
      pathname.startsWith('/projects/') &&
      !pathname.startsWith('/projects/dashboard') &&
      !pathname.startsWith('/projects/workload') &&
      !pathname.startsWith('/projects/timesheets') &&
      !pathname.startsWith('/projects/templates'))
  );
}

function PortalLoadingView() {
  return <SkeletonPortalShell />;
}

export function PortalShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { locale, t, ln } = useI18n();
  const {
    user,
    modules,
    fiscalYears,
    selectedYear,
    setSelectedYear,
    activeFiscalYear,
    isLoading,
    error,
    selectedBranchId,
    setSelectedBranchId,
    refreshSession,
  } = usePortalAuth();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Partial<Record<PortalRailKey, boolean>>>(
    {},
  );

  const navGroups = useMemo(
    () =>
      user
        ? buildDualRailGroups(modules, locale, user.permissions, user.isSuperAdmin)
        : [],
    [modules, locale, user],
  );

  const navSections = useMemo(
    () =>
      NAV_SECTION_ORDER.map((section) => ({
        section,
        groups: navGroups.filter((group) => group.section === section),
      })).filter((entry) => entry.groups.length > 0),
    [navGroups],
  );

  const activeRailKey = useMemo(() => resolveActiveRailKey(pathname), [pathname]);

  const pageContext = useMemo(
    () => resolvePageContextLabel(pathname, navGroups, locale),
    [pathname, navGroups, locale],
  );

  const adminNavItems = useMemo(
    () => navGroups.find((group) => group.key === 'admin')?.items ?? [],
    [navGroups],
  );

  if (isLoading) {
    return <PortalLoadingView />;
  }

  if (error || !user) {
    const resolvedAuthError =
      error === '__SESSION_LOAD_ERROR__'
        ? t('common.sessionLoadError')
        : error === '__AUTH_SERVER_ERROR__'
          ? t('common.authServerError')
          : error ?? t('common.invalidSession');

    return (
      <div className="portal-precision-grid flex min-h-screen items-center justify-center bg-[#EFF1F4] p-6">
        <div className="w-full max-w-md rounded border border-red-300 bg-white p-5 text-center">
          <p className="text-xs font-semibold text-red-700">{resolvedAuthError}</p>
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="mt-4 inline-flex items-center gap-1.5 rounded bg-[#1D4E89] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163D6B]"
          >
            <IconRefresh size={14} />
            <span>{t('common.retry')}</span>
          </button>
        </div>
      </div>
    );
  }

  function toggleGroup(key: PortalRailKey) {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="portal-precision-grid flex min-h-screen w-full bg-[#EFF1F4] text-slate-900">
      <Suspense fallback={null}>
        <NavigationProgressBar />
      </Suspense>
      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Precision Grid (#5) Compact Tree-Style Single Left Sidebar (228px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-[228px] shrink-0 flex-col border-r border-[#CFD6DF] bg-[#F8F9FB] text-slate-700 transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
      >
        {/* Brand Header (48px aligned with topbar) */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#CFD6DF] bg-white px-3.5">
          <Link
            href="/dashboard"
            onClick={() => setIsMobileMenuOpen(false)}
            title={t('app.homeTitle')}
            className="flex min-w-0 items-center gap-2.5"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#1D4E89] text-white">
              <IconBuildingSkyscraper size={16} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-bold tracking-tight text-slate-900">
                Operon Hub
              </span>
              <span className="block truncate text-[10px] font-medium text-slate-500">
                {t('app.commandBrand')}
              </span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            aria-label={t('common.closeMenu')}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Grouped Compact Tree Navigation (3 distinct sections: Workspace -> Business Modules -> System & Settings) */}
        <nav className="precision-scroll flex-1 overflow-y-auto px-2 py-2.5">
          {navSections.map(({ section, groups }, sectionIdx) => {
            const sectionLabel =
              section === 'workspace'
                ? t('nav.section.workspace')
                : section === 'modules'
                  ? t('nav.section.modules')
                  : t('nav.section.system');

            return (
              <div
                key={section}
                className={
                  sectionIdx > 0
                    ? 'mt-3 border-t border-slate-200 pt-3'
                    : ''
                }
              >
                <div className="mb-1.5 flex items-center gap-1.5 px-2 text-[9.5px] font-bold tracking-widest text-slate-400 uppercase">
                  {section === 'system' && <IconSettings size={11} className="shrink-0" />}
                  <span className="truncate">{sectionLabel}</span>
                </div>

                {groups.map((group: PortalRailGroup) => {
                  const isGroupActive = group.key === activeRailKey;
                  const isCollapsed = collapsedGroups[group.key] === true && !isGroupActive;

                  return (
                    <div key={group.key} className="mb-1.5 last:mb-0">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        title={group.title}
                        className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[10.5px] font-bold tracking-wider text-slate-600 uppercase hover:bg-slate-200/60 hover:text-slate-900"
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="truncate">{group.title}</span>
                          {group.isComingSoon && (
                            <span className="rounded-xs border border-amber-300 bg-amber-50 px-1 py-0.2 text-[9px] font-bold text-amber-800">
                              {t('nav.badge.soon')}
                            </span>
                          )}
                        </span>
                        {isCollapsed ? (
                          <IconChevronRight size={12} className="shrink-0 text-slate-400" />
                        ) : (
                          <IconChevronDown size={12} className="shrink-0 text-slate-400" />
                        )}
                      </button>

                      {!isCollapsed && (
                        <div className="mt-0.5 space-y-0.5">
                          {group.isComingSoon ? (
                            <div className="mx-1 rounded border border-[#CFD6DF] bg-white p-2.5 text-[11px] text-slate-600">
                              <div className="flex items-center gap-1.5 font-semibold text-[#1D4E89]">
                                <IconSparkles size={13} />
                                <span>{t('nav.crmComingSoon.badge')}</span>
                              </div>
                              <p className="mt-1 leading-relaxed text-slate-500">
                                {t('nav.crmComingSoon.desc')}
                              </p>
                            </div>
                          ) : (
                            group.items.map((item, itemIdx) => {
                              const isActive = isNavItemActive(pathname, item.href);
                              const showSettingDivider =
                                item.isSetting && itemIdx > 0 && !group.items[itemIdx - 1]?.isSetting;
                              return (
                                <div
                                  key={item.href}
                                  className={
                                    showSettingDivider
                                      ? 'mt-1.5 border-t border-slate-200/80 pt-1.5'
                                      : undefined
                                  }
                                >
                                  <Link
                                    href={item.href}
                                    title={item.label}
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs transition ${
                                      isActive
                                        ? 'border-[#BDD2EC] bg-[#E6EEF8] font-semibold text-[#1D4E89]'
                                        : 'border-transparent text-slate-700 hover:bg-slate-200/60 hover:text-slate-950'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <span className={isActive ? 'text-[#1D4E89]' : 'text-slate-500'}>
                                        {renderNavItemIcon(item.href)}
                                      </span>
                                      <span className="truncate">{item.label}</span>
                                    </span>
                                    {item.isComingSoon && (
                                      <span className="shrink-0 rounded-xs border border-amber-300 bg-amber-50 px-1 py-0.2 text-[9px] font-bold text-amber-900 uppercase">
                                        {t('nav.badge.soon')}
                                      </span>
                                    )}
                                  </Link>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main Precision Grid Full-Width Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Dense 48px Utility Topbar */}
        <header className="sticky top-0 z-20 flex h-12 w-full max-w-full items-center justify-between gap-2 border-b border-[#CFD6DF] bg-white px-2.5 sm:gap-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#CFD6DF] bg-[#F8F9FB] text-slate-700 hover:bg-slate-100 lg:hidden"
              aria-label={t('common.openMenu')}
            >
              <IconMenu2 size={16} />
            </button>
            <div className="hidden min-w-0 sm:block">
              <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                <span className="truncate">{pageContext.groupTitle}</span>
                <IconChevronRight size={11} className="shrink-0" />
                <span className="truncate text-[#1D4E89]">{pageContext.itemLabel}</span>
              </div>
              <div className="truncate text-[13px] font-bold text-slate-900">
                {pageContext.itemLabel}
              </div>
            </div>
          </div>

          <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-2">
            <label className="flex min-w-0 items-center gap-1 text-xs text-slate-600">
              <select
                value={selectedYear === null ? 'ALL' : String(selectedYear)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedYear(val === 'ALL' ? null : Number(val));
                }}
                aria-label={t('common.workingYearLabel')}
                className="h-8 max-w-[104px] truncate rounded border border-[#BFC8D4] bg-white px-1.5 text-xs font-semibold text-slate-800 outline-none transition focus:border-[#1D4E89] sm:max-w-[140px] sm:px-2"
              >
                <option value="ALL">{t('common.allYears')}</option>
                {fiscalYears.map((fy) => (
                  <option key={fy.year} value={String(fy.year)}>
                    {t('common.fiscalYearShort', { year: fy.year })}
                  </option>
                ))}
                {selectedYear !== null && !fiscalYears.some((fy) => fy.year === selectedYear) && (
                  <option value={String(selectedYear)}>
                    {t('common.fiscalYearShort', { year: selectedYear })}
                  </option>
                )}
              </select>
              {activeFiscalYear && activeFiscalYear.status !== 'OPEN' && (
                <span
                  className={`hidden rounded px-1.5 py-0.5 text-[10px] font-bold uppercase sm:inline-block ${
                    activeFiscalYear.status === 'LOCKED'
                      ? 'border border-slate-300 bg-slate-100 text-slate-700'
                      : 'border border-amber-300 bg-amber-50 text-amber-800'
                  }`}
                >
                  {activeFiscalYear.status === 'LOCKED'
                    ? t('common.fiscalStatusLocked')
                    : t('common.fiscalStatusSoftClosed')}
                </span>
              )}
            </label>

            <label className="flex min-w-0 items-center text-xs text-slate-600">
              <select
                value={selectedBranchId ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedBranchId(val ? Number(val) : null);
                }}
                aria-label={t('common.allBranches')}
                className="h-8 max-w-[116px] truncate rounded border border-[#BFC8D4] bg-white px-1.5 text-xs font-semibold text-slate-800 outline-none transition focus:border-[#1D4E89] sm:max-w-[200px] sm:px-2.5 lg:max-w-none"
              >
                {user.hasAllBranches && <option value="">{t('common.allBranches')}</option>}
                {user.branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {ln(branch.name, branch.nameEn)} ({branch.code})
                  </option>
                ))}
              </select>
            </label>

            <QuickTimerWidget />

            <ThemeToggle variant="light" />

            <LanguageSwitcher variant="light" />

            <NotificationBell />

            <div className="hidden h-4 w-px bg-[#CFD6DF] sm:block" />

            <UserProfileMenu adminItems={adminNavItems} />
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 p-4 sm:p-5">{children}</main>
      </div>
    </div>
  );
}
