import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const borderColor =
          toast.type === 'success'
            ? 'var(--cp-success-border)'
            : toast.type === 'error'
            ? 'var(--cp-danger-border)'
            : 'var(--cp-accent-border)';

        const iconColor =
          toast.type === 'success'
            ? 'var(--cp-success-text)'
            : toast.type === 'error'
            ? 'var(--cp-danger-text)'
            : 'var(--cp-accent-text)';

        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
            ? AlertCircle
            : Info;

        return (
          <div
            key={toast.id}
            role="status"
            style={{ borderColor }}
            className="pointer-events-auto rounded-lg border bg-[var(--cp-surface)] p-3.5 shadow-[var(--cp-shadow-lg)] flex items-start gap-3"
          >
            <Icon className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: iconColor }} aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[var(--cp-text)]">{toast.title}</p>
              {toast.description && (
                <p className="text-[11px] text-[var(--cp-text-secondary)] mt-0.5 leading-relaxed">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] p-0.5 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
