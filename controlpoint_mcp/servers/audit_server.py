"""
ControlPoint Audit & Monitoring MCP Server (controlpoint-audit-mcp)
Exposes tamper-evident audit logging, log retrieval, agent activity inspection,
policy violation detection, and security posture reporting over MCP.
"""
import argparse
from typing import Any, Dict, List, Optional
from mcp.server.mcpserver import MCPServer

from backend.app.engine.audit import AuditLogger
from backend.app.models.entities import Agent, AuditLog, Policy
from controlpoint_mcp.security_context import get_db_session

audit_mcp = MCPServer(
    name="controlpoint-audit-mcp",
    title="ControlPoint Audit & Monitoring MCP Server",
    description="Tamper-evident audit log querying, agent activity inspection, violation detection, and security reporting over MCP.",
    version="1.0.0",
)


@audit_mcp.tool()
def create_audit_log(
    agent_id: str,
    agent_role: str,
    tool_name: str,
    operation: str,
    decision: str,
    reason: str,
    requested_fields: Optional[List[str]] = None,
    redacted_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Append a new SHA-256 hash-chained audit block to ControlPoint-AI's immutable audit log.
    """
    clean_decision = (decision or "").strip().upper()
    if clean_decision not in {"ALLOW", "DENY", "REDACT", "THROTTLE"}:
        return {"created": False, "error": f"Unsupported decision '{decision}'."}

    with get_db_session() as db:
        log = AuditLogger.log_event(
            db=db,
            agent_id=agent_id.strip(),
            agent_role=agent_role.strip(),
            tool_name=tool_name.strip(),
            operation=operation.strip(),
            requested_fields=requested_fields or [],
            decision=clean_decision,
            reason=reason.strip(),
            redacted_fields=redacted_fields or [],
            request_payload={"source": "mcp:controlpoint-audit-mcp"},
            response_payload={"decision": clean_decision},
        )
        return {
            "created": True,
            "sequence_number": log.sequence_number,
            "entry_hash": log.entry_hash,
            "timestamp": log.timestamp.isoformat(),
        }


@audit_mcp.tool()
def retrieve_audit_logs(
    agent_id: Optional[str] = None,
    decision: Optional[str] = None,
    limit: int = 20,
) -> Dict[str, Any]:
    """
    Retrieve recent tamper-evident audit records with optional agent_id and decision filters.
    """
    safe_limit = max(1, min(limit, 100))
    with get_db_session() as db:
        query = db.query(AuditLog)
        if agent_id:
            query = query.filter(AuditLog.agent_id == agent_id.strip())
        if decision:
            query = query.filter(AuditLog.decision == decision.strip().upper())

        rows = query.order_by(AuditLog.sequence_number.desc()).limit(safe_limit).all()
        items = [
            {
                "sequence_number": r.sequence_number,
                "timestamp": r.timestamp.isoformat(),
                "agent_id": r.agent_id,
                "agent_role": r.agent_role,
                "tool_name": r.tool_name,
                "operation": r.operation,
                "decision": r.decision,
                "reason": r.reason,
                "redacted_fields": r.get_redacted_fields(),
                "entry_hash": r.entry_hash,
            }
            for r in rows
        ]
        return {"count": len(items), "logs": items}


@audit_mcp.tool()
def inspect_agent_activity(agent_id: str) -> Dict[str, Any]:
    """
    Summarize recent security activity, decision counts, and status for a specific agent.
    """
    if not agent_id or not agent_id.strip():
        return {"error": "agent_id is required."}

    clean_id = agent_id.strip()
    with get_db_session() as db:
        agent = db.query(Agent).filter(Agent.id == clean_id).first()
        logs = (
            db.query(AuditLog)
            .filter(AuditLog.agent_id == clean_id)
            .order_by(AuditLog.sequence_number.desc())
            .limit(50)
            .all()
        )
        counts = {"ALLOW": 0, "DENY": 0, "REDACT": 0, "THROTTLE": 0}
        for r in logs:
            if r.decision in counts:
                counts[r.decision] += 1

        return {
            "agent_id": clean_id,
            "registered": agent is not None,
            "is_active": agent.is_active if agent else False,
            "role": agent.role if agent else "UNKNOWN",
            "recent_event_count": len(logs),
            "decision_breakdown": counts,
            "last_activity": logs[0].timestamp.isoformat() if logs else None,
        }


@audit_mcp.tool()
def detect_policy_violations(limit: int = 25) -> Dict[str, Any]:
    """
    Detect recent DENY, REDACT, and THROTTLE policy violation events and verify hash-chain integrity.
    """
    safe_limit = max(1, min(limit, 100))
    with get_db_session() as db:
        violations = (
            db.query(AuditLog)
            .filter(AuditLog.decision.in_(["DENY", "REDACT", "THROTTLE"]))
            .order_by(AuditLog.sequence_number.desc())
            .limit(safe_limit)
            .all()
        )
        chain_check = AuditLogger.verify_chain(db)
        return {
            "chain_integrity_valid": chain_check.is_valid,
            "violation_count": len(violations),
            "violations": [
                {
                    "sequence_number": v.sequence_number,
                    "timestamp": v.timestamp.isoformat(),
                    "agent_id": v.agent_id,
                    "tool_name": v.tool_name,
                    "decision": v.decision,
                    "reason": v.reason,
                }
                for v in violations
            ],
        }


@audit_mcp.tool()
def generate_security_report() -> Dict[str, Any]:
    """
    Generate a real-time executive security posture and hash-chain verification report.
    """
    with get_db_session() as db:
        total = db.query(AuditLog).count()
        allowed = db.query(AuditLog).filter(AuditLog.decision == "ALLOW").count()
        denied = db.query(AuditLog).filter(AuditLog.decision == "DENY").count()
        redacted = db.query(AuditLog).filter(AuditLog.decision == "REDACT").count()
        throttled = db.query(AuditLog).filter(AuditLog.decision == "THROTTLE").count()
        active_agents = db.query(Agent).filter(Agent.is_active == True).count()
        active_policies = db.query(Policy).filter(Policy.is_active == True).count()
        chain_check = AuditLogger.verify_chain(db)

        return {
            "total_evaluated_requests": total,
            "decisions": {
                "ALLOW": allowed,
                "DENY": denied,
                "REDACT": redacted,
                "THROTTLE": throttled,
            },
            "active_agents": active_agents,
            "active_policies": active_policies,
            "audit_chain_valid": chain_check.is_valid,
            "verified_audit_blocks": chain_check.verified_records,
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="ControlPoint Audit & Monitoring MCP Server")
    parser.add_argument("--transport", choices=["stdio", "streamable-http"], default="stdio")
    args = parser.parse_args()
    audit_mcp.run(transport=args.transport)


if __name__ == "__main__":
    main()
