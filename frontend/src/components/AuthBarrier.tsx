import React from 'react';
import { Lock, LogIn } from 'lucide-react';

interface AuthBarrierProps {
  title?: string;
  description?: string;
  onRequestLogin?: () => void;
}

export const AuthBarrier: React.FC<AuthBarrierProps> = ({
  title = "Administrator Authentication Required",
  description = "ControlPoint-AI operates fail-closed with zero-trust role separation. Access to live telemetry, registered agents, security policies, tamper-evident audit logs, and benchmark executions requires an active administrator session.",
  onRequestLogin
}) => {
  return (
    <div className="rounded-xl border border-blue-900/40 bg-[#161b22] p-8 text-center max-w-2xl mx-auto my-12 shadow-2xl shadow-blue-950/20">
      <div className="w-12 h-12 rounded-full bg-blue-600/10 border border-blue-500/20 flex items-center justify-center mx-auto mb-4">
        <Lock className="w-6 h-6 text-blue-400" />
      </div>
      <h2 className="text-lg font-bold text-white mb-2">{title}</h2>
      <p className="text-sm text-gray-400 mb-6 leading-relaxed">
        {description}
      </p>
      {onRequestLogin && (
        <button
          onClick={onRequestLogin}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium transition shadow-lg shadow-blue-500/20 cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          Authenticate as Administrator
        </button>
      )}
    </div>
  );
};
