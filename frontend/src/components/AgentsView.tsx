import React, { useEffect, useState } from 'react';
import {
  Bot,
  Plus,
  Key,
  Search,
  RefreshCw,
  ShieldOff,
  ShieldCheck,
  Copy,
  Check,
  AlertCircle,
  Filter
} from 'lucide-react';
import { api } from '../services/api';
import { Agent, SessionStatus } from '../types';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { StatusBadge } from './ui/DecisionBadge';
import { Modal } from './ui/Modal';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { EmptyState, TableSkeleton } from './ui/EmptyState';
import { ToastMessage } from './ui/Toast';

interface AgentsViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  session,
  onRequestLogin,
  onToast
}) => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>('all');

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [creating, setCreating] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newId, setNewId] = useState<string>('');
  const [newName, setNewName] = useState<string>('');
  const [newRole, setNewRole] = useState<string>('HR Specialist');
  const [newDesc, setNewDesc] = useState<string>('');
  const [newRateLimit, setNewRateLimit] = useState<number>(20);
  const [createdApiKey, setCreatedApiKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);

  // Rotate / Revoke confirmation state
  const [confirmAction, setConfirmAction] = useState<{
    type: 'revoke' | 'rotate' | 'activate';
    agent: Agent;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [rotatedKeyResult, setRotatedKeyResult] = useState<{
    agentId: string;
    key: string;
  } | null>(null);

  const loadAgents = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getAgents();
      setAgents(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load AI agents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      loadAgents();
    } else {
      setAgents([]);
      setLoading(false);
    }
  }, [session?.authenticated]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="AI Agent Identity Directory"
          description="Autonomous AI agent lifecycle, role assignments, and cryptographic credential governance"
        />
        <AuthBarrier
          title="Agent Management Authentication Required"
          description="Viewing, registering, revoking, and rotating credentials for autonomous AI agents requires verified administrator authorization."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const resetCreateForm = () => {
    setNewId('');
    setNewName('');
    setNewRole('HR Specialist');
    setNewDesc('');
    setNewRateLimit(20);
    setCreatedApiKey(null);
    setFormError(null);
    setCopiedKey(false);
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!/^[a-zA-Z0-9_-]+$/.test(newId.trim())) {
      setFormError('Agent identifier must contain only letters, numbers, hyphens, or underscores.');
      return;
    }

    try {
      setCreating(true);
      const res = await api.createAgent({
        id: newId.trim(),
        name: newName.trim(),
        role: newRole,
        description: newDesc.trim() || undefined,
        rate_limit_per_minute: Number(newRateLimit)
      });
      setCreatedApiKey(res.raw_api_key);
      await loadAgents();
      onToast?.({
        type: 'success',
        title: 'Agent registered',
        description: `${newName.trim()} (${newId.trim()}) is now active.`
      });
    } catch (err: any) {
      setFormError(err.message || 'Failed to register agent');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmSecurityAction = async () => {
    if (!confirmAction) return;
    const { type, agent } = confirmAction;

    try {
      setActionLoading(true);
      if (type === 'revoke') {
        await api.revokeAgent(agent.id);
        onToast?.({
          type: 'info',
          title: 'Agent credentials revoked',
          description: `${agent.id} can no longer execute tool calls.`
        });
      } else if (type === 'activate') {
        await api.updateAgent(agent.id, { is_active: true });
        onToast?.({
          type: 'success',
          title: 'Agent reactivated',
          description: `${agent.id} is active again.`
        });
      } else if (type === 'rotate') {
        const res = await api.rotateAgentKey(agent.id);
        setRotatedKeyResult({ agentId: agent.id, key: res.new_api_key });
        onToast?.({
          type: 'success',
          title: 'API key rotated',
          description: `Previous credential for ${agent.id} has been invalidated.`
        });
      }
      setConfirmAction(null);
      await loadAgents();
    } catch (err: any) {
      onToast?.({
        type: 'error',
        title: 'Action failed',
        description: err.message || 'Could not complete security action.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1500);
  };

  const filteredAgents = agents.filter((a) => {
    if (statusFilter === 'active' && !a.is_active) return false;
    if (statusFilter === 'revoked' && a.is_active) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      a.id.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Agent Identity Directory"
        description="Registered autonomous agents, cryptographic credentials, role assignments, and per-minute rate quotas"
        actions={
          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setShowCreateModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Register Agent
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
          className="p-3 rounded-md border text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-3 flex flex-wrap items-center gap-2.5 shadow-[var(--cp-shadow-sm)]">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search AI agents"
            placeholder="Search by agent name, identifier, or role..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md pl-8 pr-3 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
          <select
            aria-label="Filter by agent status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'revoked')}
            className="bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md px-2.5 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="revoked">Revoked Only</option>
          </select>
        </div>

        <button
          type="button"
          onClick={loadAgents}
          aria-label="Refresh agent list"
          className="p-1.5 bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] rounded-md text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Agents Table */}
      {loading && agents.length === 0 ? (
        <TableSkeleton rows={4} cols={7} />
      ) : filteredAgents.length === 0 ? (
        <EmptyState
          icon={<Bot className="w-5 h-5" />}
          title="No AI agents found"
          description="Register an autonomous agent to issue scoped cryptographic credentials and enforce least-privilege policies."
        />
      ) : (
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                <tr>
                  <th className="py-2.5 px-3">Agent Identity</th>
                  <th className="py-2.5 px-2.5">Identifier</th>
                  <th className="py-2.5 px-2.5">Role</th>
                  <th className="py-2.5 px-2.5">Quota</th>
                  <th className="py-2.5 px-2.5">Status</th>
                  <th className="py-2.5 px-2.5 hidden xl:table-cell">Registered</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cp-border)]">
                {filteredAgents.map((agent) => (
                  <tr key={agent.id} className="hover:bg-[var(--cp-surface-hover)] transition-colors">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-md bg-[var(--cp-accent-soft)] border border-[var(--cp-accent-border)] flex items-center justify-center text-[var(--cp-accent-text)] flex-shrink-0">
                          <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--cp-text)] whitespace-nowrap">{agent.name}</div>
                          {agent.description && (
                            <div className="text-[11px] text-[var(--cp-text-muted)] max-w-[160px] xl:max-w-[220px] truncate" title={agent.description}>
                              {agent.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <div className="font-mono text-[var(--cp-accent-text)]">{agent.id}</div>
                      {agent.api_key_prefix && (
                        <div className="text-[10px] font-mono text-[var(--cp-text-muted)] mt-0.5">
                          key: {agent.api_key_prefix}...
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[var(--cp-surface-2)] border border-[var(--cp-border)] text-[var(--cp-text)] font-medium text-[11px] whitespace-nowrap">
                        {agent.role}
                      </span>
                    </td>
                    <td className="py-3 px-2.5 font-mono tabular-nums text-[var(--cp-text-secondary)] whitespace-nowrap">
                      {agent.rate_limit_per_minute} req/min
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <StatusBadge active={agent.is_active} />
                    </td>
                    <td className="py-3 px-2.5 font-mono tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap text-[11px] hidden xl:table-cell">
                      {new Date(agent.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ type: 'rotate', agent })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[11px] font-medium text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] transition cursor-pointer"
                          title="Rotate cryptographic API key"
                        >
                          <Key className="w-3 h-3" style={{ color: 'var(--cp-warning-text)' }} aria-hidden="true" />
                          Rotate
                        </button>
                        {agent.is_active ? (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'revoke', agent })}
                            style={{
                              backgroundColor: 'var(--cp-danger-bg)',
                              borderColor: 'var(--cp-danger-border)',
                              color: 'var(--cp-danger-text)'
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-medium transition cursor-pointer"
                            title="Revoke agent credentials"
                          >
                            <ShieldOff className="w-3 h-3" aria-hidden="true" />
                            Revoke
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'activate', agent })}
                            style={{
                              backgroundColor: 'var(--cp-success-bg)',
                              borderColor: 'var(--cp-success-border)',
                              color: 'var(--cp-success-text)'
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-medium transition cursor-pointer"
                            title="Reactivate agent"
                          >
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            Reactivate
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
      )}

      {/* Register Agent Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Register Autonomous AI Agent"
        subtitle="Issue a salted SHA-256 credential bound to a specific role and rate limit"
        maxWidthClass="max-w-md"
        icon={<Bot className="w-4 h-4 text-[var(--cp-accent-text)]" />}
      >
        {createdApiKey ? (
          <div className="space-y-4">
            <div
              style={{
                backgroundColor: 'var(--cp-success-bg)',
                borderColor: 'var(--cp-success-border)',
                color: 'var(--cp-success-text)'
              }}
              className="p-3 border rounded-md text-xs leading-relaxed"
            >
              Agent registered successfully. Copy the cryptographic API key below—for security, it will not be displayed again.
            </div>
            <div>
              <label className="text-xs text-[var(--cp-text-secondary)] block mb-1.5 font-medium">
                Generated API Key Token
              </label>
              <div className="flex items-center gap-2 p-2.5 bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md">
                <code className="font-mono text-xs text-[var(--cp-text)] break-all flex-1 select-all">
                  {createdApiKey}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(createdApiKey)}
                  aria-label="Copy API key"
                  className="p-1.5 rounded bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[var(--cp-text-secondary)] cursor-pointer flex-shrink-0"
                >
                  {copiedKey ? (
                    <Check className="w-3.5 h-3.5" style={{ color: 'var(--cp-success-text)' }} />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="w-full py-2 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleCreateAgent} className="space-y-3.5">
            {formError && (
              <div
                role="alert"
                style={{
                  backgroundColor: 'var(--cp-danger-bg)',
                  borderColor: 'var(--cp-danger-border)',
                  color: 'var(--cp-danger-text)'
                }}
                className="p-3 rounded-md border text-xs"
              >
                {formError}
              </div>
            )}
            <div>
              <label htmlFor="agent-id" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Agent Identifier (slug)
              </label>
              <input
                id="agent-id"
                type="text"
                required
                placeholder="e.g. audit-agent-01"
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
            <div>
              <label htmlFor="agent-name" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Display Name
              </label>
              <input
                id="agent-name"
                type="text"
                required
                placeholder="e.g. Compliance Auditor Agent"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="agent-role" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                  Role Assignment
                </label>
                <select
                  id="agent-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
                >
                  <option value="HR Specialist">HR Specialist</option>
                  <option value="Financial Analyst">Financial Analyst</option>
                  <option value="External Guest">External Guest</option>
                  <option value="Security Auditor">Security Auditor</option>
                </select>
              </div>
              <div>
                <label htmlFor="agent-rate" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                  Rate Limit (req/min)
                </label>
                <input
                  id="agent-rate"
                  type="number"
                  min={1}
                  max={1000}
                  value={newRateLimit}
                  onChange={(e) => setNewRateLimit(Number(e.target.value))}
                  className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="agent-desc" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Description
              </label>
              <input
                id="agent-desc"
                type="text"
                placeholder="e.g. Authorized to inspect non-PII compliance records"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--cp-border)]">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3.5 py-1.5 bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[var(--cp-text-secondary)] rounded-md text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                {creating ? 'Registering...' : 'Register Agent'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Rotated Key Result Modal */}
      <Modal
        open={!!rotatedKeyResult}
        onClose={() => setRotatedKeyResult(null)}
        title="New Agent API Key Issued"
        subtitle={`Credential rotated for ${rotatedKeyResult?.agentId}`}
        maxWidthClass="max-w-md"
        icon={<Key className="w-4 h-4" style={{ color: 'var(--cp-warning-text)' }} />}
      >
        {rotatedKeyResult && (
          <div className="space-y-4">
            <div
              style={{
                backgroundColor: 'var(--cp-warning-bg)',
                borderColor: 'var(--cp-warning-border)',
                color: 'var(--cp-warning-text)'
              }}
              className="p-3 border rounded-md text-xs leading-relaxed"
            >
              The previous API key is now invalid. Store this new token securely; it will not be shown again.
            </div>
            <div className="flex items-center gap-2 p-2.5 bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md">
              <code className="font-mono text-xs text-[var(--cp-text)] break-all flex-1 select-all">
                {rotatedKeyResult.key}
              </code>
              <button
                type="button"
                onClick={() => copyText(rotatedKeyResult.key)}
                aria-label="Copy new API key"
                className="p-1.5 rounded bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[var(--cp-text-secondary)] cursor-pointer flex-shrink-0"
              >
                {copiedKey ? (
                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--cp-success-text)' }} />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRotatedKeyResult(null)}
              className="w-full py-2 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </Modal>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmSecurityAction}
        loading={actionLoading}
        variant={confirmAction?.type === 'revoke' ? 'danger' : 'warning'}
        title={
          confirmAction?.type === 'revoke'
            ? `Revoke Agent "${confirmAction.agent.id}"?`
            : confirmAction?.type === 'rotate'
            ? `Rotate API Key for "${confirmAction.agent.id}"?`
            : `Reactivate Agent "${confirmAction?.agent.id}"?`
        }
        description={
          confirmAction?.type === 'revoke'
            ? `This will immediately deactivate ${confirmAction.agent.name} and block all incoming tool calls using its credentials.`
            : confirmAction?.type === 'rotate'
            ? `A fresh cryptographic API key will be generated for ${confirmAction?.agent.name}.`
            : `This will restore active status for ${confirmAction?.agent.name}, allowing its existing credentials to evaluate policies again.`
        }
        consequence={
          confirmAction?.type === 'revoke'
            ? 'Any running autonomous workflow using this agent key will immediately receive DENY decisions.'
            : confirmAction?.type === 'rotate'
            ? 'The previous API key will be permanently invalidated as soon as rotation completes.'
            : 'Ensure the agent credentials have not been compromised before reactivating.'
        }
        confirmLabel={
          confirmAction?.type === 'revoke'
            ? 'Revoke Credentials'
            : confirmAction?.type === 'rotate'
            ? 'Rotate API Key'
            : 'Reactivate Agent'
        }
      />
    </div>
  );
};
