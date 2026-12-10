import React, { useState, useEffect } from 'react';
import { Play, CheckCircle2, ShieldCheck, ExternalLink, Code2, Copy, Check } from 'lucide-react';
import { api } from '../services/api';
import { PageHeader } from './ui/PageHeader';
import { ToastMessage } from './ui/Toast';

const SAMPLE_NLIP_PAYLOAD = {
  messagetype: 'request',
  format: 'structured',
  subformat: 'tool_invocation',
  content: {
    tool_name: 'employee_directory',
    operation: 'read',
    requested_fields: ['name', 'salary'],
    parameters: {
      department: 'Engineering'
    }
  },
  label: 'Agent Tool Call Request'
};

interface NLIPViewProps {
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const NLIPView: React.FC<NLIPViewProps> = ({ onToast }) => {
  const [payloadText, setPayloadText] = useState<string>(
    JSON.stringify(SAMPLE_NLIP_PAYLOAD, null, 2)
  );
  const [agentId, setAgentId] = useState<string>('hr-agent-01');
  const [apiKey, setApiKey] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [response, setResponse] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const loadPreset = async () => {
      try {
        const presets = await api.getPlaygroundPresets();
        const hr = presets.find((p) => p.id === 'hr-agent-01');
        if (hr?.api_key) {
          setApiKey(hr.api_key);
        }
      } catch {
        // Fallback
      }
    };
    loadPreset();
  }, []);

  const handleProcessNLIP = async () => {
    try {
      setLoading(true);
      setError(null);
      setResponse(null);

      let parsed: any;
      try {
        parsed = JSON.parse(payloadText);
      } catch {
        throw new Error('Invalid JSON in NLIP message payload.');
      }

      const res = await api.processNLIP(parsed, agentId, apiKey);
      setResponse(res);
    } catch (err: any) {
      setError(err.message || 'Failed to process NLIP message');
    } finally {
      setLoading(false);
    }
  };

  const copyResponse = () => {
    if (!response) return;
    navigator.clipboard.writeText(JSON.stringify(response, null, 2));
    setCopied(true);
    onToast?.({ type: 'info', title: 'NLIP response copied to clipboard' });
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="NLIP Protocol Adapter"
        description="Official integration with the Natural Language Interaction Protocol (nlip_sdk v0.1.3)"
      />

      {/* Verified Architecture Banner */}
      <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-2.5 shadow-[var(--cp-shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--cp-success-text)' }} aria-hidden="true" />
            Verified Official NLIP Interfaces
          </h2>
          <span
            style={{
              backgroundColor: 'var(--cp-success-bg)',
              color: 'var(--cp-success-text)',
              borderColor: 'var(--cp-success-border)'
            }}
            className="text-[10px] font-mono px-2 py-0.5 rounded border"
          >
            nlip-sdk 0.1.3 VERIFIED
          </span>
        </div>
        <p className="text-xs text-[var(--cp-text-secondary)] leading-relaxed">
          ControlPoint-AI includes a certified adapter mapping incoming <code className="text-[var(--cp-accent-text)]">NLIP_Message</code> schemas
          (with <code className="text-[var(--cp-accent-text)]">format</code>, <code className="text-[var(--cp-accent-text)]">subformat</code>, <code className="text-[var(--cp-accent-text)]">content</code>, and <code className="text-[var(--cp-accent-text)]">submessages</code>)
          to the deterministic security enforcement engine. Responses encapsulate redacted payloads and cryptographic audit proof tokens as standard <code className="text-[var(--cp-accent-text)]">NLIP_SubMessage</code> objects.
        </p>

        <div className="flex flex-wrap gap-4 pt-1 text-xs">
          <a
            href="https://github.com/nlip-project/nlip_sdk"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[var(--cp-accent-text)] hover:underline"
          >
            nlip-project/nlip_sdk <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          <a
            href="https://github.com/nlip-project/nlip_spec"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[var(--cp-accent-text)] hover:underline"
          >
            nlip-project/nlip_spec <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Interactive Tester */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-3.5 flex flex-col shadow-[var(--cp-shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <Code2 className="w-4 h-4 text-[var(--cp-accent-text)] flex-shrink-0" aria-hidden="true" />
              <span>Inbound NLIP_Message Payload</span>
            </h3>
            <span className="text-[10px] text-[var(--cp-text-muted)] font-mono whitespace-nowrap">
              Format: structured
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="nlip-agent" className="text-[var(--cp-text-secondary)] font-medium block mb-1">
                Agent ID
              </label>
              <input
                id="nlip-agent"
                type="text"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-[var(--cp-text)] font-mono text-xs focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
            <div>
              <label htmlFor="nlip-key" className="text-[var(--cp-text-secondary)] font-medium block mb-1">
                API Key
              </label>
              <input
                id="nlip-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Enter agent API key"
                className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-1.5 text-[var(--cp-text)] font-mono text-xs focus:outline-none focus:border-[var(--cp-accent)]"
              />
            </div>
          </div>

          <label htmlFor="nlip-payload" className="sr-only">
            NLIP JSON Payload
          </label>
          <textarea
            id="nlip-payload"
            rows={17}
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            className="w-full flex-1 bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md p-3 font-mono text-xs text-[var(--cp-text)] focus:outline-none focus:border-[var(--cp-accent)]"
          />

          <button
            type="button"
            onClick={handleProcessNLIP}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-md bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white font-semibold text-xs cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            {loading ? 'Processing via NLIP Adapter...' : 'Send NLIP Protocol Request'}
          </button>
        </div>

        <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 space-y-3.5 flex flex-col shadow-[var(--cp-shadow-sm)]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" style={{ color: 'var(--cp-success-text)' }} aria-hidden="true" />
              NLIP Compliant Response Message
            </h3>
            <div className="flex items-center gap-2">
              {response && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] border border-[var(--cp-accent-border)]">
                  {response.format} / {response.subformat}
                </span>
              )}
              {response && (
                <button
                  type="button"
                  onClick={copyResponse}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3 h-3" style={{ color: 'var(--cp-success-text)' }} />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  Copy
                </button>
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                backgroundColor: 'var(--cp-danger-bg)',
                borderColor: 'var(--cp-danger-border)',
                color: 'var(--cp-danger-text)'
              }}
              className="p-3.5 rounded-md border text-xs leading-relaxed"
            >
              <div className="font-semibold mb-1">NLIP Request Rejected</div>
              <div>{error}</div>
              {!apiKey.trim() && (
                <div className="mt-2 text-[var(--cp-text-secondary)]">
                  Tip: Enter a valid agent API key (issued or rotated under AI Agents) before sending.
                </div>
              )}
            </div>
          )}

          {response ? (
            <div className="flex-1 bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md p-3.5 overflow-x-auto max-h-[480px]">
              <pre className="font-mono text-xs text-[var(--cp-text)]">
                {JSON.stringify(response, null, 2)}
              </pre>
            </div>
          ) : !error ? (
            <div className="flex-1 bg-[var(--cp-surface-2)] border border-[var(--cp-border)] rounded-md p-6 min-h-[260px] flex items-center justify-center text-[var(--cp-text-muted)] text-xs text-center leading-relaxed">
              Click &ldquo;Send NLIP Protocol Request&rdquo; to inspect the official NLIP response envelope containing enforced data, redaction submessages, and cryptographic audit proofs.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
