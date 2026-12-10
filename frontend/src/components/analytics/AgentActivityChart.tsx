import React from 'react';
import { Activity } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { AgentActivityAnalytics, AnalyticsGranularity } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { EmptyState } from '../ui/EmptyState';

interface AgentActivityChartProps {
  data: AgentActivityAnalytics | null;
  granularity: AnalyticsGranularity;
  onGranularityChange: (g: AnalyticsGranularity) => void;
  loading?: boolean;
}

export const AgentActivityChart: React.FC<AgentActivityChartProps> = ({
  data,
  granularity,
  onGranularityChange,
  loading = false,
}) => {
  const { resolvedTheme } = useTheme();
  const series = data?.series ?? [];
  const hasEvents = (data?.total_events ?? 0) > 0;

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
      aria-label="Agent Activity Over Time"
      className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)] flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            Agent Activity Over Time
          </h2>
          <p className="text-[11px] text-[var(--cp-text-muted)] mt-0.5">
            UTC-bucketed tool-call volume ({data?.total_events ?? 0} events)
          </p>
        </div>

        <div
          role="group"
          aria-label="Aggregation granularity"
          className="inline-flex rounded-md border border-[var(--cp-border)] bg-[var(--cp-surface-2)] p-0.5 text-[11px]"
        >
          {(['hour', 'day'] as AnalyticsGranularity[]).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => onGranularityChange(g)}
              className={`px-2 py-0.5 rounded font-medium capitalize transition cursor-pointer ${
                granularity === g
                  ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-xs'
                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              {g === 'hour' ? 'Hourly' : 'Daily'}
            </button>
          ))}
        </div>
      </div>

      <div className="h-60">
        {loading && !data ? (
          <div className="h-full w-full rounded bg-[var(--cp-surface-2)] animate-pulse" />
        ) : !hasEvents && series.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              icon={<Activity className="w-4 h-4" />}
              title="No activity in selected range"
              description="Execute agent tool calls in the Security Playground to populate time-series telemetry."
            />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
              <Area
                type="monotone"
                dataKey="total"
                name="Total"
                stroke="#3b82f6"
                fill="#3b82f6"
                fillOpacity={0.1}
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="allow"
                name="ALLOW"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.08}
                strokeWidth={1.75}
              />
              <Area
                type="monotone"
                dataKey="deny"
                name="DENY"
                stroke="#e11d48"
                fill="#e11d48"
                fillOpacity={0.08}
                strokeWidth={1.75}
              />
              <Area
                type="monotone"
                dataKey="redact"
                name="REDACT"
                stroke="#d97706"
                fill="none"
                strokeWidth={1.5}
                strokeDasharray="4 2"
              />
              <Area
                type="monotone"
                dataKey="throttle"
                name="THROTTLE"
                stroke="#7c3aed"
                fill="none"
                strokeWidth={1.5}
                strokeDasharray="2 2"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
};
