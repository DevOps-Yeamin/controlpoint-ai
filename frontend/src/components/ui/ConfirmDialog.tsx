import React from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  consequence?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning';
  loading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  consequence,
  confirmLabel = 'Confirm Action',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false
}) => {
  const isDanger = variant === 'danger';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidthClass="max-w-md"
      icon={
        isDanger ? (
          <ShieldAlert className="w-4 h-4 text-[var(--cp-danger-text)]" />
        ) : (
          <AlertTriangle className="w-4 h-4 text-[var(--cp-warning-text)]" />
        )
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--cp-text-secondary)] leading-relaxed">{description}</p>

        {consequence && (
          <div
            style={{
              backgroundColor: isDanger ? 'var(--cp-danger-bg)' : 'var(--cp-warning-bg)',
              borderColor: isDanger ? 'var(--cp-danger-border)' : 'var(--cp-warning-border)',
              color: isDanger ? 'var(--cp-danger-text)' : 'var(--cp-warning-text)'
            }}
            className="p-3 rounded-md border text-xs leading-relaxed"
          >
            <span className="font-semibold block mb-0.5">Security Impact</span>
            {consequence}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--cp-border)]">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] transition cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50 ${
              isDanger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
};
