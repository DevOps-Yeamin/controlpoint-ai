# ControlPoint-AI MCP Transports

All three built-in servers support **both** official transports in `mcp==2.3.0`:

| Server ID | STDIO Command | Streamable HTTP Mount | Auth |
|---|---|---|---|
| `controlpoint-security-mcp` | `python -m controlpoint_mcp.servers.security_server --transport stdio` | `/mcp/security/` | Bearer / Admin Session |
| `controlpoint-audit-mcp` | `python -m controlpoint_mcp.servers.audit_server --transport stdio` | `/mcp/audit/` | Bearer / Admin Session |
| `controlpoint-resource-mcp` | `python -m controlpoint_mcp.servers.resource_server --transport stdio` | `/mcp/resources/` | Bearer / Admin Session |

## Environment Variables (`controlpoint_mcp/config.py`)
- `CONTROLPOINT_MCP_TOKEN`: Bearer token for remote Streamable HTTP MCP connections (falls back to `ADMIN_API_KEY`).
- `CONTROLPOINT_MCP_REQUIRE_AUTH`: `"true"` (default) to enforce auth on `/mcp/*`.
- `CONTROLPOINT_MCP_TIMEOUT_SECONDS`: Connection/call timeout in seconds (default `15.0`).
- `CONTROLPOINT_MCP_ALLOWLIST`: Optional comma-separated tool allowlist.
- `CONTROLPOINT_MCP_DENYLIST`: Comma-separated blocked tools (default `shell_exec,raw_sql,delete_database`).
