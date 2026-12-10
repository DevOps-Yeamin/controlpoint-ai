import React, { useEffect, useState } from 'react';
import {
  Network,
  Server,
  Wrench,
  Database,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Activity,
  AlertCircle,
  MessageSquareCode,
  PlugZap
} from 'lucide-react';
import { api } from '../services/api';
import { MCPOverview, MCPServerInfo, SessionStatus } from '../types';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { DecisionBadge } from './ui/DecisionBadge';
import { Modal } from './ui/Modal';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { EmptyState, TableSkeleton } from './ui/EmptyState';
import { ToastMessage } from './ui/Toast';

interface MCPViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const MCPView: React.FC<MCPViewProps> = ({ session, onRequestLogin, onToast }) => {
  const [data, setData] = useState<MCPOverview | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'inventory' | 'tools' | 'resources' | 'events'>('inventory');
  const [testingId, setTestingId] = useState<string | null>(null);

  // Register External MCP Server Modal
  const [showRegister, setShowRegister] = useState<boolean>(false);
  const [regId, setRegId] = useState<string>('');
  const [regName, setRegName] = useState<string>('');
  const [regTransport, setRegTransport] = useState<'streamable-http' | 'stdio'>('streamable-http');
  const [regEndpoint, setRegEndpoint] = useState<string>('');
  const [regArgs, setRegArgs] = useState<string>('');
  const [regReuse, setRegReuse] = useState<string>('');
  const [regError, setRegError] = useState<string | null>(null);
  const [registering, setRegistering] = useState<boolean>(false);

  // Delete external server confirmation
  const [deleteTarget, setDeleteTarget] = useState<MCPServerInfo | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // Execute Tool Modal
  const [execTarget, setExecTarget] = useState<{ server_id: string; tool_name: string } | null>(null);
  const [execArgsText, setExecArgsText] = useState<string>('{}');
  const [execAgentId, setExecAgentId] = useState<string>('');
  const [execApiKey, setExecApiKey] = useState<string>('');
  const [execEnforceAuth, setExecEnforceAuth] = useState<boolean>(false);
  const [execLoading, setExecLoading] = useState<boolean>(false);
  const [execResult, setExecResult] = useState<any>(null);

