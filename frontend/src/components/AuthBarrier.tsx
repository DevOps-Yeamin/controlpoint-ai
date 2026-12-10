import React from 'react';
import { Lock, LogIn } from 'lucide-react';

interface AuthBarrierProps {
  title?: string;
  description?: string;
  onRequestLogin?: () => void;
}

export const AuthBarrier: React.FC<AuthBarrierProps> = ({
  title = 'Administrator Authentication Required',
  description = 'ControlPoint-AI operates fail-closed with zero-trust role separation. Access to live telemetry, registered agents, security policies, tamper-evident audit logs, and benchmark executions requires an active administrator session.',
  onRequestLogin
}) => {
  return (
    <div className="rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] p-8 text-center max-w-xl mx-auto my-8 shadow-[var(--cp-shadow-sm)]">
      <div className="w-10 h-10 rounded-lg bg-[var(--cp-accent-soft)] border border-[var(--cp-accent-border)] flex items-center justify-center mx-auto mb-3.5">
        <Lock className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
      </div>
      <h2 className="text-sm font-semibold text-[var(--cp-text)] mb-1.5">{title}</h2>
      <p className="text-xs text-[var(--cp-text-secondary)] mb-5 leading-relaxed">{description}</p>
      {onRequestLogin && (
        <button
          type="button"
          onClick={onRequestLogin}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold transition cursor-pointer"
        >
          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
          Sign In as Administrator
        </button>
      )}
    </div>
  );
};
