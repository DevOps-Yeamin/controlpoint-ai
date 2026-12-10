import React from 'react';
import { ShieldAlert } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { PolicyViolationsAnalytics } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { EmptyState } from '../ui/EmptyState';

interface PolicyViolationTrendsChartProps {
  data: PolicyViolationsAnalytics | null;
  loading?: boolean;
}

export const PolicyViolationTrendsChart: React.FC<PolicyViolationTrendsChartProps> = ({
  data,
  loading = false,
}) => {
  const { resolvedTheme } = useTheme();
  const series = data?.series ?? [];
  const totalViolations = data?.total_violations ?? 0;
  const nonViolationDenies = data?.non_violation_denies ?? 0;

  const axisColor = resolvedTheme === 'dark' ? '#94a3b8' : '#64748b';
  const gridColor = resolvedTheme === 'dark' ? '#1e293b' : '#e2e8f0';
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
      aria-label="Policy Violation Trends"
      className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)] flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-[var(--cp-danger-text)]" aria-hidden="true" />
            Policy Violation Trends
          </h2>
          <p className="text-[11px] text-[var(--cp-text-muted)] mt-0.5">
            Classified policy breaches (excludes auth failures &amp; rate-limit throttles)
          </p>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-xs font-mono tabular-nums font-semibold text-[var(--cp-text)] whitespace-nowrap">
            {totalViolations} violations
          </div>
          {nonViolationDenies > 0 && (
            <div className="text-[10px] font-mono tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap">
              {nonViolationDenies} non-policy denies excluded
            </div>
          )}
        </div>
      </div>

      <div className="h-52">
        {loading && !data ? (
          <div className="h-full w-full rounded bg-[var(--cp-surface-2)] animate-pulse" />
        ) : totalViolations === 0 && series.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              icon={<ShieldAlert className="w-4 h-4" />}
              title="No policy violations detected"
              description="No policy violations occurred in the selected date window."
            />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                stroke={axisColor}
                fontSize={10}
                tickLine={false}
                minTickGap={18}
              />
              <YAxis
                stroke={axisColor}
                fontSize={10}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
              <Bar
                dataKey="unauthorized_operation"
                name="Unauthorized Op"
                stackId="violations"
                fill="#e11d48"
                radius={[0, 0, 0, 0]}
              />
              <Bar
                dataKey="denied_field_access"
                name="Denied Fields"
                stackId="violations"
                fill="#f43f5e"
              />
              <Bar
                dataKey="sensitive_field_redaction"
                name="Field Redaction"
                stackId="violations"
                fill="#d97706"
              />
              <Bar
                dataKey="default_deny_unpermitted_tool"
                name="Default-Deny Tool"
                stackId="violations"
                fill="#64748b"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="pt-3 mt-2 border-t border-[var(--cp-border)]">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cp-text-muted)] mb-1.5">
          Most Violated Policies
        </div>
        {data?.most_violated_policies && data.most_violated_policies.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {data.most_violated_policies.slice(0, 5).map((item) => (
              <span
                key={item.policy}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)] text-[11px]"
              >
                <span className="text-[var(--cp-text-secondary)] truncate max-w-[180px]">
                  {item.policy}
                </span>
                <span className="font-mono tabular-nums font-semibold text-[var(--cp-danger-text)]">
                  {item.violations}
                </span>
              </span>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-[var(--cp-text-muted)]">
            No violated policies in this window.
          </div>
        )}
      </div>
    </section>
  );
};
