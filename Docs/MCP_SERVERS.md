# ControlPoint-AI MCP Servers

All MCP servers live in `controlpoint_mcp/servers/` and are implemented using `mcp.server.mcpserver.MCPServer` (`mcp==2.3.0`).

## 1. ControlPoint Security MCP Server (`controlpoint-security-mcp`)
- **Module**: `controlpoint_mcp/servers/security_server.py`
- **Transports**: `stdio`, `streamable-http` (`/mcp/security/`)
- **Registered Tools (6)**:
  1. `authorize_tool_call` — Full Type-3 authorization (normalization, argument validation, salted PBKDF2 agent identity check, sliding-window rate limit, deterministic policy evaluation, SHA-256 audit log).
  2. `validate_permissions` — Non-mutating least-privilege permission check for an authenticated agent.
  3. `check_security_policy` — Dry-run policy evaluation for a target role, tool, operation, and fields.
  4. `inspect_tool_arguments` — Normalizes and validates tool arguments against bounds and injection rules.
  5. `redact_sensitive_data` — Runs `ResponseInspector` + `SensitiveDataInspector` on outbound payloads.
  6. `record_security_event` — Appends a tamper-evident SHA-256 hash-chained audit block.

## 2. Audit & Monitoring MCP Server (`controlpoint-audit-mcp`)
- **Module**: `controlpoint_mcp/servers/audit_server.py`
- **Transports**: `stdio`, `streamable-http` (`/mcp/audit/`)
- **Registered Tools (5)**:
  1. `create_audit_log` — Appends a SHA-256 chained audit record.
  2. `retrieve_audit_logs` — Queries audit records with `agent_id`, `decision`, and `limit` filters.
  3. `inspect_agent_activity` — Summarizes recent decisions and active status for an agent.
  4. `detect_policy_violations` — Lists `DENY`/`REDACT`/`THROTTLE` events and verifies hash-chain integrity.
  5. `generate_security_report` — Produces an aggregate posture and chain-verification report.

## 3. Agent Resource MCP Server (`controlpoint-resource-mcp`)
- **Module**: `controlpoint_mcp/servers/resource_server.py`
- **Transports**: `stdio`, `streamable-http` (`/mcp/resources/`)
- **Registered Resources (4)** (strictly sanitized — no API key hashes, admin secrets, or PII):
  - `security://policies`
  - `security://permissions`
  - `security://agent-status`
  - `security://audit-summary`
- **Registered Prompts (3)**:
  - `security_review(scope)`
  - `agent_permission_review(agent_id)`
  - `tool_call_risk_assessment(tool_name, operation, requested_fields)`
