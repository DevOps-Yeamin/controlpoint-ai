import React from 'react';
import {
  Activity,
  FileText,
  Bot,
  Lock,
  Terminal,
  ShieldCheck,
  Layers,
  ExternalLink,
  Shield,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Network
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  section: string;
  icon: React.FC<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Overview', section: 'Monitoring', icon: Activity },
  { id: 'audit', label: 'Audit Logs', section: 'Monitoring', icon: FileText },
  { id: 'agents', label: 'AI Agents', section: 'Governance', icon: Bot },
  { id: 'policies', label: 'Policies & Access', section: 'Governance', icon: Lock },
  { id: 'playground', label: 'Security Playground', section: 'Testing & Protocol', icon: Terminal },
  { id: 'benchmarks', label: 'Evaluation Suite', section: 'Testing & Protocol', icon: ShieldCheck },
  { id: 'mcp', label: 'MCP Governance', section: 'Testing & Protocol', icon: Network },
  { id: 'nlip', label: 'NLIP Protocol', section: 'Testing & Protocol', icon: Layers }
];

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  systemHealthy: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
  systemHealthy
}) => {
  const sections = ['Monitoring', 'Governance', 'Testing & Protocol'];

  const handleSelect = (id: string) => {
    setActiveTab(id);
    onCloseMobile();
  };

  const renderSidebarContent = (isCollapsed: boolean, isMobile = false) => (
    <div
      className={`flex flex-col h-full bg-[var(--cp-sidebar)] border-r border-[var(--cp-border)] select-none transition-[width] duration-150 ${
        isCollapsed && !isMobile ? 'w-16' : 'w-60'
      }`}
    >
      {/* Brand Header */}
      <div className="h-14 px-3.5 flex items-center justify-between border-b border-[var(--cp-border)] flex-shrink-0">
        <div className={`flex items-center gap-2.5 min-w-0 ${isCollapsed && !isMobile ? 'justify-center w-full' : ''}`}>
          <div
            className="w-7 h-7 rounded-md bg-[var(--cp-accent)] flex items-center justify-center flex-shrink-0"
            title="ControlPoint-AI"
          >
            <ShieldCheck className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          {(!isCollapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--cp-text)] tracking-tight truncate">
                ControlPoint-AI
              </div>
              <div className="text-[10px] text-[var(--cp-text-muted)] font-medium truncate">
                IndustrySphere AI
              </div>
            </div>
          )}
        </div>

        {isMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="p-1 rounded-md text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {sections.map((section, sIdx) => {
          const items = NAV_ITEMS.filter((i) => i.section === section);
          return (
            <div key={section}>
              {(!isCollapsed || isMobile) ? (
                <div className="px-2 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--cp-text-muted)]">
                  {section}
                </div>
              ) : (
                sIdx > 0 && <div className="my-2 border-t border-[var(--cp-border)]" />
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      title={isCollapsed && !isMobile ? item.label : undefined}
                      className={`group relative w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer ${
                        isCollapsed && !isMobile ? 'justify-center px-0' : 'text-left'
                      } ${
                        isActive
                          ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] border border-[var(--cp-accent-border)]'
                          : 'text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] border border-transparent'
                      }`}
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                      {(!isCollapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom Engine Status & Collapse Toggle */}
      <div className="p-2.5 border-t border-[var(--cp-border)] space-y-2 flex-shrink-0">
        {(!isCollapsed || isMobile) ? (
          <>
            <div className="px-2.5 py-1.5 rounded-md bg-[var(--cp-surface-2)] border border-[var(--cp-border)] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full flex-shrink-0 ${
                    systemHealthy ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium text-[var(--cp-text-secondary)] truncate">
                  {systemHealthy ? 'Engine Online' : 'Engine Offline'}
                </span>
              </div>
              <span className="text-[10px] font-mono text-[var(--cp-text-muted)]">Type-3</span>
            </div>

            <div className="flex items-center justify-between px-1.5 text-[11px] text-[var(--cp-text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Shield className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                Apache-2.0
              </span>
              <a
                href="/docs"
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--cp-accent-text)] inline-flex items-center gap-1 transition-colors"
              >
                OpenAPI <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </>
        ) : (
          <div
            className="flex justify-center py-1"
            title={systemHealthy ? 'Policy Engine Online' : 'Engine Offline'}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${systemHealthy ? 'bg-emerald-500' : 'bg-rose-500'}`}
            />
          </div>
        )}

        {!isMobile && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] transition-colors cursor-pointer ${
              isCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block flex-shrink-0 sticky top-0 h-screen">
        {renderSidebarContent(collapsed, false)}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--cp-backdrop)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
};
