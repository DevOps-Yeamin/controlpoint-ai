import React, { useState, useEffect } from 'react';
import {
  Play,
  Search,
  Key,
  Database,
  Layers,
  Check,
  Clock,
  Hash,
  AlertTriangle,
  ShieldCheck,
  Copy
} from 'lucide-react';
import { api } from '../services/api';
import { SecurityExecuteResponse } from '../types';
import { PageHeader } from './ui/PageHeader';
import { DecisionBadge } from './ui/DecisionBadge';
import { ToastMessage } from './ui/Toast';

interface AgentPreset {
  id: string;
  name: string;
  role: string;
  apiKey: string;
  defaultFields: string[];
}

const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'hr-agent-01',
    name: 'HR Specialist Agent',
    role: 'HR Specialist',
    apiKey: '',
    defaultFields: ['name', 'attendance']
  },
  {
    id: 'finance-agent-01',
    name: 'Finance Operations Agent',
    role: 'Financial Analyst',
    apiKey: '',
    defaultFields: ['name', 'salary']
  },
  {
    id: 'guest-agent-01',
    name: 'Guest Directory Agent',
    role: 'External Guest',
    apiKey: '',
    defaultFields: ['name', 'department']
  }
];

const AVAILABLE_FIELDS = [
  'employee_id',
  'name',
  'email',
  'department',
  'attendance',
  'salary',
  'national_id'
];

