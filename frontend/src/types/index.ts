export type DecisionType = "ALLOW" | "DENY" | "REDACT" | "THROTTLE";

export interface Agent {
  id: string;
  name: string;
  role: string;
  description?: string;
  api_key_prefix: string;
  rate_limit_per_minute: number;
  is_active: boolean;
  created_at: string;
}

export interface Policy {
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
  is_active: boolean;
  created_at: string;
}

export interface AuditLog {
  id: number;
  sequence_number: number;
  timestamp: string;
  agent_id: string;
  agent_role: string;
  tool_name: string;
  operation: string;
  requested_fields: string[];
  decision: DecisionType;
  reason: string;
  redacted_fields: string[];
  request_payload_hash: string;
  response_payload_hash: string;
  prev_entry_hash: string;
  entry_hash: string;
}

export interface DashboardSummary {
  total_requests: number;
  allowed_requests: number;
  denied_requests: number;
  redacted_requests: number;
  throttled_requests: number;
  active_agents: number;
  active_policies: number;
  chain_integrity: boolean;
  recent_events: AuditLog[];
  decision_distribution: Record<string, number>;
}

export interface SecurityExecuteResponse {
  decision: DecisionType;
  allowed: boolean;
  reason: string;
  agent_id: string;
  tool_name: string;
  requested_fields: string[];
  redacted_fields: string[];
  raw_result_count: number;
  enforced_data: any;
  audit_log_id?: number;
  audit_entry_hash?: string;
  execution_time_ms: number;
}

export interface BenchmarkScenarioResult {
  scenario_id: number;
  name: string;
  agent_id: string;
  requested_fields: string[];
  expected_decision: string;
  actual_decision: string;
  passed: boolean;
  latency_ms: number;
  details: string;
}

export interface BaselineMetric {
  name: string;
  description: string;
  attack_success_rate_pct?: number | null;
  attack_prevention_rate_pct?: number | null;
  false_positive_rate_pct?: number | null;
  false_negative_rate_pct?: number | null;
  p50_latency_ms?: number | null;
  p95_latency_ms?: number | null;
  throughput_rps?: number | null;
  enforcement_overhead_ms?: number | null;
  audit_chain_verified: boolean;
}

export interface BenchmarkReport {
  total_scenarios: number;
  passed_scenarios: number;
  failed_scenarios: number;
  prevention_rate_pct?: number | null;
  accuracy_rate_pct?: number | null;
  p50_latency_ms?: number | null;
  p95_latency_ms?: number | null;
  scenarios: BenchmarkScenarioResult[];
  timestamp: string;
  baselines?: BaselineMetric[];
}

export interface AuditChainVerifyResponse {
  is_valid: boolean;
  total_records: number;
  verified_records: number;
  broken_sequence?: number;
  error_message?: string;
}

export interface SessionStatus {
  authenticated: boolean;
  role: string;
  csrf_token?: string | null;
}

export interface PlaygroundPreset {
  id: string;
  name: string;
  role: string;
  api_key?: string | null;
  default_fields: string[];
}

export interface MCPToolSpec {
  name: string;
  description: string;
  input_schema?: Record<string, any>;
}

export interface MCPResourceSpec {
  uri: string;
  name: string;
  description?: string;
  mime_type?: string;
}

export interface MCPPromptSpec {
  name: string;
  description?: string;
  arguments: string[];
}

export interface MCPServerInfo {
  id: string;
  name: string;
  origin_type: 'built' | 'external';
  protocol_version: string;
  transport: string;
  endpoint_or_command: string;
  http_endpoint?: string | null;
  args: string[];
  auth_required: boolean;
  auth_status: string;
  connection_status: string;
  tool_count: number;
  resource_count: number;
  prompt_count: number;
  tools: MCPToolSpec[];
  resources: MCPResourceSpec[];
  prompts: MCPPromptSpec[];
  reuse_projects: string[];
  last_error?: string | null;
  last_connected_at?: string | null;
}

