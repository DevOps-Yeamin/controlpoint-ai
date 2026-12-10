import React, { useEffect, useState } from 'react';
import {
  FileText,
  Search,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Filter,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  AlertCircle,
  Calendar
} from 'lucide-react';
import { api } from '../services/api';
import { AuditLog, AuditChainVerifyResponse, SessionStatus } from '../types';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { DecisionBadge } from './ui/DecisionBadge';
import { EmptyState, TableSkeleton } from './ui/EmptyState';
import { ToastMessage } from './ui/Toast';

interface AuditLogsViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({
  session,
  onRequestLogin,
  onToast
}) => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [agentFilter, setAgentFilter] = useState<string>('');
  const [decisionFilter, setDecisionFilter] = useState<string>('');
  const [dateRange, setDateRange] = useState<'all' | '1h' | '24h' | '7d'>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const [verifyStatus, setVerifyStatus] = useState<AuditChainVerifyResponse | null>(null);
  const [verifying, setVerifying] = useState<boolean>(false);

  const loadLogs = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getAuditLogs(agentFilter.trim() || undefined, decisionFilter || undefined);
      setLogs(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  const verifyChain = async (showToast = false) => {
    try {
      setVerifying(true);
      const res = await api.verifyAuditChain();
      setVerifyStatus(res);
      if (showToast && onToast) {
        onToast({
          type: res.is_valid ? 'success' : 'error',
          title: res.is_valid ? 'Hash-chain integrity verified' : 'Hash-chain verification failed',
          description: res.is_valid
            ? `Verified ${res.verified_records} sequential audit blocks.`
            : res.error_message || 'Tampering detected in audit log sequence.'
        });
      }
    } catch (err: any) {
      if (showToast && onToast) {
        onToast({
          type: 'error',
          title: 'Verification error',
          description: err.message || 'Could not verify audit hash-chain'
        });
      }
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      loadLogs();
      verifyChain(false);
    } else {
      setLogs([]);
      setVerifyStatus(null);
      setLoading(false);
    }
  }, [session?.authenticated, agentFilter, decisionFilter]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Audit Logs & Forensic Trail"
          description="Append-only, SHA-256 hash-chained tamper-evident record of all AI agent interactions"
        />
        <AuthBarrier
          title="Audit Log Authentication Required"
          description="Tamper-evident audit logs and cryptographic chain verification contain sensitive operational records and require verified administrator authorization."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedHash(val);
    setTimeout(() => setCopiedHash(null), 1500);
  };

  const nowMs = Date.now();
  const rangeMs =
    dateRange === '1h'
      ? 3600 * 1000
      : dateRange === '24h'
      ? 24 * 3600 * 1000
      : dateRange === '7d'
      ? 7 * 24 * 3600 * 1000
      : null;

  const filteredLogs = logs.filter((l) => {
    if (rangeMs !== null) {
      const ts = new Date(l.timestamp).getTime();
      if (Number.isFinite(ts) && nowMs - ts > rangeMs) return false;
    }
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      l.agent_id.toLowerCase().includes(term) ||
      l.agent_role.toLowerCase().includes(term) ||
      l.tool_name.toLowerCase().includes(term) ||
      l.reason.toLowerCase().includes(term) ||
      l.entry_hash.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Logs & Forensic Trail"
        description="Immutable, SHA-256 hash-chained security event log proving every policy decision and redaction"
        actions={
          <button
            type="button"
            onClick={() => verifyChain(true)}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white rounded-md text-xs font-semibold transition cursor-pointer"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} aria-hidden="true" />
            {verifying ? 'Verifying Hashes...' : 'Verify Hash-Chain'}
          </button>
        }
      />

      {verifyStatus && (
        <div
          role="status"
          style={{
            backgroundColor: verifyStatus.is_valid ? 'var(--cp-success-bg)' : 'var(--cp-danger-bg)',
            borderColor: verifyStatus.is_valid ? 'var(--cp-success-border)' : 'var(--cp-danger-border)'
          }}
          className="px-4 py-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {verifyStatus.is_valid ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--cp-success-text)' }} aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--cp-danger-text)' }} aria-hidden="true" />
            )}
            <div>
              <span className="font-semibold text-[var(--cp-text)]">
                {verifyStatus.is_valid
                  ? 'Cryptographic Hash-Chain Integrity Verified'
                  : 'Cryptographic Hash-Chain Broken'}
              </span>
              <span className="text-[var(--cp-text-secondary)] ml-2">
                {verifyStatus.is_valid
                  ? `(${verifyStatus.verified_records} sequential blocks verified from genesis)`
                  : verifyStatus.error_message}
              </span>
            </div>
          </div>
          <span
            style={{
              color: verifyStatus.is_valid ? 'var(--cp-success-text)' : 'var(--cp-danger-text)',
              borderColor: verifyStatus.is_valid ? 'var(--cp-success-border)' : 'var(--cp-danger-border)'
            }}
            className="font-mono text-[10px] px-2 py-0.5 rounded border font-semibold self-start sm:self-center flex-shrink-0"
          >
            {verifyStatus.is_valid ? 'CHAIN VALID' : 'COMPROMISED'}
          </span>
        </div>
      )}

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
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-3 flex flex-wrap items-center gap-2.5 shadow-[var(--cp-shadow-sm)]">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search audit logs"
            placeholder="Search agent, tool, reason, or entry hash..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md pl-8 pr-3 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          />
        </div>

        <input
          type="text"
          aria-label="Filter by agent ID"
          placeholder="Agent ID..."
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md px-2.5 py-1.5 text-xs text-[var(--cp-text)] font-mono w-32 focus:outline-none focus:border-[var(--cp-accent)]"
        />

        <div className="flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
          <select
            aria-label="Filter by decision"
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value)}
            className="bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md px-2.5 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          >
            <option value="">All Decisions</option>
            <option value="ALLOW">ALLOW</option>
            <option value="DENY">DENY</option>
            <option value="REDACT">REDACT</option>
            <option value="THROTTLE">THROTTLE</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
          <select
            aria-label="Filter by time range"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as 'all' | '1h' | '24h' | '7d')}
            className="bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md px-2.5 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          >
            <option value="all">All Time</option>
            <option value="1h">Last 1 Hour</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
          </select>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="p-1.5 bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] rounded-md text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] transition cursor-pointer"
          title="Refresh audit logs"
          aria-label="Refresh audit logs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Logs Table */}
      {loading && logs.length === 0 ? (
        <TableSkeleton rows={6} cols={6} />
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No matching audit records"
          description="Adjust your search query, time range, or decision filters, or execute a request in the Security Playground."
        />
      ) : (
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                <tr>
                  <th className="py-2.5 px-3 w-8" aria-label="Expand row" />
                  <th className="py-2.5 px-3">Block</th>
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Agent & Role</th>
                  <th className="py-2.5 px-3">Tool & Op</th>
                  <th className="py-2.5 px-3">Decision</th>
                  <th className="py-2.5 px-3">Redactions</th>
                  <th className="py-2.5 px-3">Enforcement Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cp-border)]">
                {filteredLogs.map((log) => {
                  const isExpanded = expandedSeq === log.sequence_number;
                  return (
                    <React.Fragment key={log.sequence_number}>
                      <tr
                        onClick={() => setExpandedSeq(isExpanded ? null : log.sequence_number)}
                        className="hover:bg-[var(--cp-surface-hover)] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-2.5 text-[var(--cp-text-muted)]">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono tabular-nums font-semibold text-[var(--cp-text)] whitespace-nowrap">
                          #{log.sequence_number}
                        </td>
                        <td className="py-2.5 px-2.5 text-[var(--cp-text-secondary)] whitespace-nowrap font-mono tabular-nums text-[11px]">
                          <div>{new Date(log.timestamp).toLocaleTimeString()}</div>
                          <div className="text-[10px] text-[var(--cp-text-muted)]">
                            {new Date(log.timestamp).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <div className="font-medium text-[var(--cp-text)]">{log.agent_id}</div>
                          <div className="text-[10px] text-[var(--cp-text-muted)]">{log.agent_role}</div>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-[var(--cp-accent-text)] whitespace-nowrap">
                          {log.tool_name}
                          <span className="text-[var(--cp-text-muted)]">.{log.operation}</span>
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <DecisionBadge decision={log.decision} />
                        </td>
                        <td className="py-2.5 px-2.5">
                          {log.redacted_fields && log.redacted_fields.length > 0 ? (
                            <div className="max-w-[110px] truncate font-mono text-[11px]" style={{ color: 'var(--cp-warning-text)' }} title={log.redacted_fields.join(', ')}>
                              {log.redacted_fields.join(', ')}
                            </div>
                          ) : (
                            <span className="text-[var(--cp-text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 text-[var(--cp-text-secondary)]">
                          <div className="max-w-[160px] xl:max-w-[260px] truncate" title={log.reason}>
                            {log.reason}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[var(--cp-surface-2)]">
                          <td colSpan={8} className="px-5 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                              <div className="space-y-2.5 min-w-0">
                                <div>
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cp-text-muted)]">
                                    Full Policy Decision Explanation
                                  </span>
                                  <p className="text-[var(--cp-text)] mt-1 leading-relaxed break-words">{log.reason}</p>
                                </div>
                                <div className="flex flex-wrap gap-6 pt-1">
                                  <div>
                                    <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)] block">
                                      Requested Fields
                                    </span>
                                    <span className="font-mono text-[var(--cp-text-secondary)]">
                                      {log.requested_fields?.length ? log.requested_fields.join(', ') : 'None'}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)] block">
                                      Redacted Fields
                                    </span>
                                    <span
                                      className="font-mono"
                                      style={{
                                        color: log.redacted_fields?.length
                                          ? 'var(--cp-warning-text)'
                                          : 'var(--cp-text-muted)'
                                      }}
                                    >
                                      {log.redacted_fields?.length ? log.redacted_fields.join(', ') : 'None'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="min-w-0 bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-md p-3 space-y-2 font-mono text-[11px] overflow-hidden">
                                <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--cp-text-muted)]">
                                  Cryptographic Hash-Chain Proof
                                </div>
                                {[
                                  { label: 'Entry Hash', val: log.entry_hash, accent: true },
                                  { label: 'Prev Hash', val: log.prev_entry_hash, accent: false },
                                  { label: 'Request Hash', val: log.request_payload_hash, accent: false },
                                  { label: 'Response Hash', val: log.response_payload_hash, accent: false }
                                ].map((row) => (
                                  <div key={row.label} className="flex items-center justify-between gap-2 min-w-0">
                                    <span className="text-[var(--cp-text-muted)] whitespace-nowrap flex-shrink-0">
                                      {row.label}:
                                    </span>
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end">
                                      <span
                                        className={`truncate min-w-0 ${
                                          row.accent
                                            ? 'text-[var(--cp-accent-text)]'
                                            : 'text-[var(--cp-text-secondary)]'
                                        }`}
                                        title={row.val}
                                      >
                                        {row.val}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCopy(row.val);
                                        }}
                                        aria-label={`Copy ${row.label}`}
                                        className="text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] p-1 rounded hover:bg-[var(--cp-surface-hover)] cursor-pointer flex-shrink-0"
                                      >
                                        {copiedHash === row.val ? (
                                          <Check className="w-3.5 h-3.5" style={{ color: 'var(--cp-success-text)' }} />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                ))}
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
        </div>
      )}
    </div>
  );
};
