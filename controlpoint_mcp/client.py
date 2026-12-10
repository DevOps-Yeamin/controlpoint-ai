"""
ControlPoint-AI Real Model Context Protocol (MCP) Client.
Connects to MCP servers via STDIO or Streamable HTTP using the official MCP SDK,
dynamically discovers capabilities/tools/resources/prompts, and enforces ControlPoint-AI
authorization, argument validation, sensitive-data redaction, and audit logging.
"""
import asyncio
import json
import os
import sys
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import Any, AsyncIterator, Dict, List, Optional

import httpx2
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamable_http_client

from backend.app.engine.audit import AuditLogger
from backend.app.engine.identity import IdentityValidator
from backend.app.engine.normalizer import RequestNormalizer
from backend.app.engine.policy_engine import PolicyEngine
from backend.app.engine.sensitive_data import SensitiveDataInspector
from backend.app.schemas.schemas import DecisionEnum
from controlpoint_mcp.config import mcp_config
from controlpoint_mcp.security_context import get_db_session


@dataclass
class MCPServerTarget:
    """Connection descriptor for an MCP server over STDIO or Streamable HTTP."""

    server_id: str
    transport: str  # "stdio" | "streamable-http"
    command: Optional[str] = None
    args: List[str] = field(default_factory=list)
    env: Optional[Dict[str, str]] = None
    url: Optional[str] = None
    bearer_token: Optional[str] = None
    timeout_seconds: float = field(default_factory=lambda: mcp_config.timeout_seconds)


