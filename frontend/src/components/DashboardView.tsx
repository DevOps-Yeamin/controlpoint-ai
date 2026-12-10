import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  EyeOff,
  Gauge,
  CheckCircle2,
  Hash,
  Activity,
  RefreshCw,
  Clock,
  Bot,
  Lock,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  AlertCircle
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LabelList
} from 'recharts';
import { api } from '../services/api';
import { DashboardSummary, SessionStatus } from '../types';
import { useTheme } from '../context/ThemeContext';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { DecisionBadge } from './ui/DecisionBadge';
import { EmptyState, TableSkeleton } from './ui/EmptyState';

interface DashboardViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onNavigate?: (tab: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  session,
  onRequestLogin,
  onNavigate
}) => {
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getDashboardSummary();
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load security telemetry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      fetchDashboard();
    } else {
      setData(null);
      setLoading(false);
    }
  }, [session?.authenticated]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Security Operations Overview"
          description="Deterministic policy enforcement telemetry, agent posture, and cryptographic audit integrity"
        />
        <AuthBarrier
          title="Security Dashboard Authentication Required"
          description="Administrative credentials are required to inspect real-time security enforcement metrics, active agents, policies, and tamper-evident audit chains."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const total = data?.total_requests ?? 0;
  const pct = (val: number) => (total > 0 ? `${((val / total) * 100).toFixed(1)}%` : '0.0%');

  const chartData = data
    ? [
        { name: 'Allowed', value: data.allowed_requests, color: '#10b981' },
        { name: 'Denied', value: data.denied_requests, color: '#e11d48' },
        { name: 'Redacted', value: data.redacted_requests, color: '#d97706' },
        { name: 'Throttled', value: data.throttled_requests, color: '#7c3aed' }
      ]
    : [];

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: resolvedTheme === 'dark' ? '#111827' : '#ffffff',
    borderColor: resolvedTheme === 'dark' ? '#334155' : '#cbd5e1',
    color: resolvedTheme === 'dark' ? '#f1f5f9' : '#0f172a',
    borderRadius: '6px',
    fontSize: '12px',
    boxShadow: 'var(--cp-shadow-lg)'
  };

  const axisColor = resolvedTheme === 'dark' ? '#94a3b8' : '#64748b';
  const gridColor = resolvedTheme === 'dark' ? '#1e293b' : '#e2e8f0';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security Operations Overview"
        description="Deterministic policy enforcement telemetry, agent posture, and cryptographic audit integrity"
        actions={
          <button
            type="button"
            onClick={fetchDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] rounded-md border border-[var(--cp-border)] text-xs font-medium transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--cp-danger-bg)',
            borderColor: 'var(--cp-danger-border)',
            color: 'var(--cp-danger-text)'
          }}
          className="p-3 rounded-md border text-xs flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchDashboard}
            className="px-2.5 py-1 rounded border border-current/25 font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Unified Telemetry Strip (Dense SIEM Bar) */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg shadow-[var(--cp-shadow-sm)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--cp-border)]">
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--cp-text-secondary)] font-medium">
            <span>Total Evaluated</span>
            <Activity className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-[var(--cp-text)] font-mono tabular-nums">
              {total}
            </span>
            <span className="text-[11px] text-[var(--cp-text-muted)]">100%</span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--cp-success-text)' }}>
            <span>Allowed</span>
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-[var(--cp-text)]">
              {data?.allowed_requests ?? 0}
            </span>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--cp-success-text)' }}>
              {pct(data?.allowed_requests ?? 0)}
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--cp-danger-text)' }}>
            <span>Denied</span>
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-[var(--cp-text)]">
              {data?.denied_requests ?? 0}
            </span>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--cp-danger-text)' }}>
              {pct(data?.denied_requests ?? 0)}
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--cp-warning-text)' }}>
            <span>Redacted</span>
            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-[var(--cp-text)]">
              {data?.redacted_requests ?? 0}
            </span>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--cp-warning-text)' }}>
              {pct(data?.redacted_requests ?? 0)}
            </span>
          </div>
        </div>

        <div className="p-4 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--cp-purple-text)' }}>
            <span>Throttled</span>
            <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-[var(--cp-text)]">
              {data?.throttled_requests ?? 0}
            </span>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--cp-purple-text)' }}>
              {pct(data?.throttled_requests ?? 0)}
            </span>
          </div>
        </div>
      </div>

      {/* Compact Governance Posture Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg px-4 py-3 flex items-center justify-between shadow-[var(--cp-shadow-sm)]">
          <div className="flex items-center gap-3">
            <Hash
              className="w-4 h-4 flex-shrink-0"
              style={{ color: data?.chain_integrity ? 'var(--cp-success-text)' : 'var(--cp-danger-text)' }}
              aria-hidden="true"
            />
            <div>
              <div className="text-[11px] text-[var(--cp-text-muted)] font-medium">Audit Hash-Chain</div>
              <div
                className="text-xs font-semibold"
                style={{ color: data?.chain_integrity ? 'var(--cp-success-text)' : 'var(--cp-danger-text)' }}
              >
                {loading && !data ? 'Verifying...' : data?.chain_integrity ? 'SHA-256 Verified' : 'Compromised'}
              </div>
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs text-[var(--cp-text-secondary)] hover:text-[var(--cp-accent-text)] inline-flex items-center gap-1 cursor-pointer"
            >
              Logs <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg px-4 py-3 flex items-center justify-between shadow-[var(--cp-shadow-sm)]">
          <div className="flex items-center gap-3">
            <Bot className="w-4 h-4 text-[var(--cp-accent-text)] flex-shrink-0" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-[var(--cp-text-muted)] font-medium">Active AI Agents</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {data?.active_agents ?? 0}
              </div>
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="text-xs text-[var(--cp-text-secondary)] hover:text-[var(--cp-accent-text)] inline-flex items-center gap-1 cursor-pointer"
            >
              Directory <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg px-4 py-3 flex items-center justify-between shadow-[var(--cp-shadow-sm)]">
          <div className="flex items-center gap-3">
            <Lock className="w-4 h-4 text-[var(--cp-accent-text)] flex-shrink-0" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-[var(--cp-text-muted)] font-medium">Enforced Policies</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {data?.active_policies ?? 0}
              </div>
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('policies')}
              className="text-xs text-[var(--cp-text-secondary)] hover:text-[var(--cp-accent-text)] inline-flex items-center gap-1 cursor-pointer"
            >
              Rules <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              Authorization Outcome Ratio
            </h2>
          </div>
          <div className="h-52 flex items-center justify-center relative">
            {chartData.every((d) => d.value === 0) ? (
              <div className="text-[var(--cp-text-muted)] text-xs text-center">
                No telemetry records yet. Execute requests in the Security Playground.
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={78}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                    >
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                    {total}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)]">
                    Total
                  </span>
                </div>
              </>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-4 pt-2 border-t border-[var(--cp-border)] text-xs">
            {chartData.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                <span className="text-[var(--cp-text-secondary)]">
                  {item.name}:{' '}
                  <strong className="text-[var(--cp-text)] font-mono tabular-nums">{item.value}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <Gauge className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              Enforcement Breakdown
            </h2>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 20, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="name" stroke={axisColor} fontSize={11} tickLine={false} />
                <YAxis stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {chartData.map((entry, index) => (
                    <Cell key={`bar-${index}`} fill={entry.color} />
                  ))}
                  <LabelList
                    dataKey="value"
                    position="top"
                    fill={axisColor}
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-[var(--cp-text-muted)] text-center pt-2 border-t border-[var(--cp-border)]">
            Live tool-call decisions recorded in tamper-evident audit storage
          </p>
        </div>
      </div>

      {/* Live Security Decision Stream */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
        <div className="px-4 py-3 border-b border-[var(--cp-border)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)]">
              Recent Security Events
            </h2>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs text-[var(--cp-accent-text)] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              Investigate in Audit Logs <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        {loading && !data ? (
          <div className="p-4">
            <TableSkeleton rows={5} cols={6} />
          </div>
        ) : !data?.recent_events || data.recent_events.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Activity className="w-5 h-5" />}
              title="No security events recorded yet"
              description="Simulate an AI agent tool call in the Security Playground to observe deterministic policy enforcement."
              action={
                onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('playground')}
                    className="px-3.5 py-1.5 rounded-md bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Open Security Playground
                  </button>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                <tr>
                  <th className="py-2.5 px-3 w-8" aria-label="Expand row" />
                  <th className="py-2.5 px-3">Seq</th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Agent</th>
                  <th className="py-2.5 px-3">Tool</th>
                  <th className="py-2.5 px-3">Decision</th>
                  <th className="py-2.5 px-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cp-border)]">
                {data.recent_events.map((ev) => {
                  const isExpanded = expandedSeq === ev.sequence_number;
                  return (
                    <React.Fragment key={ev.sequence_number}>
                      <tr
                        onClick={() => setExpandedSeq(isExpanded ? null : ev.sequence_number)}
                        className="hover:bg-[var(--cp-surface-hover)] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3 text-[var(--cp-text-muted)]">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--cp-text-muted)]">
                          #{ev.sequence_number}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--cp-text-secondary)] whitespace-nowrap font-mono tabular-nums text-[11px]">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-medium text-[var(--cp-text)]">{ev.agent_id}</div>
                          <div className="text-[10px] text-[var(--cp-text-muted)]">{ev.agent_role}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[var(--cp-accent-text)] whitespace-nowrap">
                          {ev.tool_name}
                          <span className="text-[var(--cp-text-muted)]">.{ev.operation}</span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <DecisionBadge decision={ev.decision} />
                        </td>
                        <td className="py-2.5 px-3 text-[var(--cp-text-secondary)]">
                          <div className="max-w-[180px] xl:max-w-[300px] truncate" title={ev.reason}>
                            {ev.reason}
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[var(--cp-surface-2)]">
                          <td colSpan={7} className="px-5 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                              <div className="space-y-2 min-w-0">
                                <div>
                                  <span className="text-[10px] font-semibold text-[var(--cp-text-muted)] uppercase tracking-wider">
                                    Full Enforcement Reason
                                  </span>
                                  <p className="text-[var(--cp-text)] mt-1 leading-relaxed break-words">{ev.reason}</p>
                                </div>
                                <div className="flex flex-wrap gap-6 pt-1">
                                  <div>
                                    <span className="text-[10px] text-[var(--cp-text-muted)] uppercase block">
                                      Requested Fields
                                    </span>
                                    <span className="font-mono text-[var(--cp-text-secondary)]">
                                      {ev.requested_fields?.length ? ev.requested_fields.join(', ') : '—'}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] text-[var(--cp-text-muted)] uppercase block">
                                      Redacted Fields
                                    </span>
                                    <span
                                      className="font-mono"
                                      style={{
                                        color: ev.redacted_fields?.length
                                          ? 'var(--cp-warning-text)'
                                          : 'var(--cp-text-muted)'
                                      }}
                                    >
                                      {ev.redacted_fields?.length ? ev.redacted_fields.join(', ') : 'None'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="min-w-0 space-y-1.5 font-mono text-[11px] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-md p-3 overflow-hidden">
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[var(--cp-text-muted)] whitespace-nowrap flex-shrink-0">Entry Hash:</span>
                                  <span className="text-[var(--cp-accent-text)] truncate min-w-0" title={ev.entry_hash}>
                                    {ev.entry_hash}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[var(--cp-text-muted)] whitespace-nowrap flex-shrink-0">Prev Hash:</span>
                                  <span className="text-[var(--cp-text-secondary)] truncate min-w-0" title={ev.prev_entry_hash}>
                                    {ev.prev_entry_hash}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[var(--cp-text-muted)] whitespace-nowrap flex-shrink-0">Payload Hash:</span>
                                  <span className="text-[var(--cp-text-secondary)] truncate min-w-0" title={ev.request_payload_hash}>
                                    {ev.request_payload_hash}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
