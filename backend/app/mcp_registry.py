"""
ControlPoint-AI MCP Server Registry & Live Connection Manager.
Tracks built-in and external MCP servers, performs real MCP protocol discovery
via ControlPointMCPClient, and aggregates live tool/resource/prompt registries.
"""
import datetime
import json
import sys
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from backend.app.models.entities import AuditLog, MCPServerRegistration
from controlpoint_mcp.client import ControlPointMCPClient, MCPServerTarget


BUILTIN_SERVERS = [
    {
        "id": "controlpoint-security-mcp",
        "name": "ControlPoint Security MCP Server",
        "origin_type": "built",
        "transport": "stdio + streamable-http",
        "endpoint_or_command": sys.executable,
        "args": ["-m", "controlpoint_mcp.servers.security_server", "--transport", "stdio"],
        "http_path": "/mcp/security",
        "auth_required": True,
        "reuse_projects": ["ControlPoint-AI", "examples/external_agent_project"],
    },
    {
        "id": "controlpoint-audit-mcp",
        "name": "ControlPoint Audit & Monitoring MCP Server",
        "origin_type": "built",
        "transport": "stdio + streamable-http",
        "endpoint_or_command": sys.executable,
        "args": ["-m", "controlpoint_mcp.servers.audit_server", "--transport", "stdio"],
        "http_path": "/mcp/audit",
        "auth_required": True,
        "reuse_projects": ["ControlPoint-AI", "examples/external_agent_project"],
    },
    {
        "id": "controlpoint-resource-mcp",
        "name": "ControlPoint Agent Resource MCP Server",
        "origin_type": "built",
        "transport": "stdio + streamable-http",
        "endpoint_or_command": sys.executable,
        "args": ["-m", "controlpoint_mcp.servers.resource_server", "--transport", "stdio"],
        "http_path": "/mcp/resources",
        "auth_required": True,
        "reuse_projects": ["ControlPoint-AI", "examples/external_agent_project"],
    },
]


def _get_builtin_live_capabilities(server_id: str) -> Optional[Dict[str, Any]]:
    """Inspect registered tools/resources/prompts directly from the MCPServer instance."""
    if server_id == "controlpoint-security-mcp":
        from controlpoint_mcp.servers.security_server import security_mcp as srv
    elif server_id == "controlpoint-audit-mcp":
        from controlpoint_mcp.servers.audit_server import audit_mcp as srv
    elif server_id == "controlpoint-resource-mcp":
        from controlpoint_mcp.servers.resource_server import resource_mcp as srv
    else:
        return None

    tools = []
    for t in getattr(srv._tool_manager, "list_tools", lambda: [])():
        tools.append({
            "name": t.name,
            "description": t.description or "",
            "input_schema": getattr(t, "parameters", {}),
        })

    resources = []
    for r in getattr(srv._resource_manager, "list_resources", lambda: [])():
        resources.append({
            "uri": str(r.uri),
            "name": r.name or str(r.uri),
            "description": r.description or "",
            "mime_type": getattr(r, "mime_type", "application/json"),
        })

    prompts = []
    for p in getattr(srv._prompt_manager, "list_prompts", lambda: [])():
        prompts.append({
            "name": p.name,
            "description": p.description or "",
            "arguments": [a.name for a in (getattr(p, "arguments", None) or [])],
        })

    return {
        "protocol_version": "2025-11-25",
        "tools": tools,
        "resources": resources,
        "prompts": prompts,
    }


def ensure_builtin_mcp_servers(db: Session) -> None:
    """Seed or refresh built-in MCP server registrations from real MCPServer definitions."""
    for spec in BUILTIN_SERVERS:
        existing = db.query(MCPServerRegistration).filter(MCPServerRegistration.id == spec["id"]).first()
        caps = _get_builtin_live_capabilities(spec["id"]) or {
            "protocol_version": "2025-11-25",
            "tools": [],
            "resources": [],
            "prompts": [],
        }
        if not existing:
            reg = MCPServerRegistration(
                id=spec["id"],
                name=spec["name"],
                origin_type="built",
                protocol_version=caps["protocol_version"],
                transport=spec["transport"],
                endpoint_or_command=spec["endpoint_or_command"],
                args_json=json.dumps(spec["args"]),
                auth_required=spec["auth_required"],
                auth_status="enforced",
                connection_status="ready",
                tools_json=json.dumps(caps["tools"]),
                resources_json=json.dumps(caps["resources"]),
                prompts_json=json.dumps(caps["prompts"]),
                reuse_projects=json.dumps(spec["reuse_projects"]),
            )
            db.add(reg)
        else:
            existing.tools_json = json.dumps(caps["tools"])
            existing.resources_json = json.dumps(caps["resources"])
            existing.prompts_json = json.dumps(caps["prompts"])
    db.commit()


def _serialize_server(reg: MCPServerRegistration) -> Dict[str, Any]:
    tools = json.loads(reg.tools_json or "[]")
    resources = json.loads(reg.resources_json or "[]")
    prompts = json.loads(reg.prompts_json or "[]")
    reuse = json.loads(reg.reuse_projects or "[]")
    args = json.loads(reg.args_json or "[]")
    http_path = None
    for b in BUILTIN_SERVERS:
        if b["id"] == reg.id:
            http_path = b["http_path"]
            break

    return {
        "id": reg.id,
        "name": reg.name,
        "origin_type": reg.origin_type,
        "protocol_version": reg.protocol_version,
        "transport": reg.transport,
        "endpoint_or_command": reg.endpoint_or_command,
        "http_endpoint": http_path or (reg.endpoint_or_command if "http" in reg.transport else None),
        "args": args,
        "auth_required": reg.auth_required,
        "auth_status": reg.auth_status,
        "connection_status": reg.connection_status,
        "tool_count": len(tools),
        "resource_count": len(resources),
        "prompt_count": len(prompts),
        "tools": tools,
        "resources": resources,
        "prompts": prompts,
        "reuse_projects": reuse,
        "last_error": reg.last_error,
        "last_connected_at": reg.last_connected_at.isoformat() if reg.last_connected_at else None,
    }


