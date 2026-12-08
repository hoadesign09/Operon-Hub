import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as LoadingKit from '@/components/ui/Loading';
import * as ActionLockKit from '@/lib/portable/use-action-lock';

const ROOT_DIR = process.cwd();

describe('Precision Grid Unified Action Loading & Anti-Duplicate System', () => {
  it('exports all reusable Loading UI primitives and portable action-lock hook', () => {
    const expectedUiExports = [
      'Spinner',
      'LoadingButton',
      'InlineLoader',
      'LoadingOverlay',
      'NavigationProgressBar',
    ] as const;

    for (const name of expectedUiExports) {
      expect(typeof LoadingKit[name]).toBe('function');
    }

    expect(typeof ActionLockKit.useActionLock).toBe('function');
  });

  it('defines Precision Grid spinner, progress bar, overlay, dark mode, and reduced-motion CSS', () => {
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/app/globals.css'), 'utf-8');
    expect(css).toContain('@keyframes pg-spin');
    expect(css).toContain('@keyframes pg-indeterminate-bar');
    expect(css).toContain('.pg-spinner svg');
    expect(css).toContain('.pg-btn-loading[data-loading="true"]');
    expect(css).toContain('.pg-nav-progress');
    expect(css).toContain('.pg-nav-progress-bar');
    expect(css).toContain('.pg-loading-overlay');
    expect(css).toContain('html.dark .pg-nav-progress');
    expect(css).toContain('html.dark .pg-loading-overlay');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('equips ConfirmModal with Spinner and synchronous anti-duplicate confirmLockRef', () => {
    const src = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/ConfirmModal.tsx'), 'utf-8');
    expect(src).toContain('Spinner');
    expect(src).toContain('confirmLockRef');
    expect(src).toContain('aria-busy');
    expect(src).toContain('pg-btn-loading');
  });

  it('mounts NavigationProgressBar in PortalShell for global route transition feedback', () => {
    const src = fs.readFileSync(path.join(ROOT_DIR, 'src/layouts/PortalShell.tsx'), 'utf-8');
    expect(src).toContain('NavigationProgressBar');
  });

  it('integrates unified Spinner and anti-duplicate loading states across core auth, modals & action pages', () => {
    const upgradedFiles = [
      'src/app/login/page.tsx',
      'src/components/portal/ChangePasswordModal.tsx',
      'src/components/portal/NotificationBell.tsx',
      'src/components/portal/UserProfileMenu.tsx',
      'src/components/it-requests/ItRequestFormModal.tsx',
      'src/components/it-requests/ItCategoryModal.tsx',
      'src/components/proposals/ProposalFormModal.tsx',
      'src/components/proposals/ProposalCategoryModal.tsx',
      'src/components/audit/IntegrityCheckModal.tsx',
      'src/components/payments/PaymentFormModal.tsx',
      'src/components/payments/PaymentCategoryModal.tsx',
      'src/components/payments/PaymentDisbursementModal.tsx',
      'src/components/payments/BudgetFormModal.tsx',
      'src/components/payments/BudgetAdjustModal.tsx',
      'src/components/payments/BudgetTransferModal.tsx',
      'src/components/projects/ProjectFormModal.tsx',
      'src/components/projects/TaskFormModal.tsx',
      'src/components/projects/QuickTimerWidget.tsx',
      'src/components/hrm/AssetFormModal.tsx',
      'src/components/hrm/AssetAssignReturnModal.tsx',
      'src/components/hrm/PayrollPeriodFormModal.tsx',
      'src/components/hrm/PayslipDetailModal.tsx',
      'src/app/(portal)/approvals/page.tsx',
      'src/app/(portal)/hrm/payroll/page.tsx',
      'src/app/(portal)/settings/branches/page.tsx',
      'src/app/(portal)/settings/users-roles/page.tsx',
      'src/app/(portal)/settings/workflows/page.tsx',
      'src/app/(portal)/services/it-requests/[id]/page.tsx',
      'src/app/(portal)/services/proposals/[id]/page.tsx',
      'src/app/(portal)/services/payments/[id]/page.tsx',
    ];

    for (const relPath of upgradedFiles) {
      const src = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf-8');
      expect(src, `${relPath} should import Spinner`).toContain('@/components/ui/Loading');
      expect(src, `${relPath} should use pg-btn-loading`).toContain('pg-btn-loading');
      expect(src, `${relPath} should expose aria-busy`).toContain('aria-busy');
    }
  });
});
