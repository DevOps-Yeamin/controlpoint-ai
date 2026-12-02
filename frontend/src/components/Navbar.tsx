import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Terminal, 
  Bot, 
  Lock, 
  FileText, 
  Activity, 
  Layers,
  Menu,
  X,
  LogIn,
  LogOut,
  UserCheck
} from 'lucide-react';
import { api } from '../services/api';
import { SessionStatus } from '../types';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  systemHealthy: boolean;
  session: SessionStatus;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  onLoginSuccess: (session: SessionStatus) => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  systemHealthy,
  session,
  loginModalOpen,
  setLoginModalOpen,
  onLoginSuccess,
  onLogout
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [adminKeyInput, setAdminKeyInput] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState<boolean>(false);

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
      setLoginError(err.message || 'Login failed');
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

  const navItems = [
    { id: 'dashboard', label: 'Security Dashboard', icon: Activity },
    { id: 'playground', label: 'Security Playground', icon: Terminal },
    { id: 'agents', label: 'Agents', icon: Bot },
    { id: 'policies', label: 'Policies', icon: Lock },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
    { id: 'benchmarks', label: 'Evaluation & Benchmarks', icon: ShieldCheck },
    { id: 'nlip', label: 'NLIP Protocol', icon: Layers },
  ];

  const handleTabClick = (id: string) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="border-b border-[#21262d] bg-[#0d1117] sticky top-0 z-50">
      {/* Primary Brand & Status Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Brand Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 flex-shrink-0 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight text-white whitespace-nowrap">
                  ControlPoint-AI
                </span>
                <span className="hidden sm:inline-flex text-[10px] uppercase font-semibold tracking-wider px-2 py-0.5 rounded bg-blue-900/50 text-blue-300 border border-blue-700/50">
                  Type-3 Security
                </span>
              </div>
              <p className="text-xs text-gray-300 truncate">
                <span className="font-semibold text-white">IndustrySphere AI</span>
                <span className="mx-1.5 text-gray-500">•</span>
                <span className="italic text-gray-300">Control What Your AI Agents Can Do.</span>
              </p>
            </div>
          </div>

          {/* Right Controls: Auth Session, Health Status & Mobile Toggle */}
          <div className="flex items-center gap-3 flex-shrink-0">
            {/* Session Indicator & Controls */}
            {session.authenticated ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/70 border border-emerald-800 text-[11px] text-emerald-300 font-mono">
                  <UserCheck className="w-3.5 h-3.5" />
                  Admin Session
                </span>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#161b22] hover:bg-[#21262d] border border-[#30363d] text-xs text-gray-300 hover:text-white transition"
                  title="Sign out of administrative session"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => setLoginModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-xs text-white font-medium shadow-sm transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Admin Login</span>
              </button>
            )}

            {/* Health indicator */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#161b22] border border-[#30363d] text-xs shadow-inner">
              <span className={`w-2 h-2 rounded-full ${systemHealthy ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
              <span className="text-gray-300 font-mono text-[11px] hidden sm:inline">
                {systemHealthy ? 'Policy Engine Online' : 'Engine Offline'}
              </span>
            </div>

            {/* Mobile Menu Toggle Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-md text-gray-400 hover:text-white hover:bg-[#161b22] border border-[#30363d] focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Secondary Navigation Bar */}
      <nav className="hidden lg:block border-t border-[#21262d] bg-[#0b0f17]/80 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center space-x-1 py-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleTabClick(item.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                    isActive
                      ? 'bg-blue-600/15 text-blue-400 border border-blue-500/40 shadow-sm'
                      : 'text-gray-400 hover:text-gray-200 hover:bg-[#161b22] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#21262d] bg-[#0d1117] px-4 py-3 space-y-1.5 shadow-xl animate-fadeIn">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleTabClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                    : 'text-gray-300 hover:bg-[#161b22] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Admin Login Modal */}
      {loginModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#161b22] border border-[#30363d] rounded-xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => {
                setLoginModalOpen(false);
                setLoginError(null);
                setAdminKeyInput('');
              }}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
                <Lock className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Administrator Login</h3>
                <p className="text-xs text-gray-400">Authenticate securely via HttpOnly session cookies</p>
              </div>
            </div>

            {loginError && (
              <div className="mb-4 p-2.5 rounded bg-rose-950/70 border border-rose-800 text-rose-300 text-xs">
                {loginError}
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Administrator API Key
                </label>
                <input
                  type="password"
                  value={adminKeyInput}
                  onChange={(e) => setAdminKeyInput(e.target.value)}
                  placeholder="Enter administrator secret key"
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded-md px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Credentials are authenticated through a backend session and never persisted in localStorage.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setLoginModalOpen(false);
                    setLoginError(null);
                    setAdminKeyInput('');
                  }}
                  className="px-3 py-1.5 rounded-md text-xs text-gray-400 hover:text-white hover:bg-[#21262d]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loginLoading || !adminKeyInput.trim()}
                  className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium transition"
                >
                  {loginLoading ? 'Authenticating...' : 'Sign In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
