"""
ControlPoint Security MCP Server (controlpoint-security-mcp)
Exposes deterministic Type-3 authorization, permission validation, policy checking,
argument inspection, sensitive-data redaction, and security event recording over MCP.
Supports STDIO and Streamable HTTP transports.
"""
import argparse
import json
from typing import Any, Dict, List, Optional
from mcp.server.mcpserver import MCPServer

from backend.app.engine.audit import AuditLogger
from backend.app.engine.identity import IdentityValidator
from backend.app.engine.normalizer import RequestNormalizer
from backend.app.engine.policy_engine import PolicyEngine
from backend.app.engine.rate_limiter import rate_limiter
from backend.app.engine.response_inspector import ResponseInspector
from backend.app.models.entities import Agent, Policy
from backend.app.schemas.schemas import DecisionEnum, NormalizedRequest
from controlpoint_mcp.config import mcp_config
from controlpoint_mcp.security_context import get_db_session

security_mcp = MCPServer(
    name="controlpoint-security-mcp",
    title="ControlPoint Security MCP Server",
    description="Deterministic Type-3 authorization, policy enforcement, argument inspection, and redaction over MCP.",
    version="1.0.0",
)


@security_mcp.tool()
def authorize_tool_call(
    agent_id: str,
    api_key: str,
    tool_name: str,
    operation: str = "read",
    requested_fields: Optional[List[str]] = None,
    parameters: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Perform full ControlPoint-AI Type-3 authorization for an agent tool call:
    1. Normalize request & validate tool/arguments.
    2. Verify cryptographic agent identity (fail-closed).
    3. Enforce per-agent rate limit.
    4. Evaluate deterministic least-privilege policies.
    5. Record tamper-evident SHA-256 audit log entry.
    """
    fields = requested_fields or []
    params = parameters or {}
    if not agent_id or not tool_name:
        return {
            "decision": DecisionEnum.DENY.value,
            "allowed": False,
            "reason": "Invalid arguments: agent_id and tool_name are required.",
            "permitted_fields": [],
            "denied_fields": fields,
            "redacted_fields": [],
        }

    # Enforce MCP tool denylist/allowlist
    clean_tool = tool_name.strip().lower()
    if clean_tool in [d.lower() for d in mcp_config.tool_denylist]:
        return {
            "decision": DecisionEnum.DENY.value,
            "allowed": False,
            "reason": f"Tool '{clean_tool}' is explicitly blocked by MCP denylist.",
            "permitted_fields": [],
            "denied_fields": fields,
            "redacted_fields": [],
        }
    if mcp_config.tool_allowlist and clean_tool not in [a.lower() for a in mcp_config.tool_allowlist]:
        return {
            "decision": DecisionEnum.DENY.value,
            "allowed": False,
            "reason": f"Tool '{clean_tool}' is not in configured MCP tool allowlist.",
            "permitted_fields": [],
            "denied_fields": fields,
            "redacted_fields": [],
        }

    norm_req = RequestNormalizer.normalize_tool_call(
        agent_id=agent_id,
        tool_name=tool_name,
        operation=operation,
        requested_fields=fields,
        parameters=params,
    )

    with get_db_session() as db:
        valid_args, arg_err = RequestNormalizer.validate_arguments(norm_req.parameters)
        if not valid_args:
            log = AuditLogger.log_event(
                db=db,
                agent_id=norm_req.agent_id,
                agent_role="UNAUTHENTICATED",
                tool_name=norm_req.tool_name,
                operation=norm_req.operation,
                requested_fields=norm_req.requested_fields,
                decision=DecisionEnum.DENY.value,
                reason=arg_err or "Malformed arguments",
                redacted_fields=[],
                request_payload={"parameters": norm_req.parameters},
                response_payload=None,
            )
            return {
                "decision": DecisionEnum.DENY.value,
                "allowed": False,
                "reason": arg_err or "Malformed arguments",
                "permitted_fields": [],
                "denied_fields": norm_req.requested_fields,
                "redacted_fields": [],
                "audit_log_id": log.sequence_number,
                "audit_entry_hash": log.entry_hash,
            }

        agent, id_err = IdentityValidator.validate(db, norm_req.agent_id, api_key)
        if not agent:
            reason = id_err or "Agent identity verification failed."
            log = AuditLogger.log_event(
                db=db,
                agent_id=norm_req.agent_id,
                agent_role="UNAUTHENTICATED",
                tool_name=norm_req.tool_name,
                operation=norm_req.operation,
                requested_fields=norm_req.requested_fields,
                decision=DecisionEnum.DENY.value,
                reason=reason,
                redacted_fields=[],
                request_payload={"tool": norm_req.tool_name, "operation": norm_req.operation},
                response_payload=None,
            )
            return {
                "decision": DecisionEnum.DENY.value,
                "allowed": False,
                "reason": reason,
                "permitted_fields": [],
                "denied_fields": norm_req.requested_fields,
                "redacted_fields": [],
                "audit_log_id": log.sequence_number,
                "audit_entry_hash": log.entry_hash,
            }

        is_allowed_rate, remaining, retry_after = rate_limiter.check_limit(
            agent_id=agent.id,
            max_requests=agent.rate_limit_per_minute,
        )
        if not is_allowed_rate:
            reason = f"Rate limit exceeded for '{agent.id}'. Retry after {retry_after:.1f}s."
            log = AuditLogger.log_event(
                db=db,
                agent_id=agent.id,
                agent_role=agent.role,
                tool_name=norm_req.tool_name,
                operation=norm_req.operation,
                requested_fields=norm_req.requested_fields,
                decision=DecisionEnum.THROTTLE.value,
                reason=reason,
                redacted_fields=[],
                request_payload={"tool": norm_req.tool_name, "operation": norm_req.operation},
                response_payload=None,
            )
            return {
                "decision": DecisionEnum.THROTTLE.value,
                "allowed": False,
                "reason": reason,
                "permitted_fields": [],
                "denied_fields": norm_req.requested_fields,
                "redacted_fields": [],
                "rate_limit_remaining": remaining,
                "audit_log_id": log.sequence_number,
                "audit_entry_hash": log.entry_hash,
            }

        decision, reason, permitted, denied, redacted = PolicyEngine.evaluate(db, agent, norm_req)
        allowed = decision in (DecisionEnum.ALLOW, DecisionEnum.REDACT)
        log = AuditLogger.log_event(
            db=db,
            agent_id=agent.id,
            agent_role=agent.role,
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=redacted,
            request_payload={"tool": norm_req.tool_name, "fields": norm_req.requested_fields},
            response_payload={"permitted": permitted, "denied": denied},
        )
        return {
            "decision": decision.value,
            "allowed": allowed,
            "reason": reason,
            "agent_id": agent.id,
            "agent_role": agent.role,
            "permitted_fields": permitted,
            "denied_fields": denied,
            "redacted_fields": redacted,
            "rate_limit_remaining": remaining,
            "audit_log_id": log.sequence_number,
            "audit_entry_hash": log.entry_hash,
        }


@security_mcp.tool()
def validate_permissions(
    agent_id: str,
    api_key: str,
    tool_name: str,
    operation: str = "read",
    requested_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Validate an authenticated agent's least-privilege permissions for a target tool and fields
    without consuming rate-limit quota or writing an audit block.
    """
    fields = requested_fields or []
    with get_db_session() as db:
        agent, id_err = IdentityValidator.validate(db, agent_id.strip(), api_key)
        if not agent:
            return {
                "valid": False,
                "decision": DecisionEnum.DENY.value,
                "reason": id_err or "Agent authentication failed.",
                "permitted_fields": [],
                "denied_fields": fields,
            }
        norm_req = RequestNormalizer.normalize_tool_call(
            agent_id=agent.id,
            tool_name=tool_name,
            operation=operation,
            requested_fields=fields,
            parameters={},
        )
        decision, reason, permitted, denied, _ = PolicyEngine.evaluate(db, agent, norm_req)
        return {
            "valid": decision in (DecisionEnum.ALLOW, DecisionEnum.REDACT),
            "decision": decision.value,
            "agent_id": agent.id,
            "agent_role": agent.role,
            "reason": reason,
            "permitted_fields": permitted,
            "denied_fields": denied,
        }


@security_mcp.tool()
def check_security_policy(
    agent_role: str,
    tool_name: str,
    operation: str = "read",
    requested_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Evaluate active Type-3 security policies for a given role, tool, operation, and fields.
    """
    if not agent_role.strip() or not tool_name.strip():
        return {"error": "agent_role and tool_name are required."}

    with get_db_session() as db:
        synthetic_agent = Agent(id="policy-dryrun", name="Policy Dry-Run", role=agent_role.strip())
        norm_req = NormalizedRequest(
            agent_id="policy-dryrun",
            tool_name=tool_name.strip().lower(),
            operation=operation.strip().lower(),
            requested_fields=[f.strip().lower() for f in (requested_fields or []) if f.strip()],
            parameters={},
        )
        decision, reason, permitted, denied, redacted = PolicyEngine.evaluate(db, synthetic_agent, norm_req)
        active_count = db.query(Policy).filter(Policy.is_active == True).count()
        return {
            "decision": decision.value,
            "reason": reason,
            "permitted_fields": permitted,
            "denied_fields": denied,
            "redacted_fields": redacted,
            "active_policies_evaluated": active_count,
        }


@security_mcp.tool()
def inspect_tool_arguments(
    tool_name: str,
    operation: str = "read",
    parameters: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Normalize and validate tool arguments against ControlPoint-AI injection and bounds rules.
    """
    if not tool_name or not tool_name.strip():
        return {"valid": False, "reason": "tool_name cannot be empty."}
    params = parameters or {}
    norm_req = RequestNormalizer.normalize_tool_call(
        agent_id="arg-inspector",
        tool_name=tool_name,
        operation=operation,
        requested_fields=[],
        parameters=params,
    )
    valid_args, err = RequestNormalizer.validate_arguments(norm_req.parameters)
    return {
        "valid": valid_args,
        "normalized_tool": norm_req.tool_name,
        "normalized_operation": norm_req.operation,
        "reason": err or "Arguments passed validation.",
    }


@security_mcp.tool()
def redact_sensitive_data(
    payload: Any,
    permitted_fields: Optional[List[str]] = None,
    denied_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Inspect outbound tool response payloads and redact unauthorized fields and sensitive PII patterns.
    """
    sanitized, redacted = ResponseInspector.inspect_and_sanitize(
        raw_data=payload,
        permitted_fields=permitted_fields or [],
        denied_fields=denied_fields or ["salary", "national_id", "ssn", "password", "api_key"],
    )
    return {
        "sanitized_payload": sanitized,
        "redacted_fields": redacted,
        "redaction_applied": len(redacted) > 0,
    }


@security_mcp.tool()
def record_security_event(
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
    Record a tamper-evident SHA-256 hash-chained security event in ControlPoint-AI's audit ledger.
    """
    allowed_decisions = {"ALLOW", "DENY", "REDACT", "THROTTLE"}
    clean_decision = (decision or "").strip().upper()
    if clean_decision not in allowed_decisions:
        return {"recorded": False, "error": f"Invalid decision '{decision}'. Must be one of {sorted(allowed_decisions)}."}

    with get_db_session() as db:
        log = AuditLogger.log_event(
            db=db,
            agent_id=agent_id.strip() or "unknown-agent",
            agent_role=agent_role.strip() or "UNKNOWN",
            tool_name=tool_name.strip() or "unknown-tool",
            operation=operation.strip() or "unknown",
            requested_fields=requested_fields or [],
            decision=clean_decision,
            reason=reason.strip() or "Recorded via MCP security server",
            redacted_fields=redacted_fields or [],
            request_payload={"source": "mcp:controlpoint-security-mcp"},
            response_payload={"decision": clean_decision},
        )
        return {
            "recorded": True,
            "sequence_number": log.sequence_number,
            "entry_hash": log.entry_hash,
            "prev_entry_hash": log.prev_entry_hash,
            "timestamp": log.timestamp.isoformat(),
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="ControlPoint Security MCP Server")
    parser.add_argument("--transport", choices=["stdio", "streamable-http"], default="stdio")
    args = parser.parse_args()
    security_mcp.run(transport=args.transport)


if __name__ == "__main__":
    main()
