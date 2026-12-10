import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { SecurityDecisionsAnalytics } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { EmptyState } from '../ui/EmptyState';

interface SecurityDecisionDonutChartProps {
  data: SecurityDecisionsAnalytics | null;
  loading?: boolean;
}

const DECISION_COLORS: Record<'ALLOW' | 'DENY' | 'REDACT' | 'THROTTLE', string> = {
  ALLOW: '#10b981',
  DENY: '#e11d48',
  REDACT: '#d97706',
  THROTTLE: '#7c3aed',
};

export const SecurityDecisionDonutChart: React.FC<SecurityDecisionDonutChartProps> = ({
  data,
  loading = false,
}) => {
  const { resolvedTheme } = useTheme();

  const total = data?.total_requests ?? 0;
  const breakdown = data?.breakdown ?? [];
  const chartData = breakdown.map((item) => ({
    name: item.decision,
    value: item.count,
    percentage: item.percentage,
    color: DECISION_COLORS[item.decision],
  }));

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: resolvedTheme === 'dark' ? '#111827' : '#ffffff',
    borderColor: resolvedTheme === 'dark' ? '#334155' : '#cbd5e1',
    color: resolvedTheme === 'dark' ? '#f1f5f9' : '#0f172a',
    borderRadius: '6px',
    fontSize: '12px',
    boxShadow: 'var(--cp-shadow-lg)',
  };

  return (
    <section
      aria-label="Security Decision Distribution"
      className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)] flex flex-col justify-between"
    >
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            Security Decision Distribution
          </h2>
          <p className="text-[11px] text-[var(--cp-text-muted)] mt-0.5">
            Enforced outcomes from audit storage for selected window
          </p>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap flex-shrink-0">
          {total} total
        </span>
      </div>

      <div className="h-52 flex items-center justify-center relative">
        {loading && !data ? (
          <div className="w-36 h-36 rounded-full border-8 border-[var(--cp-border)] animate-pulse" />
        ) : total === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="w-4 h-4" />}
            title="No decisions recorded"
            description="No audit decisions exist in the selected date range."
          />
        ) : (
          <>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={80}
                  paddingAngle={2}
                  dataKey="value"
                  stroke="none"
                >
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown, name: unknown, props: any) => [
                    `${value} (${props?.payload?.percentage ?? 0}%)`,
                    String(name),
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {total}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)]">
                Requests
              </span>
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 pt-3 mt-2 border-t border-[var(--cp-border)] text-xs">
        {chartData.map((item) => (
          <div key={item.name} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[var(--cp-surface-2)]">
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="text-[11px] font-medium text-[var(--cp-text-secondary)]">
                {item.name}
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[var(--cp-text)] font-semibold whitespace-nowrap">
              {item.value} <span className="text-[var(--cp-text-muted)] font-normal">({item.percentage}%)</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};
