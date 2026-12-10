# ControlPoint-AI MCP Clients

`ControlPointMCPClient` (`controlpoint_mcp/client.py`) is built on the official `mcp` Python SDK (`ClientSession`, `stdio_client`, `streamable_http_client`).

## Capabilities
- Connects to any MCP server over **STDIO** (`StdioServerParameters`) or **Streamable HTTP** (`httpx2.AsyncClient` with `Authorization: Bearer <token>`).
- Dynamically discovers `serverInfo`, `protocolVersion`, tools, resources, and prompts (`discover_capabilities()`).
- Enforces ControlPoint-AI pre-execution security controls before invoking tools (`call_tool()`):
  - Tool allowlist and denylist enforcement
  - Argument validation (`RequestNormalizer.validate_arguments`)
  - Fail-closed agent identity & policy check (`enforce_agent_auth=True`)
  - Outbound PII pattern redaction (`SensitiveDataInspector.redact_data`)
  - Tamper-evident `AuditLogger` recording (`mcp:<tool_name>`)
- Handles timeouts (`asyncio.wait_for`), unreachable servers, and invalid arguments safely.

## Working Python Connection Example (STDIO)

```python
import asyncio
from controlpoint_mcp.client import ControlPointMCPClient, make_builtin_stdio_target

async def main():
    client = ControlPointMCPClient(make_builtin_stdio_target("controlpoint-security-mcp"))
    caps = await client.discover_capabilities()
    print("Tools:", [t["name"] for t in caps["tools"]])

asyncio.run(main())
```

## Working Python Connection Example (Streamable HTTP)

```python
import asyncio, os
from controlpoint_mcp.client import ControlPointMCPClient, MCPServerTarget

async def main():
    target = MCPServerTarget(
        server_id="controlpoint-security-http",
        transport="streamable-http",
        url="http://127.0.0.1:8000/mcp/security/",
        bearer_token=os.environ["ADMIN_API_KEY"],
    )
    client = ControlPointMCPClient(target)
    res = await client.call_tool(
        tool_name="check_security_policy",
        arguments={"agent_role": "HR Specialist", "tool_name": "employee_directory", "requested_fields": ["name"]},
        enforce_agent_auth=False,
    )
    print(res)

asyncio.run(main())
```
