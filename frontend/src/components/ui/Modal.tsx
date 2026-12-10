import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  children
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--cp-backdrop)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-[var(--cp-surface)] border border-[var(--cp-border-strong)] rounded-lg ${maxWidthClass} w-full p-6 shadow-[var(--cp-shadow-lg)] relative max-h-[90vh] overflow-y-auto`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-4 right-4 p-1.5 rounded-md text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 mb-5 pr-8">
          {icon && (
            <div className="w-8 h-8 rounded-md bg-[var(--cp-accent-soft)] border border-[var(--cp-accent-border)] flex items-center justify-center flex-shrink-0 mt-0.5">
              {icon}
            </div>
          )}
          <div>
            <h2 id={titleId} className="text-sm font-semibold text-[var(--cp-text)] leading-snug">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--cp-text-secondary)] mt-0.5 leading-relaxed">{subtitle}</p>
            )}
          </div>
        </div>

        {children}
      </div>
    </div>
  );
};
