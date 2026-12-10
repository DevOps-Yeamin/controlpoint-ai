import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { PlaygroundView } from './components/PlaygroundView';
import { AgentsView } from './components/AgentsView';
import { PoliciesView } from './components/PoliciesView';
import { AuditLogsView } from './components/AuditLogsView';
import { BenchmarkView } from './components/BenchmarkView';
import { MCPView } from './components/MCPView';
import { NLIPView } from './components/NLIPView';
import { ToastContainer, ToastMessage } from './components/ui/Toast';
import { ThemeProvider } from './context/ThemeContext';
import { api } from './services/api';
import { SessionStatus } from './types';

const SIDEBAR_COLLAPSE_KEY = 'cp_sidebar_collapsed';

const AppShell: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [systemHealthy, setSystemHealthy] = useState<boolean>(true);
  const [session, setSession] = useState<SessionStatus>({ authenticated: false, role: 'anonymous' });
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignored
      }
      return next;
    });
  };

  const addToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const checkSession = async () => {
    try {
      const s = await api.auth.getSession();
      setSession(s);
    } catch {
      setSession({ authenticated: false, role: 'anonymous' });
    }
  };

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await api.getHealth();
        setSystemHealthy(res.status === 'healthy');
      } catch {
        setSystemHealthy(false);
      }
    };
    checkHealth();
    checkSession();
    const interval = setInterval(checkHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleLoginSuccess = (newSession: SessionStatus) => {
    setSession(newSession);
    setLoginModalOpen(false);
    addToast({
      type: 'success',
      title: 'Administrator session active',
      description: 'Authenticated via HttpOnly cookie with CSRF protection.'
    });
  };

  const handleLogout = () => {
    setSession({ authenticated: false, role: 'anonymous' });
    addToast({
      type: 'info',
      title: 'Signed out',
      description: 'Administrative session has been terminated.'
    });
  };

  return (
    <div className="min-h-screen bg-[var(--cp-bg)] text-[var(--cp-text)] flex font-sans">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[var(--cp-accent)] focus:text-white focus:rounded-md focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        systemHealthy={systemHealthy}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          systemHealthy={systemHealthy}
          session={session}
          loginModalOpen={loginModalOpen}
          setLoginModalOpen={setLoginModalOpen}
          onLoginSuccess={handleLoginSuccess}
          onLogout={handleLogout}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main id="main-content" className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-6">
          {activeTab === 'dashboard' && (
            <DashboardView
              session={session}
              onRequestLogin={() => setLoginModalOpen(true)}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'playground' && <PlaygroundView onToast={addToast} />}
          {activeTab === 'agents' && (
            <AgentsView
              session={session}
              onRequestLogin={() => setLoginModalOpen(true)}
              onToast={addToast}
            />
          )}
          {activeTab === 'policies' && (
            <PoliciesView
              session={session}
              onRequestLogin={() => setLoginModalOpen(true)}
              onToast={addToast}
            />
          )}
          {activeTab === 'audit' && (
            <AuditLogsView
              session={session}
              onRequestLogin={() => setLoginModalOpen(true)}
              onToast={addToast}
            />
          )}
          {activeTab === 'benchmarks' && (
            <BenchmarkView
              session={session}
              onRequestLogin={() => setLoginModalOpen(true)}
              onToast={addToast}
            />
          )}
          {activeTab === 'mcp' && (
            <MCPView
              session={session}
              onRequestLogin={() => setLoginModalOpen(true)}
              onToast={addToast}
            />
          )}
          {activeTab === 'nlip' && <NLIPView onToast={addToast} />}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export const App: React.FC = () => (
  <ThemeProvider>
    <AppShell />
  </ThemeProvider>
);

export default App;
