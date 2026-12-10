import React from 'react';

interface PageHeaderProps {
  title: string;
  description: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, actions }) => {
  return (
    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-[var(--cp-border)] pb-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-[var(--cp-text)] tracking-tight">{title}</h1>
        <p className="text-xs text-[var(--cp-text-secondary)] mt-0.5">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 flex-shrink-0">{actions}</div>}
    </div>
  );
};
