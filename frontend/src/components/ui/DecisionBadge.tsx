import React from 'react';
import { CheckCircle2, ShieldAlert, EyeOff, Gauge, ShieldCheck, AlertTriangle } from 'lucide-react';
import { DecisionType } from '../../types';

interface DecisionBadgeProps {
  decision: DecisionType | string;
  size?: 'sm' | 'md';
}

const DECISION_CONFIG: Record<string, { label: string; style: React.CSSProperties; Icon: React.FC<{ className?: string }> }> = {
  ALLOW: {
    label: 'ALLOW',
    style: {
      backgroundColor: 'var(--cp-success-bg)',
      color: 'var(--cp-success-text)',
      borderColor: 'var(--cp-success-border)'
    },
    Icon: CheckCircle2
  },
  DENY: {
    label: 'DENY',
    style: {
      backgroundColor: 'var(--cp-danger-bg)',
      color: 'var(--cp-danger-text)',
      borderColor: 'var(--cp-danger-border)'
    },
    Icon: ShieldAlert
  },
  REDACT: {
    label: 'REDACT',
    style: {
      backgroundColor: 'var(--cp-warning-bg)',
      color: 'var(--cp-warning-text)',
      borderColor: 'var(--cp-warning-border)'
    },
    Icon: EyeOff
  },
  THROTTLE: {
    label: 'THROTTLE',
    style: {
      backgroundColor: 'var(--cp-purple-bg)',
      color: 'var(--cp-purple-text)',
      borderColor: 'var(--cp-purple-border)'
    },
    Icon: Gauge
  }
};

export const DecisionBadge: React.FC<DecisionBadgeProps> = ({ decision, size = 'sm' }) => {
  const key = (decision || '').toUpperCase();
  const cfg = DECISION_CONFIG[key] || {
    label: key || 'UNKNOWN',
    style: {
      backgroundColor: 'var(--cp-surface-2)',
      color: 'var(--cp-text-secondary)',
      borderColor: 'var(--cp-border)'
    },
    Icon: ShieldCheck
  };
  const Icon = cfg.Icon;

  return (
    <span
      style={cfg.style}
      className={`inline-flex items-center gap-1 rounded border font-mono font-semibold uppercase tracking-wider whitespace-nowrap ${
        size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px]'
      }`}
    >
      <Icon className={size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3'} aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
};

interface StatusBadgeProps {
  active: boolean;
  activeLabel?: string;
  inactiveLabel?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  active,
  activeLabel = 'Active',
  inactiveLabel = 'Revoked'
}) => {
  return active ? (
    <span
      style={{
        backgroundColor: 'var(--cp-success-bg)',
        color: 'var(--cp-success-text)',
        borderColor: 'var(--cp-success-border)'
      }}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
      {activeLabel}
    </span>
  ) : (
    <span
      style={{
        backgroundColor: 'var(--cp-danger-bg)',
        color: 'var(--cp-danger-text)',
        borderColor: 'var(--cp-danger-border)'
      }}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap"
    >
      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
      {inactiveLabel}
    </span>
  );
};
