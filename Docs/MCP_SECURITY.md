# ControlPoint-AI MCP Security Model

MCP endpoints and tool invocations are integrated directly into ControlPoint-AI's fail-closed security architecture:

1. **Remote Streamable HTTP Authentication**: `backend/app/main.py` (`security_middleware`) enforces `Authorization: Bearer <token>`, `X-Admin-Key`, or a valid `cp_session` cookie on all `/mcp/*` routes when `CONTROLPOINT_MCP_REQUIRE_AUTH=true` (default). Unauthenticated requests fail closed with `HTTP 401`.
2. **Pre-Execution Authorization**: `ControlPointMCPClient._pre_execution_authorize` evaluates tool allowlists/denylists, argument bounds (`RequestNormalizer.validate_arguments`), agent identity (`IdentityValidator.validate`), and `PolicyEngine.evaluate` *before* sending `call_tool` over MCP.
3. **Fail-Closed Defaults**: Missing credentials, invalid keys, denylisted tools (`shell_exec`, `raw_sql`, `delete_database`), or missing policies result in `DENY`.
4. **Sensitive Data Redaction**: Both `redact_sensitive_data` (via `ResponseInspector`) and `ControlPointMCPClient.call_tool` (via `SensitiveDataInspector`) mask unauthorized fields and PII patterns.
5. **Sanitized Resources**: `controlpoint-resource-mcp` never returns `api_key_hash`, `ADMIN_API_KEY`, `SECRET_KEY`, `salary`, or `national_id`.
6. **Tamper-Evident Audit Trail**: MCP tool calls and authorization rejections are logged to `AuditLog` with SHA-256 hash chaining (`mcp:<tool_name>`).
