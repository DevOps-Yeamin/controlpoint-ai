"""
ControlPoint Agent Resource & Prompt MCP Server (controlpoint-resource-mcp)
Exposes non-sensitive security posture resources (security://*) and governance review prompts.
Strictly excludes API key hashes, admin secrets, and sensitive PII.
"""
import argparse
import json
from typing import List, Optional
from mcp.server.mcpserver import MCPServer

from backend.app.engine.audit import AuditLogger
from backend.app.models.entities import Agent, AuditLog, Policy
from controlpoint_mcp.security_context import get_db_session

resource_mcp = MCPServer(
    name="controlpoint-resource-mcp",
    title="ControlPoint Agent Resource MCP Server",
    description="Non-sensitive security policy, permission matrix, agent status, and audit summary resources + governance prompts.",
    version="1.0.0",
)


@resource_mcp.resource("security://policies")
def get_security_policies_resource() -> str:
    """Return active Type-3 security policy definitions (non-sensitive metadata only)."""
    with get_db_session() as db:
        policies = db.query(Policy).all()
        data = [
            {
                "id": p.id,
                "name": p.name,
                "version": p.version,
                "target_role": p.target_role,
                "target_tool": p.target_tool,
                "allowed_operations": p.get_allowed_operations(),
                "allowed_fields": p.get_allowed_fields(),
                "denied_fields": p.get_denied_fields(),
                "default_action": p.default_action,
                "is_active": p.is_active,
            }
            for p in policies
        ]
        return json.dumps({"policies": data}, indent=2)


@resource_mcp.resource("security://permissions")
def get_permissions_resource() -> str:
    """Return least-privilege role-to-tool permission matrix derived from active policies."""
    with get_db_session() as db:
        policies = db.query(Policy).filter(Policy.is_active == True).all()
        matrix = [
            {
                "role": p.target_role,
                "tool": p.target_tool,
                "operations": p.get_allowed_operations(),
                "permitted_fields": p.get_allowed_fields(),
                "denied_fields": p.get_denied_fields(),
                "fallback": p.default_action,
            }
            for p in policies
        ]
        return json.dumps({"permission_matrix": matrix}, indent=2)


@resource_mcp.resource("security://agent-status")
def get_agent_status_resource() -> str:
    """Return registered agent operational status without exposing credentials or key hashes."""
    with get_db_session() as db:
        agents = db.query(Agent).all()
        data = [
            {
                "id": a.id,
                "name": a.name,
                "role": a.role,
                "is_active": a.is_active,
                "rate_limit_per_minute": a.rate_limit_per_minute,
            }
            for a in agents
        ]
        return json.dumps({"agents": data}, indent=2)


@resource_mcp.resource("security://audit-summary")
def get_audit_summary_resource() -> str:
    """Return aggregate audit decision statistics and hash-chain verification status."""
    with get_db_session() as db:
        total = db.query(AuditLog).count()
        chain_check = AuditLogger.verify_chain(db)
        summary = {
            "total_events": total,
            "allowed": db.query(AuditLog).filter(AuditLog.decision == "ALLOW").count(),
            "denied": db.query(AuditLog).filter(AuditLog.decision == "DENY").count(),
            "redacted": db.query(AuditLog).filter(AuditLog.decision == "REDACT").count(),
            "throttled": db.query(AuditLog).filter(AuditLog.decision == "THROTTLE").count(),
            "chain_integrity_valid": chain_check.is_valid,
            "verified_records": chain_check.verified_records,
        }
        return json.dumps(summary, indent=2)


@resource_mcp.prompt()
def security_review(scope: str = "all") -> str:
    """Prompt template for conducting a ControlPoint-AI security posture review."""
    return (
        f"Perform a Type-3 AI security posture review (scope: {scope}). "
        "Inspect security://policies, security://permissions, and security://audit-summary, "
        "identify over-privileged field grants or high DENY/THROTTLE rates, and verify SHA-256 audit chain integrity."
    )


@resource_mcp.prompt()
def agent_permission_review(agent_id: str) -> str:
    """Prompt template for reviewing least-privilege permissions for a specific AI agent."""
    return (
        f"Review least-privilege permissions for agent '{agent_id}'. "
        "Check security://agent-status and security://permissions, then call validate_permissions "
        "to confirm sensitive PII fields (salary, national_id) are explicitly denied or redacted."
    )


@resource_mcp.prompt()
def tool_call_risk_assessment(
    tool_name: str,
    operation: str = "read",
    requested_fields: Optional[str] = None,
) -> str:
    """Prompt template for assessing the risk of an autonomous agent tool call before execution."""
    fields_str = requested_fields or "none specified"
    return (
        f"Assess risk for tool '{tool_name}' (operation='{operation}', requested_fields='{fields_str}'). "
        "Run inspect_tool_arguments and check_security_policy via MCP before permitting execution."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="ControlPoint Agent Resource MCP Server")
    parser.add_argument("--transport", choices=["stdio", "streamable-http"], default="stdio")
    args = parser.parse_args()
    resource_mcp.run(transport=args.transport)


if __name__ == "__main__":
    main()
