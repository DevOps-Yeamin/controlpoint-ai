import React, { useEffect, useState } from 'react';
import {
  Lock,
  Plus,
  ShieldCheck,
  ShieldAlert,
  Search,
  Table2,
  SlidersHorizontal,
  Trash2,
  Power,
  AlertCircle
} from 'lucide-react';
import { api } from '../services/api';
import { Policy, SessionStatus } from '../types';
import { AuthBarrier } from './AuthBarrier';
import { PageHeader } from './ui/PageHeader';
import { StatusBadge } from './ui/DecisionBadge';
import { Modal } from './ui/Modal';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { EmptyState, TableSkeleton } from './ui/EmptyState';
import { ToastMessage } from './ui/Toast';

interface PoliciesViewProps {
  session?: SessionStatus;
  onRequestLogin?: () => void;
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const PoliciesView: React.FC<PoliciesViewProps> = ({
  session,
  onRequestLogin,
  onToast
}) => {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [viewMode, setViewMode] = useState<'admin' | 'matrix'>('admin');
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(null);

  // Create modal state
  const [showModal, setShowModal] = useState<boolean>(false);
  const [creating, setCreating] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [id, setId] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [version, setVersion] = useState<string>('v1.0.0');
  const [targetRole, setTargetRole] = useState<string>('HR Specialist');
  const [targetTool, setTargetTool] = useState<string>('employee_directory');
  const [allowedOps, setAllowedOps] = useState<string>('read, query');
  const [allowedFields, setAllowedFields] = useState<string>('employee_id, name, department');
  const [deniedFields, setDeniedFields] = useState<string>('salary, national_id');
  const [description, setDescription] = useState<string>('');

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<Policy | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const loadPolicies = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getPolicies();
      setPolicies(res);
      if (res.length > 0 && !selectedPolicyId) {
        setSelectedPolicyId(res[0].id);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load policies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session === undefined || session.authenticated) {
      loadPolicies();
    } else {
      setPolicies([]);
      setSelectedPolicyId(null);
      setLoading(false);
    }
  }, [session?.authenticated]);

  if (session && !session.authenticated) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Policies & Tool Permissions"
          description="Deterministic Type-3 authorization rules, least-privilege scopes, and field redaction schemas"
        />
        <AuthBarrier
          title="Policy Management Authentication Required"
          description="Configuring and modifying deterministic security policies requires verified administrator authorization."
          onRequestLogin={onRequestLogin}
        />
      </div>
    );
  }

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!/^[a-zA-Z0-9_-]+$/.test(id.trim())) {
      setFormError('Policy identifier must contain only letters, numbers, hyphens, or underscores.');
      return;
    }

    try {
      setCreating(true);
      const ops = allowedOps.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const allowed = allowedFields.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const denied = deniedFields.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

      const created = await api.createPolicy({
        id: id.trim(),
        name: name.trim(),
        version: version.trim(),
        target_role: targetRole.trim(),
        target_tool: targetTool.trim(),
        allowed_operations: ops,
        allowed_fields: allowed,
        denied_fields: denied,
        default_action: 'DENY',
        description: description.trim() || undefined
      });
      setShowModal(false);
      setId('');
      setName('');
      setDescription('');
      await loadPolicies();
      if (created?.id) setSelectedPolicyId(created.id);
      onToast?.({
        type: 'success',
        title: 'Security policy created',
        description: `${name.trim()} is now enforced by the Policy Engine.`
      });
    } catch (err: any) {
      setFormError(err.message || 'Failed to create policy');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (policy: Policy) => {
    try {
      await api.updatePolicy(policy.id, { is_active: !policy.is_active });
      await loadPolicies();
      onToast?.({
        type: 'info',
        title: policy.is_active ? 'Policy paused' : 'Policy activated',
        description: `${policy.name} is now ${policy.is_active ? 'inactive' : 'enforced'}.`
      });
    } catch (err: any) {
      onToast?.({
        type: 'error',
        title: 'Failed to update policy',
        description: err.message
      });
    }
  };

  const handleDeletePolicy = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await api.deletePolicy(deleteTarget.id);
      onToast?.({
        type: 'info',
        title: 'Policy deleted',
        description: `${deleteTarget.name} has been removed.`
      });
      if (selectedPolicyId === deleteTarget.id) {
        setSelectedPolicyId(null);
      }
      setDeleteTarget(null);
      await loadPolicies();
    } catch (err: any) {
      onToast?.({
        type: 'error',
        title: 'Failed to delete policy',
        description: err.message
      });
    } finally {
      setDeleting(false);
    }
  };

  const filteredPolicies = policies.filter((p) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.target_role.toLowerCase().includes(q) ||
      p.target_tool.toLowerCase().includes(q)
    );
  });

  const selectedPolicy =
    filteredPolicies.find((p) => p.id === selectedPolicyId) || filteredPolicies[0] || null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Policies & Tool Permissions"
        description="Deterministic Type-3 policies with default-deny enforcement and field-level redaction"
        actions={
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-white rounded-md text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Create Policy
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

      {/* Search & Mode Switcher */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 shadow-[var(--cp-shadow-sm)]">
        <div className="flex-1 min-w-[220px] relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search policies"
            placeholder="Search by policy name, role, or target tool..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md pl-8 pr-3 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          />
        </div>

        <div
          className="inline-flex rounded-md bg-[var(--cp-surface-2)] border border-[var(--cp-border)] p-0.5"
          role="tablist"
          aria-label="Policy workspace view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'admin'}
            onClick={() => setViewMode('admin')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition cursor-pointer ${
              viewMode === 'admin'
                ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-xs'
                : 'text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            Policy Inspector
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'matrix'}
            onClick={() => setViewMode('matrix')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition cursor-pointer ${
              viewMode === 'matrix'
                ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-xs'
                : 'text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)]'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
            Permission Matrix
          </button>
        </div>
      </div>

      {loading && policies.length === 0 ? (
        <TableSkeleton rows={4} cols={6} />
      ) : filteredPolicies.length === 0 ? (
        <EmptyState
          icon={<Lock className="w-5 h-5" />}
          title="No security policies found"
          description="Create a Type-3 policy to define allowed operations, permitted fields, and explicitly denied sensitive attributes."
        />
      ) : viewMode === 'matrix' ? (
        /* Tool Permission Matrix */
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--cp-surface-2)] text-[var(--cp-text-muted)] uppercase font-mono text-[10px] border-b border-[var(--cp-border)]">
                <tr>
                  <th className="py-2.5 px-4">Target Role</th>
                  <th className="py-2.5 px-4">Target Tool</th>
                  <th className="py-2.5 px-4">Allowed Operations</th>
                  <th className="py-2.5 px-4">Permitted Fields</th>
                  <th className="py-2.5 px-4">Denied / Redacted Fields</th>
                  <th className="py-2.5 px-4">Fallback</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cp-border)]">
                {filteredPolicies.map((policy) => (
                  <tr key={policy.id} className="hover:bg-[var(--cp-surface-hover)] transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-[var(--cp-text)]">{policy.target_role}</div>
                      <div className="text-[10px] font-mono text-[var(--cp-text-muted)]">
                        {policy.id} ({policy.version})
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--cp-accent-text)] whitespace-nowrap">
                      {policy.target_tool}
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--cp-text-secondary)]">
                      {policy.allowed_operations.join(', ') || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {policy.allowed_fields.map((f) => (
                          <span
                            key={f}
                            style={{
                              backgroundColor: 'var(--cp-success-bg)',
                              color: 'var(--cp-success-text)',
                              borderColor: 'var(--cp-success-border)'
                            }}
                            className="px-1.5 py-0.5 rounded border font-mono text-[10px]"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {policy.denied_fields.length > 0 ? (
                          policy.denied_fields.map((f) => (
                            <span
                              key={f}
                              style={{
                                backgroundColor: 'var(--cp-danger-bg)',
                                color: 'var(--cp-danger-text)',
                                borderColor: 'var(--cp-danger-border)'
                              }}
                              className="px-1.5 py-0.5 rounded border font-mono text-[10px]"
                            >
                              {f}
                            </span>
                          ))
                        ) : (
                          <span className="text-[var(--cp-text-muted)]">—</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        style={{
                          backgroundColor: 'var(--cp-danger-bg)',
                          color: 'var(--cp-danger-text)',
                          borderColor: 'var(--cp-danger-border)'
                        }}
                        className="inline-flex items-center px-2 py-0.5 rounded border font-mono text-[10px] font-semibold"
                      >
                        {policy.default_action}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge active={policy.is_active} activeLabel="Enforced" inactiveLabel="Paused" />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(policy)}
                          title={policy.is_active ? 'Pause policy' : 'Activate policy'}
                          className="p-1.5 rounded bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[var(--cp-text-secondary)] cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(policy)}
                          title="Delete policy"
                          style={{
                            backgroundColor: 'var(--cp-danger-bg)',
                            borderColor: 'var(--cp-danger-border)',
                            color: 'var(--cp-danger-text)'
                          }}
                          className="p-1.5 rounded border cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Master-Detail Policy Administration Layout */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Policy List */}
          <div className="lg:col-span-5 bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg overflow-hidden shadow-[var(--cp-shadow-sm)]">
            <div className="px-4 py-2.5 bg-[var(--cp-surface-2)] border-b border-[var(--cp-border)] flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cp-text-muted)]">
                Registered Policies ({filteredPolicies.length})
              </span>
            </div>
            <div className="divide-y divide-[var(--cp-border)] max-h-[560px] overflow-y-auto">
              {filteredPolicies.map((policy) => {
                const isSelected = selectedPolicy?.id === policy.id;
                return (
                  <button
                    key={policy.id}
                    type="button"
                    onClick={() => setSelectedPolicyId(policy.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      isSelected
                        ? 'bg-[var(--cp-accent-soft)] border-l-2 border-l-[var(--cp-accent)] ring-1 ring-inset ring-[var(--cp-accent-border)]'
                        : 'hover:bg-[var(--cp-surface-hover)] border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--cp-text)] truncate">
                        {policy.name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--cp-text-muted)] mt-0.5 truncate">
                        {policy.target_role} → {policy.target_tool}
                      </div>
                    </div>
                    <StatusBadge active={policy.is_active} activeLabel="Enforced" inactiveLabel="Paused" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Policy Configuration Inspector */}
          <div className="lg:col-span-7 bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-5 shadow-[var(--cp-shadow-sm)]">
            {selectedPolicy ? (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4 border-b border-[var(--cp-border)] pb-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] border border-[var(--cp-accent-border)]">
                        {selectedPolicy.id}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--cp-text-muted)]">
                        {selectedPolicy.version}
                      </span>
                      <StatusBadge
                        active={selectedPolicy.is_active}
                        activeLabel="Enforced"
                        inactiveLabel="Paused"
                      />
                    </div>
                    <h2 className="text-base font-semibold text-[var(--cp-text)] mt-2">
                      {selectedPolicy.name}
                    </h2>
                    {selectedPolicy.description && (
                      <p className="text-xs text-[var(--cp-text-secondary)] mt-1 leading-relaxed">
                        {selectedPolicy.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(selectedPolicy)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-xs font-medium text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] transition cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      {selectedPolicy.is_active ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(selectedPolicy)}
                      style={{
                        backgroundColor: 'var(--cp-danger-bg)',
                        borderColor: 'var(--cp-danger-border)',
                        color: 'var(--cp-danger-text)'
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Scope & Conditions Table */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md p-3.5 text-xs">
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)] block">
                      Target Role
                    </span>
                    <span className="font-semibold text-[var(--cp-text)] mt-0.5 block truncate" title={selectedPolicy.target_role}>
                      {selectedPolicy.target_role}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)] block">
                      Target Tool
                    </span>
                    <span className="font-mono text-[var(--cp-accent-text)] mt-0.5 block truncate" title={selectedPolicy.target_tool}>
                      {selectedPolicy.target_tool}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)] block">
                      Allowed Ops
                    </span>
                    <span className="font-mono text-[var(--cp-text)] mt-0.5 block truncate" title={selectedPolicy.allowed_operations.join(', ')}>
                      {selectedPolicy.allowed_operations.join(', ')}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-[var(--cp-text-muted)] block">
                      Default Fallback
                    </span>
                    <span
                      className="font-mono font-semibold mt-0.5 block"
                      style={{ color: 'var(--cp-danger-text)' }}
                    >
                      DEFAULT-{selectedPolicy.default_action}
                    </span>
                  </div>
                </div>

                {/* Field Permissions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="border border-[var(--cp-border)] rounded-md p-3.5 space-y-2">
                    <div
                      className="text-xs font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--cp-success-text)' }}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Authorized Fields ({selectedPolicy.allowed_fields.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPolicy.allowed_fields.map((f) => (
                        <span
                          key={f}
                          style={{
                            backgroundColor: 'var(--cp-success-bg)',
                            color: 'var(--cp-success-text)',
                            borderColor: 'var(--cp-success-border)'
                          }}
                          className="px-2 py-0.5 rounded border font-mono text-[11px]"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="border border-[var(--cp-border)] rounded-md p-3.5 space-y-2">
                    <div
                      className="text-xs font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--cp-danger-text)' }}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      Explicitly Denied Fields ({selectedPolicy.denied_fields.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPolicy.denied_fields.length > 0 ? (
                        selectedPolicy.denied_fields.map((f) => (
                          <span
                            key={f}
                            style={{
                              backgroundColor: 'var(--cp-danger-bg)',
                              color: 'var(--cp-danger-text)',
                              borderColor: 'var(--cp-danger-border)'
                            }}
                            className="px-2 py-0.5 rounded border font-mono text-[11px]"
                          >
                            {f}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-[var(--cp-text-muted)]">None specified</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[var(--cp-text-muted)] py-12 text-center">
                Select a policy from the list to inspect its rules and scope.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Policy Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Define Type-3 Security Policy"
        subtitle="Enforce deterministic least-privilege field and operation controls"
        maxWidthClass="max-w-lg"
        icon={<Lock className="w-4 h-4 text-[var(--cp-accent-text)]" />}
      >
        <form onSubmit={handleCreatePolicy} className="space-y-3.5">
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pol-id" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Policy Identifier
              </label>
              <input
                id="pol-id"
                type="text"
                required
                placeholder="e.g. policy-auditor-v1"
                value={id}
                onChange={(e) => setId(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
            <div>
              <label htmlFor="pol-ver" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Version
              </label>
              <input
                id="pol-ver"
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pol-name" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
              Display Name
            </label>
            <input
              id="pol-name"
              type="text"
              required
              placeholder="e.g. Auditor Read-Only Inspection Policy"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pol-role" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Target Role
              </label>
              <input
                id="pol-role"
                type="text"
                required
                placeholder="e.g. Security Auditor"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
            <div>
              <label htmlFor="pol-tool" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
                Target Tool
              </label>
              <input
                id="pol-tool"
                type="text"
                required
                value={targetTool}
                onChange={(e) => setTargetTool(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-accent-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pol-ops" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
              Allowed Operations (comma-separated)
            </label>
            <input
              id="pol-ops"
              type="text"
              value={allowedOps}
              onChange={(e) => setAllowedOps(e.target.value)}
              className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
            />
          </div>

          <div>
            <label htmlFor="pol-allow" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
              Authorized Fields (comma-separated)
            </label>
            <input
              id="pol-allow"
              type="text"
              value={allowedFields}
              onChange={(e) => setAllowedFields(e.target.value)}
              className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs font-mono focus:outline-none focus:border-[var(--cp-accent)]"
              style={{ color: 'var(--cp-success-text)' }}
            />
          </div>

          <div>
            <label htmlFor="pol-deny" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
              Explicitly Denied Fields (comma-separated)
            </label>
            <input
              id="pol-deny"
              type="text"
              value={deniedFields}
              onChange={(e) => setDeniedFields(e.target.value)}
              className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs font-mono focus:outline-none focus:border-[var(--cp-accent)]"
              style={{ color: 'var(--cp-danger-text)' }}
            />
          </div>

          <div>
            <label htmlFor="pol-desc" className="text-xs font-medium text-[var(--cp-text-secondary)] block mb-1">
              Description
            </label>
            <input
              id="pol-desc"
              type="text"
              placeholder="Policy scope and reasoning"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--cp-border)]">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-3.5 py-1.5 bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-[var(--cp-text-secondary)] rounded-md text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-1.5 bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white rounded-md text-xs font-semibold cursor-pointer"
            >
              {creating ? 'Saving...' : 'Save Policy'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Policy Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeletePolicy}
        loading={deleting}
        variant="danger"
        title={`Delete Policy "${deleteTarget?.name}"?`}
        description={`Removing policy ${deleteTarget?.id} will immediately stop matching ${deleteTarget?.target_role} requests against ${deleteTarget?.target_tool}.`}
        consequence="Under ControlPoint-AI's default-deny architecture, any agent role without an active matching policy will be blocked (DENY)."
        confirmLabel="Delete Policy"
      />
    </div>
  );
};
