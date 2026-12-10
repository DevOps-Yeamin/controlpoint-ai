# ControlPoint-AI MCP Integration & Cross-Project Reuse

The `controlpoint_mcp` package is structured as an independent Python package (`controlpoint_mcp/pyproject.toml`) with version `1.0.0` (SemVer).

## Installation in Another Project

```bash
pip install -e /path/to/controlpoint-ai/controlpoint_mcp
```

Or use the configuration template in `controlpoint_mcp/mcp_servers.template.json` for any MCP-compatible host or client.

## Verified Independent Project Reuse

`examples/external_agent_project/agent_runner.py` is a standalone client script outside `backend/` that connects to `controlpoint-security-mcp`, `controlpoint-audit-mcp`, and `controlpoint-resource-mcp` over STDIO, discovers tools/resources, reads `security://policies`, redacts PII via `redact_sensitive_data`, and generates a security report via `generate_security_report`.

## Automated Testing Evidence

Verified by `backend/tests/test_mcp.py`:
- `test_stdio_discovery_all_three_servers` — PASSED
- `test_stdio_tool_execution_authorization_redaction_and_audit` — PASSED
- `test_stdio_resources_and_prompts_no_secrets_exposed` — PASSED
- `test_streamable_http_transport_and_auth` — PASSED
- `test_mcp_connection_failure_handling` — PASSED
- `test_mcp_management_api_and_external_reuse` — PASSED