interface PlaygroundViewProps {
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const PlaygroundView: React.FC<PlaygroundViewProps> = ({ onToast }) => {
  const [presets, setPresets] = useState<AgentPreset[]>(AGENT_PRESETS);
  const [selectedPreset, setSelectedPreset] = useState<string>('hr-agent-01');
  const [agentId, setAgentId] = useState<string>('hr-agent-01');
  const [apiKey, setApiKey] = useState<string>('');
  const [toolName, setToolName] = useState<string>('employee_directory');
  const [operation, setOperation] = useState<string>('read');
  const [selectedFields, setSelectedFields] = useState<string[]>(['name', 'attendance']);
  const [simulateToolLeak, setSimulateToolLeak] = useState<boolean>(false);
  const [departmentFilter] = useState<string>('Engineering');

  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<SecurityExecuteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState<boolean>(false);

  useEffect(() => {
    const loadPresets = async () => {
      try {
        const remotePresets = await api.getPlaygroundPresets();
        if (remotePresets && remotePresets.length > 0) {
          const mapped: AgentPreset[] = remotePresets.map((p) => ({
            id: p.id,
            name: p.name,
            role: p.role,
            apiKey: p.api_key || '',
            defaultFields: p.default_fields
          }));
          setPresets(mapped);
          const defaultP = mapped.find((p) => p.id === 'hr-agent-01') || mapped[0];
          if (defaultP) {
            setAgentId(defaultP.id);
            setApiKey(defaultP.apiKey);
            setSelectedFields(defaultP.defaultFields);
          }
        }
      } catch {
        // Fallback to blank presets
      }
    };
    loadPresets();
  }, []);

  const handleSelectPreset = (presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (preset) {
      setSelectedPreset(preset.id);
      setAgentId(preset.id);
      setApiKey(preset.apiKey);
      setSelectedFields(preset.defaultFields);
    }
  };

  const toggleField = (field: string) => {
    if (selectedFields.includes(field)) {
      setSelectedFields(selectedFields.filter((f) => f !== field));
    } else {
      setSelectedFields([...selectedFields, field]);
    }
  };

  const handleExecute = async () => {
    try {
      setLoading(true);
      setError(null);
      setResult(null);

      const res = await api.executeTool({
        agent_id: agentId,
        api_key: apiKey,
        tool_name: toolName,
        operation,
        requested_fields: selectedFields,
        parameters: {
          department: departmentFilter,
          force_leak: simulateToolLeak
        }
      });
      setResult(res);
    } catch (err: any) {
      setError(err.message || 'Execution failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDryRun = async () => {
    try {
      setLoading(true);
      setError(null);
      setResult(null);

      const res = await api.evaluateTool({
        agent_id: agentId,
        api_key: apiKey,
        tool_name: toolName,
        operation,
        requested_fields: selectedFields,
        parameters: {
          department: departmentFilter
        }
      });
      setResult({
        decision: res.decision,
        allowed: res.allowed,
        reason: res.reason,
        agent_id: res.agent_id,
        tool_name: res.target_tool,
        requested_fields: res.requested_fields,
        redacted_fields: res.redacted_fields,
        raw_result_count: 0,
        enforced_data: null,
        execution_time_ms: 1.2
      });
    } catch (err: any) {
      setError(err.message || 'Evaluation failed');
    } finally {
      setLoading(false);
    }
  };

  const copyPayload = () => {
    if (!result?.enforced_data) return;
    navigator.clipboard.writeText(JSON.stringify(result.enforced_data, null, 2));
    setCopiedPayload(true);
    onToast?.({ type: 'info', title: 'Response payload copied to clipboard' });
    setTimeout(() => setCopiedPayload(false), 1500);
  };

  const bannerStyle = (decision: string): React.CSSProperties => {
    if (decision === 'ALLOW') {
      return { backgroundColor: 'var(--cp-success-bg)', borderColor: 'var(--cp-success-border)' };
    }
    if (decision === 'DENY') {
      return { backgroundColor: 'var(--cp-danger-bg)', borderColor: 'var(--cp-danger-border)' };
    }
    if (decision === 'REDACT') {
      return { backgroundColor: 'var(--cp-warning-bg)', borderColor: 'var(--cp-warning-border)' };
    }
    return { backgroundColor: 'var(--cp-purple-bg)', borderColor: 'var(--cp-purple-border)' };
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security Engine Playground"
        description="Simulate autonomous agent tool requests against ControlPoint-AI's Type-3 Security Enforcement Engine"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Request Configuration Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-4 shadow-[var(--cp-shadow-sm)]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              1. Agent Identity & Credentials
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`p-2.5 rounded-md text-left border text-xs transition cursor-pointer ${
                    selectedPreset === p.id
                      ? 'bg-[var(--cp-accent-soft)] border-[var(--cp-accent-border)] text-[var(--cp-text)] font-medium'
                      : 'bg-[var(--cp-surface-2)] border-[var(--cp-border)] text-[var(--cp-text-secondary)] hover:border-[var(--cp-border-strong)]'
                  }`}
                >
                  <div className="font-semibold text-[11px] leading-tight">{p.name.split(' ')[0]}</div>
                  <div className="text-[10px] text-[var(--cp-text-muted)] mt-0.5 leading-tight">{p.role}</div>
                </button>
              ))}
            </div>

