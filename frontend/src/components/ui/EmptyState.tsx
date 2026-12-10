import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => {
  return (
    <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-10 text-center flex flex-col items-center justify-center">
      <div className="w-10 h-10 rounded-lg bg-[var(--cp-surface-2)] border border-[var(--cp-border)] flex items-center justify-center text-[var(--cp-text-muted)] mb-3">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[var(--cp-text)]">{title}</h3>
      <p className="text-xs text-[var(--cp-text-secondary)] max-w-md mt-1 leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({ rows = 5, cols = 6 }) => {
  return (
    <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden animate-pulse">
      <div className="bg-[var(--cp-surface-2)] h-9 border-b border-[var(--cp-border)]" />
      <div className="divide-y divide-[var(--cp-border)]">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div key={rIdx} className="flex items-center gap-4 px-4 py-3">
            {Array.from({ length: cols }).map((__, cIdx) => (
              <div
                key={cIdx}
                className="h-3 bg-[var(--cp-border)] rounded flex-1"
                style={{ maxWidth: cIdx === 0 ? '56px' : undefined }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
