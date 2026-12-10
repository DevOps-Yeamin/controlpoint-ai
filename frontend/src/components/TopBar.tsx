import React, { useState } from 'react';
import { Menu, LogIn, LogOut, UserCheck, Lock, ChevronRight } from 'lucide-react';
import { api } from '../services/api';
import { SessionStatus } from '../types';
import { NAV_ITEMS } from './Sidebar';
import { Modal } from './ui/Modal';
import { ThemeSwitcher } from './ui/ThemeSwitcher';

interface TopBarProps {
  activeTab: string;
  systemHealthy: boolean;
  session: SessionStatus;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  onLoginSuccess: (session: SessionStatus) => void;
  onLogout: () => void;
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  systemHealthy,
  session,
  loginModalOpen,
  setLoginModalOpen,
  onLoginSuccess,
  onLogout,
  onOpenMobileMenu
}) => {
  const [adminKeyInput, setAdminKeyInput] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState<boolean>(false);

  const currentItem = NAV_ITEMS.find((i) => i.id === activeTab) || NAV_ITEMS[0];

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminKeyInput.trim()) return;

    try {
      setLoginLoading(true);
      setLoginError(null);
      const res = await api.auth.login(adminKeyInput.trim());
      onLoginSuccess(res);
      setAdminKeyInput('');
      setLoginModalOpen(false);
    } catch (err: any) {
      setLoginError(err.message || 'Authentication failed');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // Ignored
    } finally {
      onLogout();
    }
  };

  const closeLoginModal = () => {
    setLoginModalOpen(false);
    setLoginError(null);
    setAdminKeyInput('');
  };

  return (
    <>
      <header
        style={{ backgroundColor: 'var(--cp-header)' }}
        className="h-14 border-b border-[var(--cp-border)] backdrop-blur sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between gap-4"
      >
        {/* Left: Mobile Trigger + Breadcrumbs */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 rounded-md text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
            <span className="text-[var(--cp-text-muted)] hidden sm:inline">ControlPoint-AI</span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--cp-text-muted)] hidden sm:inline" aria-hidden="true" />
            <span className="text-[var(--cp-text-secondary)] hidden md:inline">{currentItem.section}</span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--cp-text-muted)] hidden md:inline" aria-hidden="true" />
            <span className="font-semibold text-[var(--cp-text)] truncate">{currentItem.label}</span>
          </nav>
        </div>

        {/* Right: Health + Theme Switcher + Session Controls */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <div
            className="lg:hidden flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--cp-surface)] border border-[var(--cp-border)] text-[11px]"
            title={systemHealthy ? 'Policy Engine Online' : 'Engine Offline'}
          >
            <span
              className={`w-2 h-2 rounded-full ${systemHealthy ? 'bg-emerald-500' : 'bg-rose-500'}`}
            />
            <span className="text-[var(--cp-text-secondary)] hidden sm:inline">
              {systemHealthy ? 'Online' : 'Offline'}
            </span>
          </div>

          <ThemeSwitcher />

          {session.authenticated ? (
            <div className="flex items-center gap-2">
              <span
                style={{
                  backgroundColor: 'var(--cp-success-bg)',
                  borderColor: 'var(--cp-success-border)',
                  color: 'var(--cp-success-text)'
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium"
              >
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Superadmin
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] text-xs font-medium text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] transition-colors cursor-pointer"
                title="Sign out of administrative session"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] text-xs text-white font-medium transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin Sign In</span>
            </button>
          )}
        </div>
      </header>

      <Modal
        open={loginModalOpen}
        onClose={closeLoginModal}
        title="Administrator Sign In"
        subtitle="Authenticate securely via HttpOnly, SameSite session cookies"
        maxWidthClass="max-w-md"
        icon={<Lock className="w-4 h-4 text-[var(--cp-accent-text)]" />}
      >
        {loginError && (
          <div
            role="alert"
            style={{
              backgroundColor: 'var(--cp-danger-bg)',
              borderColor: 'var(--cp-danger-border)',
              color: 'var(--cp-danger-text)'
            }}
            className="mb-4 p-3 rounded-md border text-xs"
          >
            {loginError}
          </div>
        )}

        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-api-key-input" className="block text-xs font-medium text-[var(--cp-text-secondary)] mb-1.5">
              Administrator API Key
            </label>
            <input
              id="admin-api-key-input"
              type="password"
              value={adminKeyInput}
              onChange={(e) => setAdminKeyInput(e.target.value)}
              placeholder="Enter administrator secret key"
              className="w-full bg-[var(--cp-surface-2)] border border-[var(--cp-border-strong)] rounded-md px-3 py-2 text-[var(--cp-text)] font-mono text-xs focus:outline-none focus:border-[var(--cp-accent)]"
              autoFocus
              required
            />
            <p className="text-[11px] text-[var(--cp-text-muted)] mt-1.5 leading-relaxed">
              Verified server-side with constant-time HMAC comparison. Never stored in browser storage.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--cp-border)]">
            <button
              type="button"
              onClick={closeLoginModal}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium text-[var(--cp-text-secondary)] hover:text-[var(--cp-text)] bg-[var(--cp-surface-2)] hover:bg-[var(--cp-surface-hover)] border border-[var(--cp-border)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loginLoading || !adminKeyInput.trim()}
              className="px-4 py-1.5 rounded-md bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {loginLoading ? 'Authenticating...' : 'Sign In'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
