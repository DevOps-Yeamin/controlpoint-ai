"""
Independent External AI Agent Project Example
Demonstrates cross-project reuse of ControlPoint-AI's MCP servers from an external client
over STDIO (and optionally Streamable HTTP) using the official MCP SDK.
"""
import asyncio
import sys
from pathlib import Path

# Allow running standalone from examples/external_agent_project/
_ROOT = Path(__file__).resolve().parent.parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from controlpoint_mcp.client import ControlPointMCPClient, make_builtin_stdio_target


async def run_external_agent_workflow() -> dict:
    security_client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-security-mcp"))
    audit_client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-audit-mcp"))
    resource_client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-resource-mcp"))

    # 1. Discover capabilities across all 3 MCP servers
    sec_caps = await security_client.discover_capabilities()
    audit_caps = await audit_client.discover_capabilities()
    res_caps = await resource_client.discover_capabilities()

    # 2. Read non-sensitive policy resource
    policies = await resource_client.read_resource("security://policies")

    # 3. Inspect arguments & redact sensitive data via MCP
    redacted = await security_client.call_tool(
        tool_name="redact_sensitive_data",
        arguments={
            "payload": {"name": "Alice Chen", "salary": 145000, "national_id": "123-45-6789"},
            "permitted_fields": ["name"],
            "denied_fields": ["salary", "national_id"],
        },
        enforce_agent_auth=False,
    )

    # 4. Generate security report via Audit MCP server
    report = await audit_client.call_tool(
        tool_name="generate_security_report",
        arguments={},
        enforce_agent_auth=False,
    )

    return {
        "security_tools": [t["name"] for t in sec_caps["tools"]],
        "audit_tools": [t["name"] for t in audit_caps["tools"]],
        "resources": [r["uri"] for r in res_caps["resources"]],
        "policy_count": len(policies["content"].get("policies", [])),
        "redaction_result": redacted["result"],
        "audit_report": report["result"],
    }


if __name__ == "__main__":
    import json
    output = asyncio.run(run_external_agent_workflow())
    print(json.dumps(output, indent=2))