            <div className="space-y-3 pt-1">
              <div>
                <label htmlFor="pg-agent-id" className="block text-xs font-medium text-[var(--cp-text-secondary)] mb-1">
                  Agent Identifier
                </label>
                <input
                  id="pg-agent-id"
                  type="text"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="pg-api-key"
                  className="text-xs font-medium text-[var(--cp-text-secondary)] mb-1 flex items-center justify-between"
                >
                  <span>Cryptographic API Key</span>
                  <Key className="w-3.5 h-3.5" style={{ color: 'var(--cp-warning-text)' }} aria-hidden="true" />
                </label>
                <input
                  id="pg-api-key"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Enter agent API key"
                  className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
                />
                <p className="text-[11px] text-[var(--cp-text-muted)] mt-1">
                  {apiKey
                    ? 'Demo agent key loaded. Server validates salted SHA-256 credential hash.'
                    : 'Fail-closed mode: enter a valid agent API key (issue or rotate one under AI Agents) to execute.'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-4 shadow-[var(--cp-shadow-sm)]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              2. Target Tool & Requested Scope
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pg-tool" className="block text-xs font-medium text-[var(--cp-text-secondary)] mb-1">
                  Tool Name
                </label>
                <input
                  id="pg-tool"
                  type="text"
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-accent-text)] font-mono focus:outline-none focus:border-[var(--cp-accent)]"
                />
              </div>
              <div>
                <label htmlFor="pg-op" className="block text-xs font-medium text-[var(--cp-text-secondary)] mb-1">
                  Operation
                </label>
                <select
                  id="pg-op"
                  value={operation}
                  onChange={(e) => setOperation(e.target.value)}
                  className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
                >
                  <option value="read">read</option>
                  <option value="query">query</option>
                  <option value="export">export</option>
                  <option value="delete">delete (Unauthorized)</option>
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--cp-text-secondary)] mb-2">
                Requested Data Fields ({selectedFields.length} selected)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AVAILABLE_FIELDS.map((field) => {
                  const isSelected = selectedFields.includes(field);
                  const isSensitive = ['salary', 'national_id'].includes(field);
                  return (
                    <button
                      key={field}
                      type="button"
                      onClick={() => toggleField(field)}
                      style={
                        isSelected
                          ? isSensitive
                            ? {
                                backgroundColor: 'var(--cp-danger-bg)',
                                borderColor: 'var(--cp-danger-border)',
                                color: 'var(--cp-danger-text)'
                              }
                            : {
                                backgroundColor: 'var(--cp-accent-soft)',
                                borderColor: 'var(--cp-accent-border)',
                                color: 'var(--cp-accent-text)'
                              }
                          : undefined
                      }
                      className={`px-2 py-1 rounded text-xs font-mono transition inline-flex items-center gap-1 border cursor-pointer ${
                        isSelected
                          ? ''
                          : 'bg-[var(--cp-surface-2)] border-[var(--cp-border)] text-[var(--cp-text-secondary)] hover:border-[var(--cp-border-strong)]'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" aria-hidden="true" />}
                      <span>{field}</span>
                      {isSensitive && (
                        <span className="text-[9px] font-bold" style={{ color: 'var(--cp-danger-text)' }}>
                          PII
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--cp-border)]">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateToolLeak}
                  onChange={(e) => setSimulateToolLeak(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--cp-border-strong)]"
                />
                <div>
                  <span
                    className="text-xs font-medium flex items-center gap-1.5"
                    style={{ color: 'var(--cp-warning-text)' }}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    Simulate Insecure External Tool Leak
                  </span>
                  <p className="text-[11px] text-[var(--cp-text-muted)] mt-0.5 leading-relaxed">
                    Simulates a downstream tool returning unrequested sensitive fields (salary, national_id) to test outbound response redaction.
                  </p>
                </div>
              </label>
            </div>

            <div className="pt-1 flex gap-2.5">
              <button
                type="button"
                onClick={handleExecute}
                disabled={loading}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-4 rounded-md bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                {loading ? 'Evaluating...' : 'Execute Tool'}
              </button>
              <button
                type="button"
                onClick={handleDryRun}
                disabled={loading}
                className="py-2 px-3.5 rounded-md bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] disabled:opacity-50 text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] text-xs font-medium border border-[var(--cp-border)] cursor-pointer"
              >
                Dry Run
              </button>
            </div>
          </div>
        </div>

        {/* Enforcement Inspection Panel */}
        <div className="lg:col-span-7">
          <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 flex flex-col shadow-[var(--cp-shadow-sm)]">
            <div className="flex items-center justify-between border-b border-[var(--cp-border)] pb-3 mb-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" style={{ color: 'var(--cp-success-text)' }} aria-hidden="true" />
                Deterministic Enforcement Output
              </h2>
              {result && (
                <div className="flex items-center gap-3 text-xs text-[var(--cp-text-secondary)]">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[var(--cp-text-muted)]" aria-hidden="true" />
                    {result.execution_time_ms} ms
                  </span>
                  {result.audit_log_id !== undefined && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-[var(--cp-accent-text)]">
                      <Hash className="w-3.5 h-3.5" aria-hidden="true" />
                      Block #{result.audit_log_id}
                    </span>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                style={{
                  backgroundColor: 'var(--cp-danger-bg)',
                  borderColor: 'var(--cp-danger-border)',
                  color: 'var(--cp-danger-text)'
                }}
                className="p-3 rounded-md border text-xs mb-4"
              >
                <strong>Error:</strong> {error}
              </div>
            )}

            {!result && !error && (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-8">
                <div className="w-10 h-10 rounded-lg bg-[var(--cp-surface-2)] border border-[var(--cp-border)] flex items-center justify-center mb-3">
                  <Search className="w-4 h-4 text-[var(--cp-text-muted)]" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-[var(--cp-text)]">Awaiting Tool-Call Request</h3>
                <p className="text-xs text-[var(--cp-text-secondary)] max-w-sm mt-1 leading-relaxed">
                  Select an agent preset on the left and click &ldquo;Execute Tool&rdquo; to inspect Type-3 policy evaluation, field redaction, and SHA-256 audit chaining.
                </p>
              </div>
            )}

            {result && (
              <div className="space-y-4 flex-1">
                <div style={bannerStyle(result.decision)} className="p-3.5 rounded-md border">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <DecisionBadge decision={result.decision} size="md" />
                      <span className="text-xs font-semibold text-[var(--cp-text)]">
                        {result.allowed ? 'Execution Permitted' : 'Execution Prevented'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--cp-text-secondary)]">
                      {result.agent_id} → {result.tool_name}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--cp-text)] mt-2 leading-relaxed">{result.reason}</p>
                </div>

                {result.redacted_fields && result.redacted_fields.length > 0 && (
                  <div
                    style={{ borderColor: 'var(--cp-warning-border)' }}
                    className="p-3 bg-[var(--cp-surface-2)] rounded-md border text-xs"
                  >
                    <span className="font-semibold block mb-1.5" style={{ color: 'var(--cp-warning-text)' }}>
                      Selective Field Redactions Applied
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {result.redacted_fields.map((f) => (
                        <span
                          key={f}
                          style={{
                            backgroundColor: 'var(--cp-warning-bg)',
                            color: 'var(--cp-warning-text)',
                            borderColor: 'var(--cp-warning-border)'
                          }}
                          className="px-2 py-0.5 rounded font-mono text-[11px] border"
                        >
                          {f}: [REDACTED: SENSITIVE_FIELD]
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between text-xs text-[var(--cp-text-secondary)] mb-1.5">
                    <span className="font-medium text-[var(--cp-text)]">Enforced Response Payload</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-[11px]">
                        {result.raw_result_count} records returned
                      </span>
                      {result.enforced_data && (
                        <button
                          type="button"
                          onClick={copyPayload}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] cursor-pointer"
                        >
                          {copiedPayload ? (
                            <Check className="w-3 h-3" style={{ color: 'var(--cp-success-text)' }} />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Copy
                        </button>
                      )}
                    </div>
                  </div>
                  <pre className="bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md p-3.5 text-xs font-mono text-[var(--cp-text)] overflow-x-auto max-h-72">
                    {result.enforced_data
                      ? JSON.stringify(result.enforced_data, null, 2)
                      : '// No payload returned: Tool execution was blocked or dry-run only'}
                  </pre>
                </div>

                {result.audit_entry_hash && (
                  <div className="p-3 rounded-md bg-[var(--cp-surface-2)] border border-[var(--cp-border)] text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[var(--cp-text)] font-semibold">
                        <Hash className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                        Tamper-Evident SHA-256 Audit Proof
                      </span>
                      <span className="font-mono tabular-nums text-[10px]" style={{ color: 'var(--cp-success-text)' }}>
                        Chained Block #{result.audit_log_id}
                      </span>
                    </div>
                    <div className="font-mono text-[var(--cp-text-secondary)] text-[11px] break-all">
                      {result.audit_entry_hash}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
