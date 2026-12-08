'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  IconBuilding,
  IconChevronDown,
  IconGitBranch,
  IconKey,
  IconLogout,
  IconReceipt2,
  IconShieldLock,
  IconUserCircle,
  IconUsers,
} from '@tabler/icons-react';
import { ChangePasswordModal } from '@/components/portal/ChangePasswordModal';
import { usePortalAuth } from '@/components/portal/PortalAuthContext';
import { Spinner } from '@/components/ui/Loading';
import { getUserInitials, type PortalRailNavItem } from '@/layouts/portal-navigation';
import { useActionLock } from '@/lib/portable/use-action-lock';
import { useI18n } from '@/shared/i18n/I18nContext';

interface UserProfileMenuProps {
  adminItems?: readonly PortalRailNavItem[];
}

function renderSettingsIcon(href: string) {
  if (href.includes('branches')) return <IconBuilding size={15} />;
  if (href.includes('users-roles')) return <IconUsers size={15} />;
  if (href.includes('workflows')) return <IconGitBranch size={15} />;
  return <IconShieldLock size={15} />;
}

export function UserProfileMenu({ adminItems = [] }: UserProfileMenuProps) {
  const pathname = usePathname();
  const { t, ln } = useI18n();
  const { user, logout } = usePortalAuth();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const { isLocked: isLoggingOut, runLocked } = useActionLock();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!user) {
    return null;
  }

  const primaryRoleName = ln(user.roles[0]?.name, user.roles[0]?.nameEn) || t('common.user');
  const userInitials = getUserInitials(user.fullName);
  const isProfileActive = pathname === '/my/profile' || pathname.startsWith('/my/profile/');

  async function handleLogout() {
    await runLocked(async () => {
      await logout();
      setIsOpen(false);
    }, 'logout');
  }

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label={t('shell.avatarAria', { name: user.fullName })}
          title={t('shell.avatarTooltip', { name: user.fullName, role: primaryRoleName })}
          className={`inline-flex h-8 max-w-[210px] items-center gap-2 rounded border px-2 text-left transition ${
            isOpen || isProfileActive
              ? 'border-[#BDD2EC] bg-[#E6EEF8] text-[#1D4E89]'
              : 'border-[#BFC8D4] bg-white text-slate-800 hover:border-[#BDD2EC] hover:bg-[#F8F9FB]'
          }`}
        >
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1D4E89] text-[10px] font-bold text-white">
            {userInitials}
            <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white" />
          </span>
          <span className="hidden min-w-0 flex-1 sm:block">
            <span className="block truncate text-xs leading-tight font-semibold text-slate-900">
              {user.fullName}
            </span>
          </span>
          <IconChevronDown
            size={13}
            className={`shrink-0 text-slate-500 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isOpen && (
          <div
            role="menu"
            className="absolute right-0 z-50 mt-1.5 w-64 overflow-hidden rounded border border-[#BFC8D4] bg-white shadow-lg"
          >
            {/* Account Header */}
            <div className="border-b border-[#CFD6DF] bg-[#F8F9FB] px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1D4E89] text-xs font-bold text-white">
                  {userInitials}
                  <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-slate-900">{user.fullName}</div>
                  <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                  <span className="mt-1 inline-block max-w-full truncate rounded-xs border border-[#BDD2EC] bg-[#E6EEF8] px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4E89]">
                    {primaryRoleName}
                  </span>
                </div>
              </div>
            </div>

            {/* Personal Account Links */}
            <div className="py-1.5">
              <div className="px-3.5 py-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {t('shell.userMenu.accountSection')}
              </div>
              <Link
                href="/my/profile"
                role="menuitem"
                onClick={() => setIsOpen(false)}
                className={`flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium transition ${
                  isProfileActive
                    ? 'bg-[#E6EEF8] font-semibold text-[#1D4E89]'
                    : 'text-slate-700 hover:bg-[#F8F9FB] hover:text-slate-950'
                }`}
              >
                <IconUserCircle size={15} className="shrink-0 text-slate-500" />
                <span>{t('nav.item.myProfile')}</span>
              </Link>
              <Link
                href="/my/payslips"
                role="menuitem"
                onClick={() => setIsOpen(false)}
                className={`flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium transition ${
                  pathname.startsWith('/my/payslips')
                    ? 'bg-[#E6EEF8] font-semibold text-[#1D4E89]'
                    : 'text-slate-700 hover:bg-[#F8F9FB] hover:text-slate-950'
                }`}
              >
                <IconReceipt2 size={15} className="shrink-0 text-slate-500" />
                <span>{t('nav.item.myPayslips')}</span>
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  setIsPasswordModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-[#F8F9FB] hover:text-slate-950"
              >
                <IconKey size={15} className="shrink-0 text-slate-500" />
                <span>{t('shell.userMenu.changePassword')}</span>
              </button>
            </div>

            {/* System Settings Links (Role-Filtered) */}
            {adminItems.length > 0 && (
              <div className="border-t border-[#CFD6DF] py-1.5">
                <div className="px-3.5 py-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  {t('shell.userMenu.systemSettingsSection')}
                </div>
                {adminItems.map((item) => {
                  const isActive =
                    pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setIsOpen(false)}
                      className={`flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium transition ${
                        isActive
                          ? 'bg-[#E6EEF8] font-semibold text-[#1D4E89]'
                          : 'text-slate-700 hover:bg-[#F8F9FB] hover:text-slate-950'
                      }`}
                    >
                      <span className="shrink-0 text-slate-500">
                        {renderSettingsIcon(item.href)}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Logout */}
            <div className="border-t border-[#CFD6DF] py-1.5">
              <button
                type="button"
                role="menuitem"
                disabled={isLoggingOut}
                aria-busy={isLoggingOut || undefined}
                data-loading={isLoggingOut ? 'true' : undefined}
                onClick={() => void handleLogout()}
                className="pg-btn-loading flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-65"
              >
                {isLoggingOut ? (
                  <Spinner size="xs" tone="current" />
                ) : (
                  <IconLogout size={15} className="shrink-0" />
                )}
                <span>{isLoggingOut ? t('common.loggingOut') : t('common.logout')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <ChangePasswordModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
      />
    </>
  );
}
