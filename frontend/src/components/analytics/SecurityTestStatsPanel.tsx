import React, { useState } from 'react';
import { FlaskConical, CheckCircle2, XCircle, MinusCircle, Upload, HelpCircle } from 'lucide-react';
import { SecurityTestsAnalytics } from '../../types';

interface SecurityTestStatsPanelProps {
  data: SecurityTestsAnalytics | null;
  onImportJUnit?: (xmlContent: string) => Promise<void>;
}

export const SecurityTestStatsPanel: React.FC<SecurityTestStatsPanelProps> = ({
  data,
  onImportJUnit,
}) => {
  const [showImport, setShowImport] = useState(false);
  const [xmlInput, setXmlInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setXmlInput(text);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportJUnit || !xmlInput.trim()) return;
    try {
      setImporting(true);
      setImportError(null);
      await onImportJUnit(xmlInput);
      setShowImport(false);
      setXmlInput('');
    } catch (err: any) {
      setImportError(err.message || 'Failed to import JUnit XML');
    } finally {
      setImporting(false);
    }
  };

  const statusColor =
    data?.status === 'passed'
      ? { bg: 'var(--cp-success-bg)', border: 'var(--cp-success-border)', text: 'var(--cp-success-text)' }
      : data?.status === 'failed' || data?.status === 'error'
      ? { bg: 'var(--cp-danger-bg)', border: 'var(--cp-danger-border)', text: 'var(--cp-danger-text)' }
      : { bg: 'var(--cp-surface-2)', border: 'var(--cp-border)', text: 'var(--cp-text-muted)' };

  return (
    <section
      aria-label="Security Test Statistics"
      className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg p-4 shadow-[var(--cp-shadow-sm)] flex flex-col justify-between"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-text-secondary)] flex items-center gap-2">
            <FlaskConical className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            Security Test Statistics
          </h2>
          <p className="text-[11px] text-[var(--cp-text-muted)] mt-0.5">
            Verified Pytest execution results (no fabricated counts)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            style={{
              backgroundColor: statusColor.bg,
              borderColor: statusColor.border,
              color: statusColor.text,
            }}
            className="px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wide"
          >
            {data?.status ?? 'unavailable'}
          </span>
          {onImportJUnit && (
            <button
              type="button"
              onClick={() => setShowImport((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] text-[11px] font-medium text-[var(--cp-text-secondary)] cursor-pointer"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              Import JUnit XML
            </button>
          )}
        </div>
      </div>

      {showImport && (
        <form onSubmit={handleSubmit} className="mb-3 p-3 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)] space-y-2">
          <div className="flex items-center justify-between text-[11px] text-[var(--cp-text-secondary)]">
            <span>Upload or paste Pytest `--junitxml` report:</span>
            <input type="file" accept=".xml,text/xml,application/xml" onChange={handleFileUpload} className="text-[11px]" />
          </div>
          <textarea
            value={xmlInput}
            onChange={(e) => setXmlInput(e.target.value)}
            rows={4}
            placeholder="<testsuites>...</testsuites>"
            className="w-full p-2 rounded border border-[var(--cp-border)] bg-[var(--cp-surface)] text-xs font-mono text-[var(--cp-text)]"
          />
          {importError && <div className="text-[11px] text-[var(--cp-danger-text)]">{importError}</div>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-2.5 py-1 text-[11px] rounded border border-[var(--cp-border)] text-[var(--cp-text-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importing || !xmlInput.trim()}
              className="px-2.5 py-1 text-[11px] rounded bg-[var(--cp-accent)] text-white font-medium cursor-pointer disabled:opacity-50"
            >
              {importing ? 'Importing...' : 'Save Test Run'}
            </button>
          </div>
        </form>
      )}

      {!data || !data.available ? (
        <div className="p-4 rounded-md border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-2)] text-center space-y-1.5">
          <HelpCircle className="w-5 h-5 mx-auto text-[var(--cp-text-muted)]" aria-hidden="true" />
          <div className="text-xs font-medium text-[var(--cp-text)]">Test Results Unavailable</div>
          <p className="text-[11px] text-[var(--cp-text-muted)]">
            {data?.message || 'No Pytest JUnit XML report has been imported yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)]">
              <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--cp-success-text)' }}>
                <span>Passed</span>
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {data.passed ?? 0}
              </div>
            </div>

            <div className="p-2.5 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)]">
              <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--cp-danger-text)' }}>
                <span>Failed</span>
                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {(data.failed ?? 0) + (data.errors ?? 0)}
              </div>
            </div>

            <div className="p-2.5 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)]">
              <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--cp-warning-text)' }}>
                <span>Skipped</span>
                <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {data.skipped ?? 0}
              </div>
            </div>

            <div className="p-2.5 rounded border border-[var(--cp-border)] bg-[var(--cp-surface-2)]">
              <div className="text-[11px] text-[var(--cp-text-secondary)]">Total</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[var(--cp-text)]">
                {data.total ?? 0}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cp-text-muted)] pt-2 border-t border-[var(--cp-border)]">
            <span>
              Source: <span className="font-mono text-[var(--cp-text-secondary)]">{data.run_source}</span>
              {data.suite_name ? ` (${data.suite_name})` : ''}
            </span>
            <span>
              Executed:{' '}
              <span className="font-mono tabular-nums text-[var(--cp-text-secondary)]">
                {data.last_executed_at ? new Date(data.last_executed_at).toLocaleString() : 'Unknown'}
              </span>
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
