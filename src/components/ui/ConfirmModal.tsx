'use client';

import { useEffect, useRef, useState } from 'react';
import { IconAlertTriangle, IconX } from '@tabler/icons-react';
import { Spinner } from '@/components/ui/Loading';
import { useI18n } from '@/shared/i18n/I18nContext';

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  isProcessing?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  isProcessing = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t, tr } = useI18n();
  const confirmLockRef = useRef(false);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const [internalProcessing, setInternalProcessing] = useState(false);

  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (!isOpen) {
      setInternalProcessing(false);
    }
  }

  useEffect(() => {
    if (!isOpen) {
      confirmLockRef.current = false;
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const busy = isProcessing || internalProcessing;
  const resolvedConfirmLabel = confirmLabel ?? tr('Xác nhận', 'Confirm');
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');

  const confirmClass =
    variant === 'danger'
      ? 'border border-red-300 bg-red-600 text-white hover:bg-red-700'
      : 'bg-[#1D4E89] text-white hover:bg-[#163D6B]';

  function handleConfirmClick() {
    if (busy || confirmLockRef.current) {
      return;
    }
    confirmLockRef.current = true;
    const result = onConfirm();
    if (result && typeof (result as Promise<void>).then === 'function') {
      setInternalProcessing(true);
      Promise.resolve(result).finally(() => {
        confirmLockRef.current = false;
        setInternalProcessing(false);
      });
    } else {
      queueMicrotask(() => {
        confirmLockRef.current = false;
      });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded border border-[#BFC8D4] bg-white shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-[#CFD6DF] bg-[#F8F9FB] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-red-200 bg-red-50 text-red-600">
              <IconAlertTriangle size={17} />
            </div>
            <div>
              <h3 id="confirm-modal-title" className="text-[13px] font-bold text-slate-900">
                {title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={t('common.close')}
            className="rounded border border-transparent p-1 text-slate-500 hover:border-[#CFD6DF] hover:bg-white hover:text-slate-900 disabled:opacity-50"
          >
            <IconX size={15} />
          </button>
        </div>

        <div className="px-4 py-4">
          <p className="text-xs leading-relaxed text-slate-700">{description}</p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#CFD6DF] bg-[#F1F4F8] px-4 py-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded border border-[#BFC8D4] bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {resolvedCancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            data-loading={busy ? 'true' : undefined}
            onClick={handleConfirmClick}
            className={`pg-btn-loading inline-flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-65 ${confirmClass}`}
          >
            {busy && <Spinner size="xs" tone="current" />}
            <span>{busy ? tr('Đang xử lý...', 'Processing...') : resolvedConfirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
