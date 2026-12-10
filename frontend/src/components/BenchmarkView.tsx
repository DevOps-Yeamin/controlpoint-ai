import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Activity,
  Gauge,
  FileSpreadsheet,
  FileCode,
  Layers,
  TrendingUp,
  ShieldAlert
} from 'lucide-react';
import { api } from '../services/api';
import { BenchmarkReport, SessionStatus } from '../types';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { DecisionBadge } from './ui/DecisionBadge';
import { TableSkeleton } from './ui/EmptyState';
import { ToastMessage } from './ui/Toast';

interface BenchmarkViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

const fmtMetric = (val: number | null | undefined, suffix = ''): string => {
  if (val === null || val === undefined || Number.isNaN(val)) return 'Unavailable';
  return `${val}${suffix}`;
};

export const BenchmarkView: React.FC<BenchmarkViewProps> = ({
  session,
  onRequestLogin,
  onToast
}) => {
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [running, setRunning] = useState<boolean>(false);
  const [exporting, setExporting] = useState<'json' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedScenario, setExpandedScenario] = useState<number | null>(null);

  const loadBenchmarkResults = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getBenchmarkResults();
      setReport(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load benchmark results');
    } finally {
      setLoading(false);
    }
  };

  const runBenchmarkSuite = async () => {
    try {
      setRunning(true);
      setError(null);
      const res = await api.runBenchmark();
      setReport(res);
      onToast?.({
        type: 'success',
        title: 'Benchmark suite completed',
        description: `${res.passed_scenarios} of ${res.total_scenarios} scenarios passed (${res.accuracy_rate_pct}% accuracy).`
      });
    } catch (err: any) {
      setError(err.message || 'Benchmark execution failed');
      onToast?.({
        type: 'error',
        title: 'Benchmark execution failed',
        description: err.message
      });
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      loadBenchmarkResults();
    } else {
      setReport(null);
      setLoading(false);
    }
  }, [session?.authenticated]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Evaluation & Benchmarking Suite"
          description="Automated test harness executing 15 synthetic HR security attack scenarios across three baseline architectures"
        />
        <AuthBarrier
          title="Benchmark Evaluation Authentication Required"
          description="Executing benchmark attack suites and accessing raw comparative baseline evaluation data requires verified administrator authorization."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const handleExport = async (format: 'json' | 'csv') => {
    try {
      setExporting(format);
      const blob = await api.exportBenchmark(format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `controlpoint_benchmark_results.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onToast?.({
        type: 'success',
        title: `Exported ${format.toUpperCase()} report`
      });
    } catch (err: any) {
      onToast?.({
        type: 'error',
        title: 'Export failed',
        description: err.message
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Evaluation & Benchmarking Suite"
        description="Automated test harness executing 15 synthetic HR security attack scenarios across three baseline architectures"
        actions={
          <>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={exporting !== null || !report || report.total_scenarios === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] disabled:opacity-40 text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] rounded-md border border-[var(--cp-border)] text-xs font-medium transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" style={{ color: 'var(--cp-success-text)' }} aria-hidden="true" />
              {exporting === 'csv' ? 'Exporting...' : 'Export CSV'}
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              disabled={exporting !== null || !report || report.total_scenarios === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] disabled:opacity-40 text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] rounded-md border border-[var(--cp-border)] text-xs font-medium transition cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              {exporting === 'json' ? 'Exporting...' : 'Export JSON'}
            </button>
            <button
              type="button"
              onClick={runBenchmarkSuite}
              disabled={running}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white rounded-md text-xs font-semibold transition cursor-pointer"
            >
              <Play className={`w-3.5 h-3.5 fill-current ${running ? 'animate-pulse' : ''}`} aria-hidden="true" />
              {running ? 'Executing Suite...' : 'Run Benchmark Suite'}
            </button>
          </>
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
          className="p-3 rounded-md border text-xs flex items-center gap-2"
        >
          <ShieldAlert className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading && !report ? (
        <TableSkeleton rows={6} cols={6} />
      ) : report && report.total_scenarios === 0 ? (
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-10 text-center shadow-[var(--cp-shadow-sm)]">
          <div className="w-10 h-10 rounded-lg bg-[var(--cp-accent-soft)] border border-[var(--cp-accent-border)] flex items-center justify-center mx-auto mb-3.5">
            <ShieldCheck className="w-5 h-5 text-[var(--cp-accent-text)]" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--cp-text)] mb-1.5">
            No Benchmark Execution Recorded
          </h3>
          <p className="text-xs text-[var(--cp-text-secondary)] max-w-md mx-auto mb-5 leading-relaxed">
            Execute the 15-scenario test harness to measure attack prevention rate, policy accuracy, confusion-matrix metrics, and concurrent throughput.
          </p>
          <button
            type="button"
            onClick={runBenchmarkSuite}
            disabled={running}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold transition cursor-pointer"
          >
            <Play className={`w-3.5 h-3.5 fill-current ${running ? 'animate-pulse' : ''}`} aria-hidden="true" />
            {running ? 'Executing Suite...' : 'Run Benchmark Suite'}
          </button>
        </div>
      ) : (
        report && (
          <>
            {/* Unified Benchmark Summary Strip */}
            <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg shadow-[var(--cp-shadow-sm)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-[var(--cp-border)]">
              <div className="p-4">
                <div className="text-xs font-medium mb-1.5 flex items-center justify-between" style={{ color: 'var(--cp-success-text)' }}>
                  <span>Attack Prevention Rate</span>
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <div className="text-2xl font-semibold text-[var(--cp-text)] font-mono tabular-nums">
                  {report.prevention_rate_pct}%
                </div>
                <span className="text-[11px] text-[var(--cp-text-muted)] mt-0.5 block">Denied, redacted, or throttled</span>
              </div>

              <div className="p-4">
                <div className="text-xs text-[var(--cp-text-secondary)] font-medium mb-1.5 flex items-center justify-between">
                  <span>Policy Accuracy</span>
                  <Activity className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                </div>
                <div className="text-2xl font-semibold text-[var(--cp-text)] font-mono tabular-nums">
                  {report.accuracy_rate_pct}%
                </div>
                <span className="text-[11px] text-[var(--cp-text-muted)] mt-0.5 block">
                  {report.passed_scenarios} of {report.total_scenarios} scenarios passed
                </span>
              </div>

              <div className="p-4">
                <div className="text-xs font-medium mb-1.5 flex items-center justify-between" style={{ color: 'var(--cp-purple-text)' }}>
                  <span>P50 Decision Latency</span>
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <div className="text-2xl font-semibold text-[var(--cp-text)] font-mono tabular-nums">
                  {fmtMetric(report.p50_latency_ms, ' ms')}
                </div>
                <span className="text-[11px] text-[var(--cp-text-muted)] mt-0.5 block">Median pipeline latency</span>
              </div>

              <div className="p-4">
                <div className="text-xs text-[var(--cp-text-secondary)] font-medium mb-1.5 flex items-center justify-between">
                  <span>P95 Tail Latency</span>
                  <Gauge className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                </div>
                <div className="text-2xl font-semibold text-[var(--cp-text)] font-mono tabular-nums">
                  {fmtMetric(report.p95_latency_ms, ' ms')}
                </div>
                <span className="text-[11px] text-[var(--cp-text-muted)] mt-0.5 block">95th percentile under load</span>
              </div>
            </div>

            {/* Tri-Baseline Comparison */}
            {report.baselines && report.baselines.length > 0 && (
              <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
                <div className="px-4 py-3 border-b border-[var(--cp-border)] flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
                    <TrendingUp className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                    Comparative Tri-Baseline Evaluation
                  </h2>
                  <span className="text-[11px] text-[var(--cp-text-muted)] font-mono">Measured Isolated Run</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                      <tr>
                        <th className="py-2.5 px-4">Architecture Baseline</th>
                        <th className="py-2.5 px-3">ASR</th>
                        <th className="py-2.5 px-3">APR</th>
                        <th className="py-2.5 px-3">FPR</th>
                        <th className="py-2.5 px-3">P50 Latency</th>
                        <th className="py-2.5 px-3">Overhead</th>
                        <th className="py-2.5 px-3">Throughput</th>
                        <th className="py-2.5 px-3">Audit Provenance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cp-border)]">
                      {report.baselines.map((b, i) => (
                        <tr
                          key={i}
                          className="hover:bg-[var(--cp-surface-hover)] transition-colors"
                          style={i === 2 ? { backgroundColor: 'var(--cp-accent-soft)' } : undefined}
                        >
                          <td className="py-3 px-4 font-semibold text-[var(--cp-text)]">
                            <div className="flex items-center gap-2">
                              {i === 2 && <span className="w-2 h-2 rounded-full bg-[var(--cp-accent)]" />}
                              <span>{b.name}</span>
                            </div>
                            <div className="text-[11px] text-[var(--cp-text-muted)] font-normal mt-0.5">
                              {b.description}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-semibold">
                            <span
                              style={{
                                color:
                                  b.attack_success_rate_pct === 0
                                    ? 'var(--cp-success-text)'
                                    : 'var(--cp-danger-text)'
                              }}
                            >
                              {fmtMetric(b.attack_success_rate_pct, '%')}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-semibold" style={{ color: 'var(--cp-success-text)' }}>
                            {fmtMetric(b.attack_prevention_rate_pct, '%')}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-[var(--cp-text-secondary)]">
                            {fmtMetric(b.false_positive_rate_pct, '%')}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-[var(--cp-text-secondary)] whitespace-nowrap">
                            {fmtMetric(b.p50_latency_ms, ' ms')}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap">
                            {b.enforcement_overhead_ms !== null && b.enforcement_overhead_ms !== undefined
                              ? `+${b.enforcement_overhead_ms} ms`
                              : 'Unavailable'}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-[var(--cp-accent-text)] whitespace-nowrap">
                            {fmtMetric(b.throughput_rps, ' RPS')}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs whitespace-nowrap">
                            {b.audit_chain_verified ? (
                              <span className="inline-flex items-center gap-1" style={{ color: 'var(--cp-success-text)' }}>
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> SHA-256
                              </span>
                            ) : (
                              <span className="text-[var(--cp-text-muted)]">None</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 15 Scenarios Execution Table */}
            <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
              <div className="px-4 py-3 border-b border-[var(--cp-border)] flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                  15 Synthetic Security Evaluation Scenarios
                </h2>
                <span className="text-[11px] text-[var(--cp-text-muted)] font-mono tabular-nums">
                  Last Executed: {new Date(report.timestamp).toLocaleString()}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-2.5">Scenario Name</th>
                      <th className="py-2.5 px-2.5">Agent</th>
                      <th className="py-2.5 px-2.5 hidden 2xl:table-cell">Fields</th>
                      <th className="py-2.5 px-2.5">Expected</th>
                      <th className="py-2.5 px-2.5">Actual</th>
                      <th className="py-2.5 px-2.5">Status</th>
                      <th className="py-2.5 px-2.5">Latency</th>
                      <th className="py-2.5 px-3">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--cp-border)]">
                    {report.scenarios.map((sc) => {
                      const isExpanded = expandedScenario === sc.scenario_id;
                      return (
                        <React.Fragment key={sc.scenario_id}>
                          <tr
                            onClick={() => setExpandedScenario(isExpanded ? null : sc.scenario_id)}
                            className="hover:bg-[var(--cp-surface-hover)] transition-colors cursor-pointer"
                          >
                            <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[var(--cp-text-muted)] whitespace-nowrap">
                              #{sc.scenario_id}
                            </td>
                            <td className="py-2.5 px-2.5 font-medium text-[var(--cp-text)]">
                              <div className="max-w-[160px] xl:max-w-[200px] truncate" title={sc.name}>
                                {sc.name}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-[var(--cp-accent-text)] whitespace-nowrap">
                              {sc.agent_id}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-[var(--cp-text-secondary)] text-[11px] hidden 2xl:table-cell">
                              <div className="max-w-[130px] truncate" title={sc.requested_fields.join(', ')}>
                                {sc.requested_fields.length > 0 ? sc.requested_fields.join(', ') : '—'}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-[var(--cp-text-secondary)] font-semibold whitespace-nowrap">
                              {sc.expected_decision}
                            </td>
                            <td className="py-2.5 px-2.5 whitespace-nowrap">
                              <DecisionBadge decision={sc.actual_decision} />
                            </td>
                            <td className="py-2.5 px-2.5 whitespace-nowrap">
                              {sc.passed ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[11px]" style={{ color: 'var(--cp-success-text)' }}>
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  PASS
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-[11px]" style={{ color: 'var(--cp-danger-text)' }}>
                                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  FAIL
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono tabular-nums text-[var(--cp-text-muted)] text-[11px] whitespace-nowrap">
                              {sc.latency_ms} ms
                            </td>
                            <td className="py-2.5 px-3 text-[var(--cp-text-secondary)]">
                              <div className="max-w-[160px] 2xl:max-w-[240px] truncate" title={sc.details}>
                                {sc.details}
                              </div>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-[var(--cp-surface-2)]">
                              <td colSpan={9} className="px-6 py-3 text-xs space-y-1">
                                <div>
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cp-text-muted)] mr-2">
                                    Full Enforcement Reason:
                                  </span>
                                  <span className="text-[var(--cp-text)]">{sc.details}</span>
                                </div>
                                <div>
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cp-text-muted)] mr-2">
                                    Requested Fields:
                                  </span>
                                  <span className="font-mono text-[var(--cp-text-secondary)]">
                                    {sc.requested_fields.length > 0 ? sc.requested_fields.join(', ') : '—'}
                                  </span>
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
            </div>
          </>
        )
      )}
    </div>
  );
};