class ControlPointMCPClient:
    """
    Security-enforced MCP client supporting STDIO and Streamable HTTP transports.
    """

    def __init__(
        self,
        target: MCPServerTarget,
        tool_allowlist: Optional[List[str]] = None,
        tool_denylist: Optional[List[str]] = None,
    ):
        self.target = target
        self.tool_allowlist = [t.lower() for t in (tool_allowlist or mcp_config.tool_allowlist)]
        self.tool_denylist = [t.lower() for t in (tool_denylist or mcp_config.tool_denylist)]

    @asynccontextmanager
    async def connect(self) -> AsyncIterator[ClientSession]:
        """Open an initialized MCP ClientSession over STDIO or Streamable HTTP."""
        transport = self.target.transport.lower().strip()
        if transport == "stdio":
            if not self.target.command:
                raise ValueError("STDIO transport requires 'command'.")
            merged_env = os.environ.copy()
            if self.target.env:
                merged_env.update(self.target.env)
            params = StdioServerParameters(
                command=self.target.command,
                args=self.target.args,
                env=merged_env,
            )
            async with stdio_client(params) as (read_stream, write_stream):
                async with ClientSession(read_stream, write_stream) as session:
                    await asyncio.wait_for(
                        session.initialize(), timeout=self.target.timeout_seconds
                    )
                    yield session
        elif transport in ("streamable-http", "streamable_http", "http"):
            if not self.target.url:
                raise ValueError("Streamable HTTP transport requires 'url'.")
            headers: Dict[str, str] = {}
            if self.target.bearer_token:
                headers["Authorization"] = f"Bearer {self.target.bearer_token}"
            async with httpx2.AsyncClient(
                headers=headers, timeout=self.target.timeout_seconds
            ) as http_client:
                async with streamable_http_client(
                    self.target.url, http_client=http_client
                ) as streams:
                    read_stream, write_stream = streams[0], streams[1]
                    async with ClientSession(read_stream, write_stream) as session:
                        await asyncio.wait_for(
                            session.initialize(), timeout=self.target.timeout_seconds
                        )
                        yield session
        else:
            raise ValueError(f"Unsupported MCP transport: {self.target.transport}")

    async def discover_capabilities(self) -> Dict[str, Any]:
        """Connect, initialize, and dynamically list server info, tools, resources, and prompts."""
        async with self.connect() as session:
            init_res = await asyncio.wait_for(
                session.initialize(), timeout=self.target.timeout_seconds
            )
            tools_res = await asyncio.wait_for(
                session.list_tools(), timeout=self.target.timeout_seconds
            )

            resources: List[Dict[str, Any]] = []
            try:
                res_list = await asyncio.wait_for(
                    session.list_resources(), timeout=self.target.timeout_seconds
                )
                resources = [
                    {
                        "uri": str(r.uri),
                        "name": r.name,
                        "description": getattr(r, "description", None) or "",
                        "mime_type": getattr(r, "mime_type", None) or "application/json",
                    }
                    for r in res_list.resources
                ]
            except Exception:
                resources = []

            prompts: List[Dict[str, Any]] = []
            try:
                prompt_list = await asyncio.wait_for(
                    session.list_prompts(), timeout=self.target.timeout_seconds
                )
                prompts = [
                    {
                        "name": p.name,
                        "description": p.description or "",
                        "arguments": [a.name for a in (p.arguments or [])],
                    }
                    for p in prompt_list.prompts
                ]
            except Exception:
                prompts = []

            tools = [
                {
                    "name": t.name,
                    "description": t.description or "",
                    "input_schema": getattr(t, "input_schema", None) or getattr(t, "inputSchema", {}),
                }
                for t in tools_res.tools
            ]

            server_info = getattr(init_res, "server_info", None) or getattr(init_res, "serverInfo", None)
            proto_ver = getattr(init_res, "protocol_version", None) or getattr(init_res, "protocolVersion", "")

            return {
                "server_id": self.target.server_id,
                "server_name": server_info.name if server_info else self.target.server_id,
                "server_version": server_info.version if server_info else "unknown",
                "protocol_version": str(proto_ver),
                "transport": self.target.transport,
                "tools": tools,
                "resources": resources,
                "prompts": prompts,
            }

    def _pre_execution_authorize(
        self,
        tool_name: str,
        arguments: Dict[str, Any],
        agent_id: Optional[str],
        api_key: Optional[str],
        enforce_agent_auth: bool,
    ) -> Dict[str, Any]:
        """
        Enforce ControlPoint-AI security controls BEFORE executing an MCP tool.
        Fails closed if authorization cannot be established.
        """
        clean_tool = (tool_name or "").strip().lower()
        if not clean_tool:
            return {"allowed": False, "decision": DecisionEnum.DENY.value, "reason": "Tool name is required."}

        if clean_tool in self.tool_denylist:
            return {
                "allowed": False,
                "decision": DecisionEnum.DENY.value,
                "reason": f"MCP denylist blocked tool '{clean_tool}'.",
            }
        if self.tool_allowlist and clean_tool not in self.tool_allowlist:
            return {
                "allowed": False,
                "decision": DecisionEnum.DENY.value,
                "reason": f"Tool '{clean_tool}' is not in MCP allowlist.",
            }

        valid_args, arg_err = RequestNormalizer.validate_arguments(arguments or {})
        if not valid_args:
            return {
                "allowed": False,
                "decision": DecisionEnum.DENY.value,
                "reason": arg_err or "Invalid MCP tool arguments.",
            }

        if not enforce_agent_auth:
            return {"allowed": True, "decision": DecisionEnum.ALLOW.value, "reason": "System-level MCP call."}

        if not agent_id or not api_key:
            return {
                "allowed": False,
                "decision": DecisionEnum.DENY.value,
                "reason": "Fail-closed: agent_id and api_key are required for protected MCP tool execution.",
            }

        with get_db_session() as db:
            agent, err = IdentityValidator.validate(db, agent_id.strip(), api_key)
            if not agent:
                AuditLogger.log_event(
                    db=db,
                    agent_id=agent_id.strip(),
                    agent_role="UNAUTHENTICATED",
                    tool_name=f"mcp:{clean_tool}",
                    operation="execute",
                    requested_fields=[],
                    decision=DecisionEnum.DENY.value,
                    reason=err or "MCP client agent authentication failed.",
                    redacted_fields=[],
                    request_payload={"server_id": self.target.server_id, "tool": clean_tool},
                    response_payload=None,
                )
                return {
                    "allowed": False,
                    "decision": DecisionEnum.DENY.value,
                    "reason": err or "Agent authentication failed.",
                }

            # Evaluate least-privilege policy if target_tool matches a configured policy
            norm_req = RequestNormalizer.normalize_tool_call(
                agent_id=agent.id,
                tool_name=clean_tool,
                operation="execute",
                requested_fields=[],
                parameters=arguments or {},
            )
            decision, reason, permitted, denied, _ = PolicyEngine.evaluate(db, agent, norm_req)
            # If the tool is explicitly governed by a policy and denied, block it
            if decision == DecisionEnum.DENY and "Default Deny" not in reason:
                AuditLogger.log_event(
                    db=db,
                    agent_id=agent.id,
                    agent_role=agent.role,
                    tool_name=f"mcp:{clean_tool}",
                    operation="execute",
                    requested_fields=[],
                    decision=DecisionEnum.DENY.value,
                    reason=reason,
                    redacted_fields=[],
                    request_payload={"server_id": self.target.server_id, "tool": clean_tool},
                    response_payload=None,
                )
                return {"allowed": False, "decision": DecisionEnum.DENY.value, "reason": reason}

            return {
                "allowed": True,
                "decision": DecisionEnum.ALLOW.value,
                "reason": "Authorized",
                "agent_id": agent.id,
                "agent_role": agent.role,
                "permitted_fields": permitted,
                "denied_fields": denied,
            }

    async def call_tool(
        self,
        tool_name: str,
        arguments: Optional[Dict[str, Any]] = None,
        agent_id: Optional[str] = None,
        api_key: Optional[str] = None,
        enforce_agent_auth: bool = True,
    ) -> Dict[str, Any]:
        """
        Execute an MCP tool call with pre-execution authorization, response validation,
        sensitive-data redaction, and tamper-evident audit logging.
        """
        args = arguments or {}
        auth_check = self._pre_execution_authorize(
            tool_name=tool_name,
            arguments=args,
            agent_id=agent_id,
            api_key=api_key,
            enforce_agent_auth=enforce_agent_auth,
        )
        if not auth_check["allowed"]:
            return {
                "ok": False,
                "blocked": True,
                "decision": auth_check["decision"],
                "reason": auth_check["reason"],
                "result": None,
            }

        async with self.connect() as session:
            raw_res = await asyncio.wait_for(
                session.call_tool(tool_name, arguments=args),
                timeout=self.target.timeout_seconds,
            )

        texts: List[str] = []
        for block in raw_res.content:
            text = getattr(block, "text", None)
            if text is not None:
                texts.append(text)
        joined = "\n".join(texts)
        try:
            parsed: Any = json.loads(joined) if joined else {}
        except Exception:
            parsed = joined

        # Outbound PII pattern redaction
        sanitized, redacted = SensitiveDataInspector.redact_data(
            parsed, denied_fields=set(), redact_patterns=True
        )

        is_err = bool(getattr(raw_res, "is_error", False))
        with get_db_session() as db:
            AuditLogger.log_event(
                db=db,
                agent_id=auth_check.get("agent_id", "mcp-system"),
                agent_role=auth_check.get("agent_role", "MCP_CLIENT"),
                tool_name=f"mcp:{tool_name}",
                operation="execute",
                requested_fields=[],
                decision=DecisionEnum.REDACT.value if redacted else DecisionEnum.ALLOW.value,
                reason=f"MCP tool '{tool_name}' executed via '{self.target.server_id}' ({self.target.transport}).",
                redacted_fields=redacted,
                request_payload={"server_id": self.target.server_id, "tool": tool_name},
                response_payload={"is_error": is_err, "redacted_count": len(redacted)},
            )

        return {
            "ok": not is_err,
            "blocked": False,
            "decision": DecisionEnum.REDACT.value if redacted else DecisionEnum.ALLOW.value,
            "redacted_fields": redacted,
            "result": sanitized,
        }

    async def read_resource(self, uri: str) -> Dict[str, Any]:
        """Read an MCP resource URI through an active session."""
        async with self.connect() as session:
            res = await asyncio.wait_for(
                session.read_resource(uri), timeout=self.target.timeout_seconds
            )
        contents = [getattr(c, "text", str(c)) for c in res.contents]
        joined = "\n".join(contents)
        try:
            parsed = json.loads(joined)
        except Exception:
            parsed = joined
        return {"uri": uri, "content": parsed}

    async def get_prompt(self, name: str, arguments: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
        """Fetch an MCP prompt template through an active session."""
        async with self.connect() as session:
            res = await asyncio.wait_for(
                session.get_prompt(name, arguments=arguments or {}),
                timeout=self.target.timeout_seconds,
            )
        messages = [
            {
                "role": m.role,
                "content": getattr(m.content, "text", str(m.content)),
            }
            for m in res.messages
        ]
        return {"name": name, "description": res.description or "", "messages": messages}


def make_builtin_stdio_target(server_id: str) -> MCPServerTarget:
    """Create a STDIO MCPServerTarget for one of ControlPoint-AI's built-in MCP servers."""
    module_map = {
        "controlpoint-security-mcp": "controlpoint_mcp.servers.security_server",
        "controlpoint-audit-mcp": "controlpoint_mcp.servers.audit_server",
        "controlpoint-resource-mcp": "controlpoint_mcp.servers.resource_server",
    }
    mod = module_map.get(server_id)
    if not mod:
        raise ValueError(f"Unknown built-in MCP server '{server_id}'.")
    return MCPServerTarget(
        server_id=server_id,
        transport="stdio",
        command=sys.executable,
        args=["-m", mod, "--transport", "stdio"],
    )
