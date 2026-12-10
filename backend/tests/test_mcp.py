"""
Comprehensive Automated Tests for ControlPoint-AI Model Context Protocol (MCP) Architecture.
Covers server initialization, STDIO & Streamable HTTP transports, tool/resource/prompt discovery,
tool execution, permission enforcement, redaction, audit logging, connection failures, and invalid args.
"""
import asyncio
import json
import socket
import threading
import time

import pytest
import uvicorn
from fastapi.testclient import TestClient

from backend.app.core.config import settings
from backend.app.engine.seed import SEED_KEYS
from backend.app.main import app
from controlpoint_mcp.client import ControlPointMCPClient, MCPServerTarget, make_builtin_stdio_target
from examples.external_agent_project.agent_runner import run_external_agent_workflow


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def live_http_server():
    """Start a real uvicorn server on an ephemeral port to test Streamable HTTP MCP transport."""
    port = _free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 10.0
    while not server.started and time.time() < deadline:
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(timeout=5)


def test_stdio_discovery_all_three_servers():
    """Verify server initialization, tool, resource, and prompt discovery over real STDIO transport."""
    async def _run():
        sec = await ControlPointMCPClient(make_builtin_stdio_target("controlpoint-security-mcp")).discover_capabilities()
        assert sec["server_name"] == "controlpoint-security-mcp"
        assert sec["protocol_version"]
        sec_tools = {t["name"] for t in sec["tools"]}
        assert sec_tools == {
            "authorize_tool_call",
            "validate_permissions",
            "check_security_policy",
            "inspect_tool_arguments",
            "redact_sensitive_data",
            "record_security_event",
        }

        aud = await ControlPointMCPClient(make_builtin_stdio_target("controlpoint-audit-mcp")).discover_capabilities()
        assert aud["server_name"] == "controlpoint-audit-mcp"
        aud_tools = {t["name"] for t in aud["tools"]}
        assert aud_tools == {
            "create_audit_log",
            "retrieve_audit_logs",
            "inspect_agent_activity",
            "detect_policy_violations",
            "generate_security_report",
        }

        res = await ControlPointMCPClient(make_builtin_stdio_target("controlpoint-resource-mcp")).discover_capabilities()
        assert res["server_name"] == "controlpoint-resource-mcp"
        assert {r["uri"] for r in res["resources"]} == {
            "security://policies",
            "security://permissions",
            "security://agent-status",
            "security://audit-summary",
        }
        assert {p["name"] for p in res["prompts"]} == {
            "security_review",
            "agent_permission_review",
            "tool_call_risk_assessment",
        }

    asyncio.run(_run())


def test_stdio_tool_execution_authorization_redaction_and_audit():
    """Verify tool execution, permission enforcement, redaction, invalid args, and audit creation over STDIO."""
    async def _run():
        sec_client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-security-mcp"))
        audit_client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-audit-mcp"))

        # 1. Authorized tool call (hr-agent-01 reading name, attendance)
        ok_res = await sec_client.call_tool(
            tool_name="authorize_tool_call",
            arguments={
                "agent_id": "hr-agent-01",
                "api_key": SEED_KEYS["hr-agent-01"],
                "tool_name": "employee_directory",
                "operation": "read",
                "requested_fields": ["name", "attendance"],
            },
            enforce_agent_auth=False,
        )
        assert ok_res["ok"] is True
        assert ok_res["result"]["decision"] == "ALLOW"
        assert ok_res["result"]["allowed"] is True

        # 2. Unauthorized field -> REDACT for hr-agent-01 requesting salary
        redact_res = await sec_client.call_tool(
            tool_name="authorize_tool_call",
            arguments={
                "agent_id": "hr-agent-01",
                "api_key": SEED_KEYS["hr-agent-01"],
                "tool_name": "employee_directory",
                "operation": "read",
                "requested_fields": ["name", "salary"],
            },
            enforce_agent_auth=False,
        )
        assert redact_res["result"]["decision"] == "REDACT"
        assert "salary" in redact_res["result"]["redacted_fields"]

        # 3. Unauthorized tool-call rejection (bad agent key -> DENY)
        deny_res = await sec_client.call_tool(
            tool_name="authorize_tool_call",
            arguments={
                "agent_id": "hr-agent-01",
                "api_key": "wrong_key_12345",
                "tool_name": "employee_directory",
                "operation": "read",
                "requested_fields": ["name"],
            },
            enforce_agent_auth=False,
        )
        assert deny_res["result"]["decision"] == "DENY"
        assert deny_res["result"]["allowed"] is False

        # 4. Sensitive data redaction tool
        mask_res = await sec_client.call_tool(
            tool_name="redact_sensitive_data",
            arguments={
                "payload": {"name": "Bob", "salary": 95000, "national_id": "999-11-2222"},
                "permitted_fields": ["name"],
                "denied_fields": ["salary", "national_id"],
            },
            enforce_agent_auth=False,
        )
        assert mask_res["result"]["redaction_applied"] is True
        assert mask_res["result"]["sanitized_payload"]["salary"] == "[REDACTED: SENSITIVE_FIELD]"

        # 5. Invalid arguments rejected by client pre-execution guard (limit out of bounds)
        invalid_res = await sec_client.call_tool(
            tool_name="inspect_tool_arguments",
            arguments={"tool_name": "employee_directory", "limit": -5},
            enforce_agent_auth=False,
        )
        assert invalid_res["blocked"] is True
        assert invalid_res["decision"] == "DENY"

        # 6. Denylisted tool rejected before execution (fail closed)
        denylist_res = await sec_client.call_tool(
            tool_name="shell_exec",
            arguments={"cmd": "whoami"},
            enforce_agent_auth=False,
        )
        assert denylist_res["blocked"] is True
        assert denylist_res["decision"] == "DENY"

        # 7. Protected MCP client call without agent credentials fails closed
        no_auth_res = await sec_client.call_tool(
            tool_name="check_security_policy",
            arguments={"agent_role": "HR Specialist", "tool_name": "employee_directory"},
            enforce_agent_auth=True,
        )
        assert no_auth_res["blocked"] is True
        assert no_auth_res["decision"] == "DENY"

        # 8. Audit & Monitoring MCP Server tools
        report = await audit_client.call_tool(
            tool_name="generate_security_report",
            arguments={},
            enforce_agent_auth=False,
        )
        assert report["ok"] is True
        assert report["result"]["audit_chain_valid"] is True

    asyncio.run(_run())


