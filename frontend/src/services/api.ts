import {
  DashboardSummary,
  Agent,
  Policy,
  AuditLog,
  AuditChainVerifyResponse,
  SecurityExecuteResponse,
  BenchmarkReport,
  SessionStatus,
  PlaygroundPreset
} from "../types";

const API_BASE = "/api";

let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  inMemoryCsrfToken = token;
}

/**
 * Extract CSRF token from memory or browser cookie set by the backend.
 * Protects against cross-site request forgery when using cookie authentication.
 */
function getCsrfToken(): string {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)cp_csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

/**
 * Prepare fetch options with secure session credentials and CSRF tokens.
 * Never stores or transmits static administrative secrets from JavaScript.
 */
function prepareFetchOptions(
  method: string = "GET",
  extraHeaders: Record<string, string> = {},
  body?: any
): RequestInit {
  const headers: Record<string, string> = { ...extraHeaders };

  // For mutating methods, attach CSRF protection token
  if (["POST", "PUT", "DELETE", "PATCH"].includes(method.toUpperCase())) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  const options: RequestInit = {
    method,
    headers,
    credentials: "include"
  };

  if (body !== undefined) {
    if (!headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    options.body = typeof body === "string" ? body : JSON.stringify(body);
  }

  return options;
}

export const api = {
  // Authentication & Session Management
  auth: {
    async login(adminKey: string): Promise<SessionStatus> {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ key: adminKey })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Administrative login failed");
      }
      const data = await res.json();
      if (data.csrf_token) {
        setCsrfToken(data.csrf_token);
      }
      return {
        authenticated: true,
        role: data.role || "superadmin",
        csrf_token: data.csrf_token || null
      };
    },

    async logout(): Promise<void> {
      try {
        await fetch(`${API_BASE}/auth/logout`, prepareFetchOptions("POST"));
      } finally {
        setCsrfToken(null);
      }
    },

    async getSession(): Promise<SessionStatus> {
      const res = await fetch(`${API_BASE}/auth/session`, prepareFetchOptions("GET"));
      if (!res.ok) {
        setCsrfToken(null);
        return { authenticated: false, role: "anonymous" };
      }
      const data = await res.json();
      if (data.csrf_token) {
        setCsrfToken(data.csrf_token);
      } else if (!data.authenticated) {
        setCsrfToken(null);
      }
      return data;
    }
  },

  // System Health
  async getHealth() {
    const res = await fetch(`${API_BASE}/health`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Health check failed");
    return res.json();
  },

  // Dashboard Summary
  async getDashboardSummary(): Promise<DashboardSummary> {
    const res = await fetch(`${API_BASE}/dashboard/summary`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Failed to fetch dashboard summary");
    return res.json();
  },

  // Agents
  async getAgents(): Promise<Agent[]> {
    const res = await fetch(`${API_BASE}/agents`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Failed to fetch agents");
    return res.json();
  },

  async createAgent(data: {
    id: string;
    name: string;
    role: string;
    description?: string;
    rate_limit_per_minute: number;
  }) {
    const res = await fetch(`${API_BASE}/agents`, prepareFetchOptions("POST", {}, data));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to create agent");
    }
    return res.json();
  },

  async updateAgent(
    agentId: string,
    data: {
      name?: string;
      role?: string;
      description?: string;
      rate_limit_per_minute?: number;
      is_active?: boolean;
    }
  ): Promise<Agent> {
    const res = await fetch(`${API_BASE}/agents/${encodeURIComponent(agentId)}`, prepareFetchOptions("PUT", {}, data));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to update agent");
    }
    return res.json();
  },

  async revokeAgent(agentId: string): Promise<{ status: string; agent_id: string; is_active: boolean; detail: string }> {
    const res = await fetch(`${API_BASE}/agents/${encodeURIComponent(agentId)}/revoke`, prepareFetchOptions("POST"));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to revoke agent credentials");
    }
    return res.json();
  },

  async rotateAgentKey(agentId: string): Promise<{ status: string; agent_id: string; new_api_key: string; detail: string }> {
    const res = await fetch(`${API_BASE}/agents/${encodeURIComponent(agentId)}/rotate-key`, prepareFetchOptions("POST"));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to rotate agent API key");
    }
    return res.json();
  },

  // Policies
  async getPolicies(): Promise<Policy[]> {
    const res = await fetch(`${API_BASE}/policies`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Failed to fetch policies");
    return res.json();
  },

  async createPolicy(data: {
    id: string;
    name: string;
    version: string;
    description?: string;
    target_role: string;
    target_tool: string;
    allowed_operations: string[];
    allowed_fields: string[];
    denied_fields: string[];
    default_action: string;
  }) {
    const res = await fetch(`${API_BASE}/policies`, prepareFetchOptions("POST", {}, data));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to create policy");
    }
    return res.json();
  },

  async updatePolicy(
    policyId: string,
    data: Partial<{
      name: string;
      version: string;
      description: string;
      target_role: string;
      target_tool: string;
      allowed_operations: string[];
      allowed_fields: string[];
      denied_fields: string[];
      default_action: string;
      is_active: boolean;
    }>
  ): Promise<Policy> {
    const res = await fetch(`${API_BASE}/policies/${encodeURIComponent(policyId)}`, prepareFetchOptions("PUT", {}, data));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to update policy");
    }
    return res.json();
  },

  async deletePolicy(policyId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/policies/${encodeURIComponent(policyId)}`, prepareFetchOptions("DELETE"));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to delete policy");
    }
  },

  // Security Evaluation & Execution
  async evaluateTool(payload: {
    agent_id: string;
    api_key?: string;
    tool_name: string;
    operation: string;
    requested_fields: string[];
    parameters?: Record<string, any>;
  }) {
    const headers: Record<string, string> = {};
    if (payload.api_key) {
      headers["X-Agent-Key"] = payload.api_key;
    }
    const res = await fetch(`${API_BASE}/security/evaluate`, prepareFetchOptions("POST", headers, payload));
    if (!res.ok) throw new Error("Evaluation request failed");
    return res.json();
  },

  async executeTool(payload: {
    agent_id: string;
    api_key?: string;
    tool_name: string;
    operation: string;
    requested_fields: string[];
    parameters?: Record<string, any>;
  }): Promise<SecurityExecuteResponse> {
    const headers: Record<string, string> = {};
    if (payload.api_key) {
      headers["X-Agent-Key"] = payload.api_key;
    }
    const res = await fetch(`${API_BASE}/security/execute`, prepareFetchOptions("POST", headers, payload));
    if (!res.ok) throw new Error("Execution request failed");
    return res.json();
  },

  async getPlaygroundPresets(): Promise<PlaygroundPreset[]> {
    const res = await fetch(`${API_BASE}/security/playground-presets`, prepareFetchOptions("GET"));
    if (!res.ok) return [];
    return res.json();
  },

  // Audit Logs
  async getAuditLogs(agent_id?: string, decision?: string): Promise<AuditLog[]> {
    const params = new URLSearchParams();
    if (agent_id) params.set("agent_id", agent_id);
    if (decision) params.set("decision", decision);
    params.set("limit", "100");

    const res = await fetch(`${API_BASE}/audit-logs?${params.toString()}`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Failed to fetch audit logs");
    return res.json();
  },

  async verifyAuditChain(): Promise<AuditChainVerifyResponse> {
    const res = await fetch(`${API_BASE}/audit-logs/verify-chain`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Failed to verify audit hash-chain");
    return res.json();
  },

  // Benchmarks
  async getBenchmarkResults(): Promise<BenchmarkReport> {
    const res = await fetch(`${API_BASE}/benchmark/results`, prepareFetchOptions("GET"));
    if (!res.ok) throw new Error("Failed to load benchmark results");
    return res.json();
  },

  async runBenchmark(): Promise<BenchmarkReport> {
    const res = await fetch(`${API_BASE}/benchmark/run`, prepareFetchOptions("POST"));
    if (!res.ok) throw new Error("Failed to execute benchmark suite");
    return res.json();
  },

  async exportBenchmark(format: "json" | "csv"): Promise<Blob> {
    const res = await fetch(`${API_BASE}/benchmark/export?format=${format}`, prepareFetchOptions("GET"));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Failed to export benchmark ${format.toUpperCase()}`);
    }
    return res.blob();
  },

  // NLIP Protocol
  async processNLIP(nlipMessage: any, agent_id: string, api_key?: string) {
    const params = new URLSearchParams({ agent_id });
    if (api_key) params.set("api_key", api_key);

    const headers: Record<string, string> = {};
    if (api_key) {
      headers["X-Agent-Key"] = api_key;
    }

    const res = await fetch(
      `${API_BASE}/nlip/process?${params.toString()}`,
      prepareFetchOptions("POST", headers, nlipMessage)
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "NLIP processing failed");
    }
    return res.json();
  }
};