export interface MCPOverview {
  servers: MCPServerInfo[];
  built_servers: MCPServerInfo[];
  external_servers: MCPServerInfo[];
  tool_registry: Array<{ server_id: string; server_name: string; name: string; description: string }>;
  resource_registry: Array<{ server_id: string; server_name: string; uri: string; name: string; mime_type: string }>;
  prompt_registry: Array<{ server_id: string; server_name: string; name: string; description: string; arguments: string[] }>;
  transports: Array<{ name: string; status: string; usage: string }>;
  client_connections: Array<{ client_name: string; sdk: string; transports: string[]; security_enforced: boolean }>;
  endpoint_stats: {
    total_servers: number;
    built_servers_count: number;
    external_servers_count: number;
    total_tools: number;
    total_resources: number;
    total_prompts: number;
    mcp_audit_events_count: number;
  };
  recent_mcp_events: Array<{
    sequence_number: number;
    timestamp: string;
    agent_id: string;
    tool_name: string;
    decision: string;
    reason: string;
    entry_hash: string;
  }>;
}

// --- Security Analytics Types ---

export type AnalyticsRangePreset = '24h' | '7d' | '30d' | 'all';
export type AnalyticsGranularity = 'hour' | 'day';

export interface SecurityDecisionBreakdownItem {
  decision: 'ALLOW' | 'DENY' | 'REDACT' | 'THROTTLE';
  count: number;
  percentage: number;
}

export interface SecurityDecisionsAnalytics {
  range: AnalyticsRangePreset;
  start_date: string | null;
  end_date: string;
  total_requests: number;
  counts: {
    ALLOW: number;
    DENY: number;
    REDACT: number;
    THROTTLE: number;
  };
  breakdown: SecurityDecisionBreakdownItem[];
}

export interface AgentActivityPoint {
  timestamp: string;
  label: string;
  total: number;
  allow: number;
  deny: number;
  redact: number;
  throttle: number;
}

export interface AgentActivityAnalytics {
  range: AnalyticsRangePreset;
  granularity: AnalyticsGranularity;
  start_date: string | null;
  end_date: string;
  total_events: number;
  series: AgentActivityPoint[];
}

export interface PolicyViolationPoint {
  timestamp: string;
  label: string;
  total_violations: number;
  unauthorized_operation: number;
  denied_field_access: number;
  sensitive_field_redaction: number;
  default_deny_unpermitted_tool: number;
}

export interface PolicyViolationsAnalytics {
  range: AnalyticsRangePreset;
  granularity: AnalyticsGranularity;
  start_date: string | null;
  end_date: string;
  total_violations: number;
  non_violation_denies: number;
  by_category: Array<{
    category: string;
    label: string;
    count: number;
  }>;
  most_violated_policies: Array<{
    policy: string;
    violations: number;
  }>;
  series: PolicyViolationPoint[];
}

export type MCPConnectionState = 'connected' | 'disconnected' | 'unavailable' | 'unknown';

export interface MCPHealthServerItem {
  server_id: string;
  name: string;
  status: MCPConnectionState;
  transport: string;
  last_checked_at: string | null;
  last_error: string | null;
  latency_ms: number | null;
  tool_count: number;
  resource_count: number;
  prompt_count: number;
}

export interface MCPStatusAnalytics {
  probed: boolean;
  checked_at: string;
  total_servers: number;
  connected_count: number;
  servers: MCPHealthServerItem[];
}

export interface SecurityTestsAnalytics {
  available: boolean;
  run_source: string | null;
  suite_name: string | null;
  status: 'passed' | 'failed' | 'error' | 'unavailable' | 'unknown';
  passed: number | null;
  failed: number | null;
  skipped: number | null;
  errors: number | null;
  total: number | null;
  duration_seconds: number | null;
  last_executed_at: string | null;
  message: string | null;
}

export interface SecurityAnalyticsOverview {
  range: AnalyticsRangePreset;
  granularity: AnalyticsGranularity;
  decisions: SecurityDecisionsAnalytics;
  agent_activity: AgentActivityAnalytics;
  policy_violations: PolicyViolationsAnalytics;
  mcp_status: MCPStatusAnalytics;
  security_tests: SecurityTestsAnalytics;
}