def test_stdio_resources_and_prompts_no_secrets_exposed():
    """Verify resources & prompts work and never expose secret keys or hashes."""
    async def _run():
        res_client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-resource-mcp"))
        for uri in [
            "security://policies",
            "security://permissions",
            "security://agent-status",
            "security://audit-summary",
        ]:
            data = await res_client.read_resource(uri)
            text = json.dumps(data["content"])
            assert "api_key_hash" not in text
            assert "cp_dev_" not in text
            assert "ADMIN_API_KEY" not in text

        prompt = await res_client.get_prompt("security_review", {"scope": "hr-agents"})
        assert len(prompt["messages"]) >= 1
        assert "hr-agents" in prompt["messages"][0]["content"]

    asyncio.run(_run())


def test_streamable_http_transport_and_auth(live_http_server):
    """Verify Streamable HTTP MCP transport with authentication enforcement and live tool call."""
    # Unauthenticated HTTP request to /mcp/security must fail closed with 401
    import urllib.request
    import urllib.error

    req = urllib.request.Request(f"{live_http_server}/mcp/security/", method="POST", data=b"{}")
    with pytest.raises(urllib.error.HTTPError) as exc_info:
        urllib.request.urlopen(req, timeout=5)
    assert exc_info.value.code == 401

    async def _run():
        target = MCPServerTarget(
            server_id="controlpoint-security-http",
            transport="streamable-http",
            url=f"{live_http_server}/mcp/security/",
            bearer_token=settings.ADMIN_API_KEY,
        )
        client = ControlPointMCPClient(target)
        caps = await client.discover_capabilities()
        assert caps["server_name"] == "controlpoint-security-mcp"
        assert len(caps["tools"]) == 6

        res = await client.call_tool(
            tool_name="check_security_policy",
            arguments={
                "agent_role": "HR Specialist",
                "tool_name": "employee_directory",
                "operation": "read",
                "requested_fields": ["name", "attendance"],
            },
            enforce_agent_auth=False,
        )
        assert res["ok"] is True
        assert res["result"]["decision"] == "ALLOW"

    asyncio.run(_run())


def test_mcp_connection_failure_handling():
    """Verify connection failures for invalid STDIO command or unreachable Streamable HTTP raise cleanly."""
    async def _run():
        bad_stdio = ControlPointMCPClient(
            MCPServerTarget(
                server_id="bad-stdio",
                transport="stdio",
                command="nonexistent_mcp_binary_xyz_12345",
                args=[],
                timeout_seconds=2.0,
            )
        )
        with pytest.raises(Exception):
            await bad_stdio.discover_capabilities()

        bad_http = ControlPointMCPClient(
            MCPServerTarget(
                server_id="bad-http",
                transport="streamable-http",
                url="http://127.0.0.1:59999/mcp",
                timeout_seconds=2.0,
            )
        )
        with pytest.raises(Exception):
            await bad_http.discover_capabilities()

    asyncio.run(_run())


def test_mcp_management_api_and_external_reuse():
    """Verify admin-protected /api/mcp/* endpoints and independent cross-project reuse script."""
    client = TestClient(app)
    assert client.get("/api/mcp/overview").status_code == 401

    login = client.post("/api/auth/login", json={"key": settings.ADMIN_API_KEY})
    assert login.status_code == 200
    csrf = login.json()["csrf_token"]

    ov = client.get("/api/mcp/overview")
    assert ov.status_code == 200
    body = ov.json()
    assert body["endpoint_stats"]["built_servers_count"] == 3
    assert body["endpoint_stats"]["total_tools"] == 11
    assert body["endpoint_stats"]["total_resources"] == 4
    assert body["endpoint_stats"]["total_prompts"] == 3

    # Test real STDIO discovery endpoint
    test_res = client.post(
        "/api/mcp/servers/controlpoint-security-mcp/test",
        headers={"X-CSRF-Token": csrf},
    )
    assert test_res.status_code == 200
    assert test_res.json()["ok"] is True

    # Run independent external agent project workflow
    ext = asyncio.run(run_external_agent_workflow())
    assert len(ext["security_tools"]) == 6
    assert len(ext["audit_tools"]) == 5
    assert len(ext["resources"]) == 4
    assert ext["redaction_result"]["redaction_applied"] is True
