import React from 'react';
import { Network, RefreshCw, CheckCircle2, AlertTriangle, HelpCircle, PlugZap } from 'lucide-react';
import { MCPConnectionState, MCPStatusAnalytics } from '../../types';

interface MCPConnectionStatusPanelProps {
  data: MCPStatusAnalytics | null;
  probing?: boolean;
  onProbe: () => void;
}

const STATE_BADGE: Record<
  MCPConnectionState,
  { label: string; bg: string; border: string; text: string; icon: React.ReactNode }
> = {
  connected: {
    label: 'Connected',
    bg: 'var(--cp-success-bg)',
    border: 'var(--cp-success-border)',
    text: 'var(--cp-success-text)',
    icon: <CheckCircle2 className="w-3 h-3" aria-hidden="true" />,
  },
  disconnected: {
    label: 'Disconnected',
    bg: 'var(--cp-warning-bg)',
    border: 'var(--cp-warning-border)',
    text: 'var(--cp-warning-text)',
    icon: <PlugZap className="w-3 h-3" aria-hidden="true" />,
  },
  unavailable: {
    label: 'Unavailable',
    bg: 'var(--cp-danger-bg)',
    border: 'var(--cp-danger-border)',
    text: 'var(--cp-danger-text)',
    icon: <AlertTriangle className="w-3 h-3" aria-hidden="true" />,
  },
  unknown: {
    label: 'Unknown',
    bg: 'var(--cp-surface-2)',
    border: 'var(--cp-border)',
    text: 'var(--cp-text-muted)',
    icon: <HelpCircle className="w-3 h-3" aria-hidden="true" />,
  },
};

export const MCPConnectionStatusPanel: React.FC<MCPConnectionStatusPanelProps> = ({
  data,
  probing = false,
  onProbe,
}) => {
  const servers = data?.servers ?? [];

  return (
    <section
      aria-label="MCP Server Connection Status"
      className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)] flex flex-col justify-between"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
            <Network className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            MCP Server Connection Status
          </h2>
          <p className="text-[11px] text-[var(--cp-text-muted)] mt-0.5">
            Live protocol health for built-in ControlPoint MCP servers ({data?.connected_count ?? 0}/
            {data?.total_servers ?? 3} verified)
          </p>
        </div>

        <button
          type="button"
          onClick={onProbe}
          disabled={probing}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--cp-border)] bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] text-[11px] font-medium text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] transition cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${probing ? 'animate-spin' : ''}`} aria-hidden="true" />
          {probing ? 'Probing...' : 'Probe MCP'}
        </button>
      </div>

      <div className="space-y-2.5">
        {servers.length === 0 ? (
          <div className="text-xs text-[var(--cp-text-muted)] py-6 text-center">
            Loading MCP server health...
          </div>
        ) : (
          servers.map((srv) => {
            const badge = STATE_BADGE[srv.status] || STATE_BADGE.unknown;
            return (
              <div
                key={srv.server_id}
                className="p-3 rounded-md border border-[var(--cp-border)] bg-[var(--cp-surface-2)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--cp-text)] font-mono truncate">
                      {srv.server_id}
                    </div>
                    <div className="text-[11px] text-[var(--cp-text-muted)] truncate">
                      Transport: <span className="text-[var(--cp-text-secondary)]">{srv.transport}</span>
                    </div>
                  </div>
                  <span
                    style={{
                      backgroundColor: badge.bg,
                      borderColor: badge.border,
                      color: badge.text,
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold flex-shrink-0"
                  >
                    {badge.icon}
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cp-text-muted)] pt-1 border-t border-[var(--cp-border)]/60">
                  <span>
                    Last Check:{' '}
                    <span className="font-mono tabular-nums text-[var(--cp-text-secondary)]">
                      {srv.last_checked_at ? new Date(srv.last_checked_at).toLocaleTimeString() : 'Never'}
                    </span>
                  </span>
                  <span>
                    Latency:{' '}
                    <span className="font-mono tabular-nums text-[var(--cp-text-secondary)]">
                      {srv.latency_ms !== null ? `${srv.latency_ms} ms` : 'Unmeasured'}
                    </span>
                  </span>
                </div>

                {srv.last_error && (
                  <div
                    role="note"
                    className="text-[11px] px-2 py-1 rounded border"
                    style={{
                      backgroundColor: 'var(--cp-danger-bg)',
                      borderColor: 'var(--cp-danger-border)',
                      color: 'var(--cp-danger-text)',
                    }}
                  >
                    Error: {srv.last_error}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