  const loadOverview = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getMCPOverview();
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load MCP governance overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      loadOverview();
    } else {
      setData(null);
      setLoading(false);
    }
  }, [session?.authenticated]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="MCP Governance & Server Registry"
          description="Model Context Protocol servers, dynamic tool discovery, transports, and security-enforced execution"
        />
        <AuthBarrier
          title="MCP Governance Authentication Required"
          description="Inspecting MCP server inventories, testing live protocol connections, and executing MCP tools requires verified administrator authorization."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const handleTestConnection = async (serverId: string) => {
    try {
      setTestingId(serverId);
      const res = await api.testMCPServer(serverId);
      await loadOverview();
      if (res.ok) {
        onToast?.({
          type: 'success',
          title: `MCP handshake succeeded: ${serverId}`,
          description: `Discovered ${res.server.tool_count} tools, ${res.server.resource_count} resources, ${res.server.prompt_count} prompts.`
        });
      } else {
        onToast?.({
          type: 'error',
          title: `Connection failed: ${serverId}`,
          description: res.error || 'Could not complete MCP initialize handshake.'
        });
      }
    } catch (err: any) {
      onToast?.({
        type: 'error',
        title: 'MCP test error',
        description: err.message
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleRegisterServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    try {
      setRegistering(true);
      await api.registerMCPServer({
        id: regId.trim(),
        name: regName.trim(),
        transport: regTransport,
        endpoint_or_command: regEndpoint.trim(),
        args: regArgs.split(',').map((s) => s.trim()).filter(Boolean),
        auth_required: true,
        reuse_projects: regReuse.split(',').map((s) => s.trim()).filter(Boolean)
      });
      setShowRegister(false);
      setRegId('');
      setRegName('');
      setRegEndpoint('');
      setRegArgs('');
      setRegReuse('');
      await loadOverview();
      onToast?.({
        type: 'success',
        title: 'External MCP server registered',
        description: 'Click "Test & Discover" to verify connectivity and load its tools.'
      });
    } catch (err: any) {
      setRegError(err.message || 'Registration failed');
    } finally {
      setRegistering(false);
    }
  };

  const handleDeleteServer = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await api.deleteMCPServer(deleteTarget.id);
      setDeleteTarget(null);
      await loadOverview();
      onToast?.({ type: 'info', title: 'External MCP server removed' });
    } catch (err: any) {
      onToast?.({ type: 'error', title: 'Delete failed', description: err.message });
    } finally {
      setDeleting(false);
    }
  };

  const handleExecuteTool = async () => {
    if (!execTarget) return;
    try {
      setExecLoading(true);
      setExecResult(null);
      const parsed = JSON.parse(execArgsText || '{}');
      const res = await api.executeMCPTool({
        server_id: execTarget.server_id,
        tool_name: execTarget.tool_name,
        arguments: parsed,
        agent_id: execAgentId.trim() || undefined,
        api_key: execApiKey.trim() || undefined,
        enforce_agent_auth: execEnforceAuth
      });
      setExecResult(res);
      await loadOverview();
    } catch (err: any) {
      setExecResult({ ok: false, error: err.message || 'MCP tool call failed' });
    } finally {
      setExecLoading(false);
    }
  };

  const stats = data?.endpoint_stats;

  const statusPill = (status: string) => {
    const s = (status || '').toLowerCase();
    const isGood = s === 'connected' || s === 'ready' || s === 'enforced' || s === 'authenticated';
    const isErr = s === 'error';
    const bg = isGood ? 'var(--cp-success-bg)' : isErr ? 'var(--cp-danger-bg)' : 'var(--cp-warning-bg)';
    const border = isGood ? 'var(--cp-success-border)' : isErr ? 'var(--cp-danger-border)' : 'var(--cp-warning-border)';
    const color = isGood ? 'var(--cp-success-text)' : isErr ? 'var(--cp-danger-text)' : 'var(--cp-warning-text)';
    return (
      <span
        style={{ backgroundColor: bg, borderColor: border, color }}
        className="inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold uppercase whitespace-nowrap"
      >
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="MCP Governance & Server Registry"
        description="Real Model Context Protocol servers, dynamic tool discovery, transports, and security-enforced execution"
        actions={
          <>
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] text-[var(--cp-text-secondary)] rounded-md border border-[var(--cp-border)] text-xs font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setRegError(null);
                setShowRegister(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Register External Server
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
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Unified Endpoint Statistics Strip */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg shadow-[var(--cp-shadow-sm)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--cp-border)]">
        {[
          { label: 'MCP Servers', value: stats?.total_servers ?? 0, sub: `${stats?.built_servers_count ?? 0} built · ${stats?.external_servers_count ?? 0} ext` },
          { label: 'Registered Tools', value: stats?.total_tools ?? 0, sub: 'Discovered via MCP' },
          { label: 'Resources', value: stats?.total_resources ?? 0, sub: 'security://* URIs' },
          { label: 'Prompts', value: stats?.total_prompts ?? 0, sub: 'Governance templates' },
          { label: 'Transports', value: data?.transports.length ?? 2, sub: 'STDIO + Streamable HTTP' },
          { label: 'MCP Audit Events', value: stats?.mcp_audit_events_count ?? 0, sub: 'SHA-256 logged' }
        ].map((item) => (
          <div key={item.label} className="p-3.5">
            <div className="text-[11px] text-[var(--cp-text-secondary)] font-medium">{item.label}</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[var(--cp-text)] mt-1">
              {item.value}
            </div>
            <div className="text-[10px] text-[var(--cp-text-muted)] mt-0.5 truncate">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-1.5 inline-flex flex-wrap gap-1 shadow-[var(--cp-shadow-sm)]" role="tablist">
        {[
          { id: 'inventory', label: 'Server Inventory & Transports', Icon: Server },
          { id: 'tools', label: `Tool Registry (${data?.tool_registry.length ?? 0})`, Icon: Wrench },
          { id: 'resources', label: `Resources & Prompts (${(data?.resource_registry.length ?? 0) + (data?.prompt_registry.length ?? 0)})`, Icon: Database },
          { id: 'events', label: `MCP Audit Logs (${data?.recent_mcp_events.length ?? 0})`, Icon: Activity }
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id as any)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
              activeTab === id
                ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] border border-[var(--cp-accent-border)]'
                : 'text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] border border-transparent'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {loading && !data ? (
        <TableSkeleton rows={4} cols={6} />
      ) : activeTab === 'inventory' ? (
        <div className="space-y-5">
          {/* Built & External Server Inventory Table */}
          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
            <div className="px-4 py-3 border-b border-[var(--cp-border)] flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
                <Network className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                MCP Server Inventory (Built &amp; External)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                  <tr>
                    <th className="py-2.5 px-3.5">Server</th>
                    <th className="py-2.5 px-2.5">Origin</th>
                    <th className="py-2.5 px-2.5">Protocol</th>
                    <th className="py-2.5 px-2.5">Transport</th>
                    <th className="py-2.5 px-2.5">Capabilities</th>
                    <th className="py-2.5 px-2.5">Connection</th>
                    <th className="py-2.5 px-2.5">Auth</th>
                    <th className="py-2.5 px-2.5">Last Verified</th>
                    <th className="py-2.5 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cp-border)]">
                  {data?.servers.map((srv) => (
                    <tr key={srv.id} className="hover:bg-[var(--cp-surface-hover)] transition-colors">
                      <td className="py-3 px-3.5">
                        <div className="font-medium text-[var(--cp-text)] whitespace-nowrap">{srv.name}</div>
                        <div className="text-[10px] font-mono text-[var(--cp-accent-text)] mt-0.5">
                          {srv.id}
                          {srv.http_endpoint ? ` · ${srv.http_endpoint}` : ''}
                        </div>
                        {srv.reuse_projects.length > 0 && (
                          <div className="text-[10px] text-[var(--cp-text-muted)] mt-0.5">
                            Reuse: {srv.reuse_projects.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-[var(--cp-surface-2)] border border-[var(--cp-border)] font-mono text-[10px] uppercase text-[var(--cp-text-secondary)]">
                          {srv.origin_type}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 font-mono text-[11px] text-[var(--cp-text-secondary)] whitespace-nowrap">
                        {srv.protocol_version}
                      </td>
                      <td className="py-3 px-2.5 font-mono text-[11px] text-[var(--cp-text)] whitespace-nowrap">
                        {srv.transport}
                      </td>
                      <td className="py-3 px-2.5 font-mono tabular-nums text-[11px] text-[var(--cp-text-secondary)] whitespace-nowrap">
                        {srv.tool_count}T / {srv.resource_count}R / {srv.prompt_count}P
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">{statusPill(srv.connection_status)}</td>
                      <td className="py-3 px-2.5 whitespace-nowrap">{statusPill(srv.auth_status)}</td>
                      <td className="py-3 px-2.5 font-mono tabular-nums text-[10px] text-[var(--cp-text-muted)] whitespace-nowrap">
                        {srv.last_connected_at ? new Date(srv.last_connected_at).toLocaleTimeString() : 'Not tested'}
                      </td>
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTestConnection(srv.id)}
                            disabled={testingId === srv.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[11px] font-medium text-[var(--cp-text)] cursor-pointer disabled:opacity-50"
                          >
                            <PlugZap className={`w-3 h-3 text-[var(--cp-accent-text)] ${testingId === srv.id ? 'animate-pulse' : ''}`} />
                            {testingId === srv.id ? 'Testing...' : 'Test & Discover'}
                          </button>
                          {srv.origin_type === 'external' && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(srv)}
                              style={{
                                backgroundColor: 'var(--cp-danger-bg)',
                                borderColor: 'var(--cp-danger-border)',
                                color: 'var(--cp-danger-text)'
                              }}
                              className="p-1 rounded border cursor-pointer"
                              title="Remove external server"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Transport & Client Configuration */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-3 shadow-[var(--cp-shadow-sm)]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)]">
                Transport Configuration
              </h3>
              <div className="space-y-2">
                {data?.transports.map((t) => (
                  <div key={t.name} className="p-3 rounded-md bg-[var(--cp-surface-2)] border border-[var(--cp-border)] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[var(--cp-text)] font-mono">{t.name}</div>
                      <div className="text-[11px] text-[var(--cp-text-secondary)] mt-0.5">{t.usage}</div>
                    </div>
                    {statusPill(t.status)}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-3 shadow-[var(--cp-shadow-sm)]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)]">
                MCP Client Connections
              </h3>
              <div className="space-y-2">
                {data?.client_connections.map((c) => (
                  <div key={c.client_name} className="p-3 rounded-md bg-[var(--cp-surface-2)] border border-[var(--cp-border)] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[var(--cp-text)] font-mono">{c.client_name}</div>
                      <div className="text-[11px] text-[var(--cp-text-secondary)] mt-0.5">
                        SDK: {c.sdk} · Transports: {c.transports.join(', ')}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--cp-success-text)' }}>
                      <ShieldCheck className="w-3.5 h-3.5" /> Auth Enforced
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'tools' ? (
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                <tr>
                  <th className="py-2.5 px-4">MCP Tool Name</th>
                  <th className="py-2.5 px-3">Server</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-4 text-right">Execute</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cp-border)]">
                {data?.tool_registry.map((tool) => (
                  <tr key={`${tool.server_id}:${tool.name}`} className="hover:bg-[var(--cp-surface-hover)] transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-[var(--cp-accent-text)] whitespace-nowrap">
                      {tool.name}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[var(--cp-text-secondary)] whitespace-nowrap">
                      {tool.server_id}
                    </td>
                    <td className="py-3 px-3 text-[var(--cp-text-secondary)] max-w-md truncate" title={tool.description}>
                      {tool.description || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setExecTarget({ server_id: tool.server_id, tool_name: tool.name });
                          setExecArgsText('{}');
                          setExecResult(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" /> Run Tool
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'resources' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
            <div className="px-4 py-3 border-b border-[var(--cp-border)] text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)]">
              MCP Resource Registry
            </div>
            <div className="divide-y divide-[var(--cp-border)]">
              {data?.resource_registry.map((r) => (
                <div key={`${r.server_id}:${r.uri}`} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-semibold text-[var(--cp-accent-text)]">{r.uri}</div>
                    <div className="text-[11px] text-[var(--cp-text-muted)] mt-0.5">{r.server_id}</div>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--cp-surface-2)] border border-[var(--cp-border)] text-[var(--cp-text-secondary)]">
                    {r.mime_type}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
            <div className="px-4 py-3 border-b border-[var(--cp-border)] text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <MessageSquareCode className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" />
              MCP Prompt Registry
            </div>
            <div className="divide-y divide-[var(--cp-border)]">
              {data?.prompt_registry.map((p) => (
                <div key={`${p.server_id}:${p.name}`} className="p-3.5">
                  <div className="font-mono text-xs font-semibold text-[var(--cp-text)]">{p.name}</div>
                  <div className="text-[11px] text-[var(--cp-text-secondary)] mt-0.5">{p.description}</div>
                  <div className="text-[10px] font-mono text-[var(--cp-text-muted)] mt-1">
                    Args: {p.arguments.length ? p.arguments.join(', ') : 'none'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* MCP Security Events & Audit Logs */
        !data?.recent_mcp_events || data.recent_mcp_events.length === 0 ? (
          <EmptyState
            icon={<Activity className="w-5 h-5" />}
            title="No MCP audit events recorded yet"
            description="Execute an MCP tool from the Tool Registry tab or via an external MCP client to record tamper-evident SHA-256 audit events."
          />
        ) : (
          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                  <tr>
                    <th className="py-2.5 px-3">Seq</th>
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">Agent</th>
                    <th className="py-2.5 px-3">MCP Tool</th>
                    <th className="py-2.5 px-3">Decision</th>
                    <th className="py-2.5 px-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cp-border)]">
                  {data.recent_mcp_events.map((ev) => (
                    <tr key={ev.sequence_number} className="hover:bg-[var(--cp-surface-hover)]">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--cp-text-muted)]">#{ev.sequence_number}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-[var(--cp-text-secondary)] whitespace-nowrap">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[var(--cp-text)] whitespace-nowrap">{ev.agent_id}</td>
                      <td className="py-2.5 px-3 font-mono text-[var(--cp-accent-text)] whitespace-nowrap">{ev.tool_name}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap"><DecisionBadge decision={ev.decision} /></td>
                      <td className="py-2.5 px-3 text-[var(--cp-text-secondary)]">
                        <div className="max-w-md truncate" title={ev.reason}>{ev.reason}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Register External MCP Server Modal */}
      <Modal
        open={showRegister}
        onClose={() => setShowRegister(false)}
        title="Register External MCP Server"
        subtitle="Connect an external STDIO or Streamable HTTP MCP server for governance and tool discovery"
        maxWidthClass="max-w-md"
        icon={<Server className="w-4 h-4 text-[var(--cp-accent-text)]" />}
      >
        <form onSubmit={handleRegisterServer} className="space-y-3">
          {regError && (
            <div
              role="alert"
              style={{ backgroundColor: 'var(--cp-danger-bg)', borderColor: 'var(--cp-danger-border)', color: 'var(--cp-danger-text)' }}
              className="p-2.5 rounded border text-xs"
            >
              {regError}
            </div>
          )}
          <div>
            <label htmlFor="mcp-reg-id" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">Server ID</label>
            <input id="mcp-reg-id" required value={regId} onChange={(e) => setRegId(e.target.value)} placeholder="e.g. external-github-mcp" className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)] font-mono" />
          </div>
          <div>
            <label htmlFor="mcp-reg-name" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">Display Name</label>
            <input id="mcp-reg-name" required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="e.g. External GitHub MCP" className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)]" />
          </div>
          <div>
            <label htmlFor="mcp-reg-transport" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">Transport</label>
            <select id="mcp-reg-transport" value={regTransport} onChange={(e) => setRegTransport(e.target.value as any)} className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)]">
              <option value="streamable-http">streamable-http</option>
              <option value="stdio">stdio</option>
            </select>
          </div>
          <div>
            <label htmlFor="mcp-reg-ep" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
              {regTransport === 'stdio' ? 'Command' : 'Streamable HTTP URL'}
            </label>
            <input id="mcp-reg-ep" required value={regEndpoint} onChange={(e) => setRegEndpoint(e.target.value)} placeholder={regTransport === 'stdio' ? 'python' : 'http://127.0.0.1:8001/mcp'} className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)] font-mono" />
          </div>
          {regTransport === 'stdio' && (
            <div>
              <label htmlFor="mcp-reg-args" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">Args (comma-separated)</label>
              <input id="mcp-reg-args" value={regArgs} onChange={(e) => setRegArgs(e.target.value)} placeholder="-m, my_mcp_server" className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)] font-mono" />
            </div>
          )}
          <div>
            <label htmlFor="mcp-reg-reuse" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">Reusing Projects (comma-separated)</label>
            <input id="mcp-reg-reuse" value={regReuse} onChange={(e) => setRegReuse(e.target.value)} placeholder="ControlPoint-AI" className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)]" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--cp-border)]">
            <button type="button" onClick={() => setShowRegister(false)} className="px-3 py-1.5 rounded-md bg-[var(--cp-surface-2)] border border-[var(--cp-border)] text-xs text-[var(--cp-text-secondary)] cursor-pointer">Cancel</button>
            <button type="submit" disabled={registering} className="px-4 py-1.5 rounded-md bg-[var(--cp-accent)] text-white text-xs font-semibold cursor-pointer">
              {registering ? 'Registering...' : 'Register'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Execute MCP Tool Modal */}
      <Modal
        open={!!execTarget}
        onClose={() => setExecTarget(null)}
        title={`Execute MCP Tool: ${execTarget?.tool_name}`}
        subtitle={`Target server: ${execTarget?.server_id}`}
        maxWidthClass="max-w-lg"
        icon={<Play className="w-4 h-4 text-[var(--cp-accent-text)]" />}
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="mcp-exec-args" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">Tool Arguments (JSON)</label>
            <textarea id="mcp-exec-args" rows={5} value={execArgsText} onChange={(e) => setExecArgsText(e.target.value)} className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md p-2.5 text-xs font-mono text-[var(--cp-text)]" />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--cp-text-secondary)] cursor-pointer">
            <input type="checkbox" checked={execEnforceAuth} onChange={(e) => setExecEnforceAuth(e.target.checked)} />
            Enforce Agent Identity Authorization (Fail-Closed)
          </label>
          {execEnforceAuth && (
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="agent_id (e.g. hr-agent-01)" value={execAgentId} onChange={(e) => setExecAgentId(e.target.value)} className="bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-2.5 py-1.5 text-xs font-mono text-[var(--cp-text)]" />
              <input type="password" placeholder="agent api_key" value={execApiKey} onChange={(e) => setExecApiKey(e.target.value)} className="bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-2.5 py-1.5 text-xs font-mono text-[var(--cp-text)]" />
            </div>
          )}
          <button type="button" onClick={handleExecuteTool} disabled={execLoading} className="w-full py-2 rounded-md bg-[var(--cp-accent)] text-white text-xs font-semibold cursor-pointer">
            {execLoading ? 'Executing via MCP...' : 'Invoke Tool via MCP Client'}
          </button>
          {execResult && (
            <pre className="bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md p-3 text-[11px] font-mono text-[var(--cp-text)] overflow-x-auto max-h-56">
              {JSON.stringify(execResult, null, 2)}
            </pre>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteServer}
        loading={deleting}
        variant="danger"
        title={`Remove External MCP Server "${deleteTarget?.name}"?`}
        description={`Removing ${deleteTarget?.id} will unregister its discovered tools from the ControlPoint-AI MCP governance registry.`}
        confirmLabel="Remove Server"
      />
    </div>
  );
};
