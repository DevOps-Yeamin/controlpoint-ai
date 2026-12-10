import React, { useCallback, useEffect, useState } from 'react';
import {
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
  AlertCircle,
  Calendar,
} from 'lucide-react';
import { api } from '../services/api';
import {
  AnalyticsGranularity,
  AnalyticsRangePreset,
  DashboardSummary,
  SecurityAnalyticsOverview,
  SessionStatus,
} from '../types';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { DecisionBadge } from './ui/DecisionBadge';
import { EmptyState, TableSkeleton } from './ui/EmptyState';
import { SecurityDecisionDonutChart } from './analytics/SecurityDecisionDonutChart';
import { AgentActivityChart } from './analytics/AgentActivityChart';
import { PolicyViolationTrendsChart } from './analytics/PolicyViolationTrendsChart';
import { MCPConnectionStatusPanel } from './analytics/MCPConnectionStatusPanel';
import { SecurityTestStatsPanel } from './analytics/SecurityTestStatsPanel';

interface DashboardViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onNavigate?: (tab: string) => void;
}

const RANGE_OPTIONS: Array<{ value: AnalyticsRangePreset; label: string }> = [
  { value: '24h', label: '24 Hours' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: 'all', label: 'All Time' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  session,
  onRequestLogin,
  onNavigate,
}) => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<SecurityAnalyticsOverview | null>(null);
  const [rangePreset, setRangePreset] = useState<AnalyticsRangePreset>('7d');
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('day');
  const [loading, setLoading] = useState<boolean>(true);
  const [probingMcp, setProbingMcp] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);

  const fetchAll = useCallback(
    async (probeMcp = false) => {
      try {
        setLoading(true);
        setError(null);
        const [summaryRes, analyticsRes] = await Promise.all([
          api.getDashboardSummary(),
          api.getAnalyticsOverview({
            range: rangePreset,
            granularity,
            probe_mcp: probeMcp,
          }),
        ]);
        setData(summaryRes);
        setAnalytics(analyticsRes);
      } catch (err: any) {
        setError(err.message || 'Failed to load security telemetry');
      } finally {
        setLoading(false);
      }
    },
    [rangePreset, granularity]
  );

  const handleRangeChange = (nextRange: AnalyticsRangePreset) => {
    setRangePreset(nextRange);
    setGranularity(nextRange === '24h' ? 'hour' : 'day');
  };

  const handleProbeMcp = async () => {
    try {
      setProbingMcp(true);
      const mcpStatus = await api.getMCPHealthStatus(true);
      setAnalytics((prev) => (prev ? { ...prev, mcp_status: mcpStatus } : prev));
    } catch (err: any) {
      setError(err.message || 'Failed to probe MCP servers');
    } finally {
      setProbingMcp(false);
    }
  };

  const handleImportJUnit = async (xmlContent: string) => {
    const imported = await api.importJUnitResults(xmlContent, 'pytest');
    setAnalytics((prev) =>
      prev
        ? {
            ...prev,
            security_tests: {
              ...imported,
              available: true,
              message: null,
            },
          }
        : prev
    );
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      fetchAll(false);
    } else {
      setData(null);
      setAnalytics(null);
      setLoading(false);
    }
  }, [session?.authenticated, fetchAll]);

  // Periodic MCP health status refresh using standard polling interval
  useEffect(() => {
    if (session && !session.authenticated) return;
    const interval = setInterval(async () => {
      try {
        const mcpStatus = await api.getMCPHealthStatus(false);
        setAnalytics((prev) => (prev ? { ...prev, mcp_status: mcpStatus } : prev));
      } catch {
        // Ignore background polling errors
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [session?.authenticated]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Security Analytics Dashboard"
          description="Deterministic policy enforcement telemetry, agent activity, MCP server health, and verification posture"
        />
        <AuthBarrier
          title="Security Dashboard Authentication Required"
          description="Administrative credentials are required to inspect real-time security enforcement metrics, active agents, policies, MCP health, and tamper-evident audit chains."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const total = data?.total_requests ?? 0;
  const pct = (val: number) => (total > 0 ? `${((val / total) * 100).toFixed(1)}%` : '0.0%');

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security Analytics Dashboard"
        description="Deterministic policy enforcement telemetry, agent activity, MCP health, and verification posture"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Analytics date range filter"
              className="inline-flex items-center rounded-md border border-[var(--cp-border)] bg-[var(--cp-surface)] p-0.5 text-xs"
            >
              <Calendar className="w-3.5 h-3.5 text-[var(--cp-text-muted)] mx-1.5" aria-hidden="true" />
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleRangeChange(opt.value)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer ${
                    rangePreset === opt.value
                      ? 'bg-[var(--cp-accent)] text-white'
                      : 'text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => fetchAll(false)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] rounded-md border border-[var(--cp-border)] text-xs font-medium transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--cp-danger-bg)',
            borderColor: 'var(--cp-danger-border)',
            color: 'var(--cp-danger-text)',
          }}
          className="p-3 rounded-md border text-xs flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchAll(false)}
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
            <span className="text-[11px] text-[var(--cp-text-muted)]">All-Time</span>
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

      {/* Primary Analytics Row: Decision Distribution + Agent Activity Over Time */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <SecurityDecisionDonutChart data={analytics?.decisions ?? null} loading={loading} />
        </div>
        <div className="lg:col-span-7">
          <AgentActivityChart
            data={analytics?.agent_activity ?? null}
            granularity={granularity}
            onGranularityChange={setGranularity}
            loading={loading}
          />
        </div>
      </div>

      {/* Secondary Analytics Row: Policy Violation Trends + MCP Server Health + Security Tests */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6">
          <PolicyViolationTrendsChart data={analytics?.policy_violations ?? null} loading={loading} />
        </div>
        <div className="lg:col-span-6 grid grid-cols-1 gap-5">
          <MCPConnectionStatusPanel
            data={analytics?.mcp_status ?? null}
            probing={probingMcp}
            onProbe={handleProbeMcp}
          />
          <SecurityTestStatsPanel
            data={analytics?.security_tests ?? null}
            onImportJUnit={handleImportJUnit}
          />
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
                                          : 'var(--cp-text-muted)',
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