def build_target_from_registration(
    reg: MCPServerRegistration,
    bearer_token: Optional[str] = None,
) -> MCPServerTarget:
    """Create a ControlPointMCPClient target from a database registration."""
    if "stdio" in reg.transport.lower():
        return MCPServerTarget(
            server_id=reg.id,
            transport="stdio",
            command=reg.endpoint_or_command,
            args=json.loads(reg.args_json or "[]"),
        )
    return MCPServerTarget(
        server_id=reg.id,
        transport="streamable-http",
        url=reg.endpoint_or_command,
        bearer_token=bearer_token,
    )


async def test_and_discover_server(
    db: Session,
    server_id: str,
    bearer_token: Optional[str] = None,
) -> Dict[str, Any]:
    """Run a real MCP initialize + list_tools/resources/prompts handshake against a server."""
    ensure_builtin_mcp_servers(db)
    reg = db.query(MCPServerRegistration).filter(MCPServerRegistration.id == server_id).first()
    if not reg:
        raise ValueError(f"MCP server '{server_id}' not found.")

    target = build_target_from_registration(reg, bearer_token=bearer_token)
    client = ControlPointMCPClient(target)
    try:
        caps = await client.discover_capabilities()
        reg.protocol_version = caps["protocol_version"]
        reg.tools_json = json.dumps(caps["tools"])
        reg.resources_json = json.dumps(caps["resources"])
        reg.prompts_json = json.dumps(caps["prompts"])
        reg.connection_status = "connected"
        reg.auth_status = "authenticated" if reg.auth_required else "open"
        reg.last_error = None
        reg.last_connected_at = datetime.datetime.now(datetime.timezone.utc)
        db.commit()
        db.refresh(reg)
        return {"ok": True, "server": _serialize_server(reg), "discovered": caps}
    except Exception as exc:
        reg.connection_status = "error"
        reg.last_error = str(exc)
        db.commit()
        db.refresh(reg)
        return {"ok": False, "server": _serialize_server(reg), "error": str(exc)}


def get_mcp_overview(db: Session) -> Dict[str, Any]:
    """Return complete real-time MCP inventory, registries, stats, and MCP audit events."""
    ensure_builtin_mcp_servers(db)
    regs = db.query(MCPServerRegistration).order_by(MCPServerRegistration.origin_type.asc(), MCPServerRegistration.id.asc()).all()
    servers = [_serialize_server(r) for r in regs]

    built_servers = [s for s in servers if s["origin_type"] == "built"]
    external_servers = [s for s in servers if s["origin_type"] != "built"]

    tool_registry: List[Dict[str, Any]] = []
    resource_registry: List[Dict[str, Any]] = []
    prompt_registry: List[Dict[str, Any]] = []

    for s in servers:
        for t in s["tools"]:
            tool_registry.append({
                "server_id": s["id"],
                "server_name": s["name"],
                "name": t["name"],
                "description": t.get("description", ""),
            })
        for r in s["resources"]:
            resource_registry.append({
                "server_id": s["id"],
                "server_name": s["name"],
                "uri": r["uri"],
                "name": r.get("name", r["uri"]),
                "mime_type": r.get("mime_type", "application/json"),
            })
        for p in s["prompts"]:
            prompt_registry.append({
                "server_id": s["id"],
                "server_name": s["name"],
                "name": p["name"],
                "description": p.get("description", ""),
                "arguments": p.get("arguments", []),
            })

    mcp_logs = (
        db.query(AuditLog)
        .filter(AuditLog.tool_name.like("mcp:%"))
        .order_by(AuditLog.sequence_number.desc())
        .limit(30)
        .all()
    )
    mcp_events = [
        {
            "sequence_number": l.sequence_number,
            "timestamp": l.timestamp.isoformat(),
            "agent_id": l.agent_id,
            "tool_name": l.tool_name,
            "decision": l.decision,
            "reason": l.reason,
            "entry_hash": l.entry_hash,
        }
        for l in mcp_logs
    ]

    return {
        "servers": servers,
        "built_servers": built_servers,
        "external_servers": external_servers,
        "tool_registry": tool_registry,
        "resource_registry": resource_registry,
        "prompt_registry": prompt_registry,
        "transports": [
            {
                "name": "STDIO",
                "status": "active",
                "usage": "Local subprocess MCP server integration",
            },
            {
                "name": "Streamable HTTP",
                "status": "active",
                "usage": "Remote ASGI MCP endpoints (/mcp/security, /mcp/audit, /mcp/resources)",
            },
        ],
        "client_connections": [
            {
                "client_name": "ControlPointMCPClient",
                "sdk": "mcp==2.3.0",
                "transports": ["stdio", "streamable-http"],
                "security_enforced": True,
            }
        ],
        "endpoint_stats": {
            "total_servers": len(servers),
            "built_servers_count": len(built_servers),
            "external_servers_count": len(external_servers),
            "total_tools": len(tool_registry),
            "total_resources": len(resource_registry),
            "total_prompts": len(prompt_registry),
            "mcp_audit_events_count": db.query(AuditLog).filter(AuditLog.tool_name.like("mcp:%")).count(),
        },
        "recent_mcp_events": mcp_events,
    }
