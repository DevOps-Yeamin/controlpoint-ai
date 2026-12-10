import time
import json
import csv
import io
import hmac
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query, Header, Request, Response, status
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.database import get_db
from backend.app.models.entities import Agent, Policy, AuditLog, SyntheticEmployee
from backend.app.schemas.schemas import (
    DecisionEnum,
    AgentCreate,
    AgentUpdate,
    AgentResponse,
    AgentCreateResult,
    PolicyCreate,
    PolicyUpdate,
    PolicyResponse,
    SecurityEvaluateRequest,
    SecurityEvaluateResponse,
    SecurityExecuteRequest,
    SecurityExecuteResponse,
    AuditLogResponse,
    AuditChainVerifyResponse,
    DashboardSummary,
    BenchmarkReport,
    BenchmarkScenarioResult,
    BaselineMetric,
    AdminLoginRequest,
    AdminAuthResponse,
    SessionStatusResponse,
    PlaygroundPreset
)
from backend.app.engine.normalizer import RequestNormalizer
from backend.app.engine.identity import (
    IdentityValidator,
    generate_agent_key,
    hash_api_key,
    verify_api_key_hash
)
from backend.app.engine.rate_limiter import rate_limiter
from backend.app.engine.policy_engine import PolicyEngine
from backend.app.engine.response_inspector import ResponseInspector
from backend.app.engine.audit import AuditLogger
from backend.app.engine.nlip_adapter import NLIPAdapter
from backend.app.tools.hr_tool import EmployeeDirectoryTool
from backend.app.core.config import settings, BASE_DIR
from backend.app.core.auth import (
    verify_admin_access,
    allow_demo_or_admin,
    create_admin_session,
    terminate_admin_session,
    validate_session_cookie,
    AGENT_KEY_PREFIXES
)

router = APIRouter()

# ----------------- Administrative Authentication & Session Management -----------------
@router.post("/auth/login", response_model=AdminAuthResponse, tags=["Authentication"])
def admin_login(
    payload: AdminLoginRequest,
    request: Request,
    response: Response
):
    """
    Authenticate administrator credentials and establish a secure, HttpOnly, SameSite session.
    Protects against credential exposure to browser JavaScript and local storage.
    Issues a cryptographically tied CSRF token for mutating requests.
    """
    key = payload.key or payload.admin_key
    if not key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Administrative key required."
        )

    clean_key = key.strip()

    # Detect privilege escalation: An ordinary agent attempting to act as admin
    if any(clean_key.startswith(p) for p in AGENT_KEY_PREFIXES):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Agent identities cannot authenticate as administrator."
        )

    if not settings.ADMIN_API_KEY or not hmac.compare_digest(clean_key, settings.ADMIN_API_KEY):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed: Invalid administrator credentials."
        )

    is_secure = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "").lower() == "https"
    )
    session_data = create_admin_session(response, is_secure=is_secure)

    return AdminAuthResponse(
        authenticated=True,
        status="authenticated",
        role="superadmin",
        csrf_token=session_data["csrf_token"]
    )

@router.post("/auth/logout", tags=["Authentication"])
def admin_logout(
    request: Request,
    response: Response
):
    """Terminate the administrative session and clear session & CSRF cookies."""
    terminate_admin_session(request, response)
    return {"status": "logged_out", "authenticated": False}

@router.get("/auth/session", response_model=SessionStatusResponse, tags=["Authentication"])
def get_auth_session(
    request: Request
):
    """Check current administrative authentication and session status."""
    session_info = validate_session_cookie(request)
    if session_info:
        _, csrf_token = session_info
        return SessionStatusResponse(
            authenticated=True,
            role="superadmin",
            csrf_token=csrf_token
        )

    if settings.ENABLE_DEMO_MODE and settings.ENVIRONMENT != "production":
        return SessionStatusResponse(
            authenticated=False,
            role="demo_viewer",
            csrf_token=None
        )

    return SessionStatusResponse(
        authenticated=False,
        role="anonymous",
        csrf_token=None
    )

# ----------------- Health -----------------
@router.get("/health", tags=["System"])
def health_check(db: Session = Depends(get_db)):
    """Health check endpoint providing system status and component readiness."""
    try:
        # Check DB connectivity
        db.execute(func.now()).scalar()
        db_status = "connected"
    except Exception as e:
        db_status = f"error: {str(e)}"

    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "organization": settings.ORGANIZATION,
        "tagline": settings.TAGLINE,
        "version": settings.VERSION,
        "database": db_status,
        "environment": settings.ENVIRONMENT,
        "nlip_sdk_available": NLIPAdapter.is_available(),
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

# ----------------- Dashboard -----------------
@router.get("/dashboard/summary", response_model=DashboardSummary, tags=["Dashboard"])
def get_dashboard_summary(
    db: Session = Depends(get_db),
    access: str = Depends(allow_demo_or_admin)
):
    """
    Retrieve security enforcement metrics, audit stats, and decision analytics.
    In public demo mode, separates public telemetry from private audit event data.
    """
    total_logs = db.query(AuditLog).count()
    allowed = db.query(AuditLog).filter(AuditLog.decision == DecisionEnum.ALLOW.value).count()
    denied = db.query(AuditLog).filter(AuditLog.decision == DecisionEnum.DENY.value).count()
    redacted = db.query(AuditLog).filter(AuditLog.decision == DecisionEnum.REDACT.value).count()
    throttled = db.query(AuditLog).filter(AuditLog.decision == DecisionEnum.THROTTLE.value).count()

    active_agents = db.query(Agent).filter(Agent.is_active == True).count()
    active_policies = db.query(Policy).filter(Policy.is_active == True).count()

    chain_check = AuditLogger.verify_chain(db)

    recent_events_data = []
    # Only authenticated administrators can inspect detailed private audit records
    if access == "superadmin":
        recent_logs = db.query(AuditLog).order_by(AuditLog.sequence_number.desc()).limit(8).all()
        for log in recent_logs:
            recent_events_data.append(
                AuditLogResponse(
                    id=log.id,
                    sequence_number=log.sequence_number,
                    timestamp=log.timestamp,
                    agent_id=log.agent_id,
                    agent_role=log.agent_role,
                    tool_name=log.tool_name,
                    operation=log.operation,
                    requested_fields=log.get_requested_fields(),
                    decision=log.decision,
                    reason=log.reason,
                    redacted_fields=log.get_redacted_fields(),
                    request_payload_hash=log.request_payload_hash,
                    response_payload_hash=log.response_payload_hash,
                    prev_entry_hash=log.prev_entry_hash,
                    entry_hash=log.entry_hash
                )
            )

    return DashboardSummary(
        total_requests=total_logs,
        allowed_requests=allowed,
        denied_requests=denied,
        redacted_requests=redacted,
        throttled_requests=throttled,
        active_agents=active_agents,
        active_policies=active_policies,
        chain_integrity=chain_check.is_valid,
        recent_events=recent_events_data,
        decision_distribution={
            "ALLOW": allowed,
            "DENY": denied,
            "REDACT": redacted,
            "THROTTLE": throttled
        }
    )

# ----------------- Agents Management (Protected by Admin Auth) -----------------
@router.get("/agents", response_model=List[AgentResponse], tags=["Agent Management"])
def list_agents(
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: List all registered autonomous agents without exposing secret keys."""
    agents = db.query(Agent).all()
    return agents

@router.post("/agents", response_model=AgentCreateResult, tags=["Agent Management"])
def create_agent(
    payload: AgentCreate,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Register a new autonomous agent with a unique cryptographic API key."""
    existing = db.query(Agent).filter(Agent.id == payload.id).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Agent with ID '{payload.id}' already exists")

    if payload.api_key:
        plain_api_key = payload.api_key
        key_hash = hash_api_key(plain_api_key)
        prefix = f"{plain_api_key[:12]}..."
    else:
        plain_api_key, key_hash, prefix = generate_agent_key(payload.id)

    new_agent = Agent(
        id=payload.id,
        name=payload.name,
        role=payload.role,
        description=payload.description,
        rate_limit_per_minute=payload.rate_limit_per_minute,
        api_key_hash=key_hash,
        api_key_prefix=prefix,
        is_active=True
    )
    db.add(new_agent)
    db.commit()
    db.refresh(new_agent)

    return AgentCreateResult(
        id=new_agent.id,
        name=new_agent.name,
        role=new_agent.role,
        description=new_agent.description,
        rate_limit_per_minute=new_agent.rate_limit_per_minute,
        is_active=new_agent.is_active,
        created_at=new_agent.created_at,
        raw_api_key=plain_api_key
    )

@router.get("/agents/{agent_id}", response_model=AgentResponse, tags=["Agent Management"])
def get_agent(
    agent_id: str,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Retrieve details for a specific registered agent."""
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return agent

@router.put("/agents/{agent_id}", response_model=AgentResponse, tags=["Agent Management"])
def update_agent(
    agent_id: str,
    payload: AgentUpdate,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Update agent attributes."""
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    if payload.name is not None:
        agent.name = payload.name
    if payload.role is not None:
        agent.role = payload.role
    if payload.description is not None:
        agent.description = payload.description
    if payload.rate_limit_per_minute is not None:
        agent.rate_limit_per_minute = payload.rate_limit_per_minute
    if payload.is_active is not None:
        agent.is_active = payload.is_active
    db.commit()
    db.refresh(agent)
    return agent

@router.post("/agents/{agent_id}/revoke", tags=["Agent Management"])
def revoke_agent_credentials(
    agent_id: str,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Revoke an agent's active credentials immediately."""
    success, msg = IdentityValidator.revoke_agent(db, agent_id)
    if not success:
        raise HTTPException(status_code=404, detail=msg)
    return {"status": "success", "agent_id": agent_id, "is_active": False, "detail": msg}

@router.post("/agents/{agent_id}/rotate-key", tags=["Agent Management"])
def rotate_agent_credentials(
    agent_id: str,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Rotate an agent's API key with a fresh salt and invalidate the previous key."""
    new_raw_key, msg = IdentityValidator.rotate_agent_key(db, agent_id)
    if not new_raw_key:
        raise HTTPException(status_code=404, detail=msg)
    return {"status": "success", "agent_id": agent_id, "new_api_key": new_raw_key, "detail": msg}

# ----------------- Policies Management (Protected by Admin Auth) -----------------
@router.get("/policies", response_model=List[PolicyResponse], tags=["Policy Management"])
def list_policies(
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: List all configured Type-3 security policies."""
    policies = db.query(Policy).all()
    results = []
    for p in policies:
        results.append(
            PolicyResponse(
                id=p.id,
                name=p.name,
                version=p.version,
                description=p.description,
                target_role=p.target_role,
                target_tool=p.target_tool,
                allowed_operations=p.get_allowed_operations(),
                allowed_fields=p.get_allowed_fields(),
                denied_fields=p.get_denied_fields(),
                default_action=p.default_action,
                is_active=p.is_active,
                created_at=p.created_at
            )
        )
    return results

@router.post("/policies", response_model=PolicyResponse, tags=["Policy Management"])
def create_policy(
    payload: PolicyCreate,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Create a new explicit Type-3 security policy."""
    existing = db.query(Policy).filter(Policy.id == payload.id).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Policy with ID '{payload.id}' already exists")

    new_policy = Policy(
        id=payload.id,
        name=payload.name,
        version=payload.version,
        description=payload.description,
        target_role=payload.target_role,
        target_tool=payload.target_tool,
        allowed_operations=json.dumps(payload.allowed_operations),
        allowed_fields=json.dumps(payload.allowed_fields),
        denied_fields=json.dumps(payload.denied_fields),
        default_action=payload.default_action,
        is_active=payload.is_active
    )
    db.add(new_policy)
    db.commit()
    db.refresh(new_policy)

    return PolicyResponse(
        id=new_policy.id,
        name=new_policy.name,
        version=new_policy.version,
        description=new_policy.description,
        target_role=new_policy.target_role,
        target_tool=new_policy.target_tool,
        allowed_operations=new_policy.get_allowed_operations(),
        allowed_fields=new_policy.get_allowed_fields(),
        denied_fields=new_policy.get_denied_fields(),
        default_action=new_policy.default_action,
        is_active=new_policy.is_active,
        created_at=new_policy.created_at
    )

@router.get("/policies/{policy_id}", response_model=PolicyResponse, tags=["Policy Management"])
def get_policy(
    policy_id: str,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Retrieve details for a specific Type-3 security policy."""
    policy = db.query(Policy).filter(Policy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")
    return PolicyResponse(
        id=policy.id,
        name=policy.name,
        version=policy.version,
        description=policy.description,
        target_role=policy.target_role,
        target_tool=policy.target_tool,
        allowed_operations=policy.get_allowed_operations(),
        allowed_fields=policy.get_allowed_fields(),
        denied_fields=policy.get_denied_fields(),
        default_action=policy.default_action,
        is_active=policy.is_active,
        created_at=policy.created_at
    )

@router.put("/policies/{policy_id}", response_model=PolicyResponse, tags=["Policy Management"])
def update_policy(
    policy_id: str,
    payload: PolicyUpdate,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Update configuration of an existing security policy."""
    policy = db.query(Policy).filter(Policy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")
    if payload.name is not None:
        policy.name = payload.name
    if payload.version is not None:
        policy.version = payload.version
    if payload.description is not None:
        policy.description = payload.description
    if payload.target_role is not None:
        policy.target_role = payload.target_role
    if payload.target_tool is not None:
        policy.target_tool = payload.target_tool
    if payload.allowed_operations is not None:
        policy.allowed_operations = json.dumps(payload.allowed_operations)
    if payload.allowed_fields is not None:
        policy.allowed_fields = json.dumps(payload.allowed_fields)
    if payload.denied_fields is not None:
        policy.denied_fields = json.dumps(payload.denied_fields)
    if payload.default_action is not None:
        policy.default_action = payload.default_action
    if payload.is_active is not None:
        policy.is_active = payload.is_active
    db.commit()
    db.refresh(policy)
    return PolicyResponse(
        id=policy.id,
        name=policy.name,
        version=policy.version,
        description=policy.description,
        target_role=policy.target_role,
        target_tool=policy.target_tool,
        allowed_operations=policy.get_allowed_operations(),
        allowed_fields=policy.get_allowed_fields(),
        denied_fields=policy.get_denied_fields(),
        default_action=policy.default_action,
        is_active=policy.is_active,
        created_at=policy.created_at
    )

@router.delete("/policies/{policy_id}", tags=["Policy Management"])
def delete_policy(
    policy_id: str,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Delete a security policy."""
    policy = db.query(Policy).filter(Policy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")
    db.delete(policy)
    db.commit()
    return {"status": "success", "policy_id": policy_id, "detail": f"Policy '{policy_id}' successfully deleted"}

# ----------------- Security Evaluation & Execution (Public Playground / Agent Invocation) -----------------
@router.get("/security/playground-presets", response_model=List[PlaygroundPreset], tags=["Security Engine"])
def get_playground_presets():
    """
    Provide interactive presets for the Security Playground.
    In demo / development mode, provides demo agent configurations.
    In production mode or when demo mode is disabled, credentials are never returned.
    """
    if settings.ENABLE_DEMO_MODE and settings.ENVIRONMENT != "production":
        from backend.app.engine.seed import SEED_KEYS
        return [
            PlaygroundPreset(
                id="hr-agent-01",
                name="HR Specialist Agent",
                role="HR Specialist",
                api_key=SEED_KEYS["hr-agent-01"],
                default_fields=["name", "attendance"]
            ),
            PlaygroundPreset(
                id="finance-agent-01",
                name="Finance Operations Agent",
                role="Financial Analyst",
                api_key=SEED_KEYS["finance-agent-01"],
                default_fields=["name", "salary"]
            ),
            PlaygroundPreset(
                id="guest-agent-01",
                name="Guest Directory Agent",
                role="External Guest",
                api_key=SEED_KEYS["guest-agent-01"],
                default_fields=["name", "department"]
            )
        ]
    return [
        PlaygroundPreset(
            id="hr-agent-01",
            name="HR Specialist Agent",
            role="HR Specialist",
            api_key=None,
            default_fields=["name", "attendance"]
        ),
        PlaygroundPreset(
            id="finance-agent-01",
            name="Finance Operations Agent",
            role="Financial Analyst",
            api_key=None,
            default_fields=["name", "salary"]
        ),
        PlaygroundPreset(
            id="guest-agent-01",
            name="Guest Directory Agent",
            role="External Guest",
            api_key=None,
            default_fields=["name", "department"]
        )
    ]

@router.post("/security/evaluate", response_model=SecurityEvaluateResponse, tags=["Security Engine"])
def evaluate_tool_request(req: SecurityEvaluateRequest, db: Session = Depends(get_db)):
    """
    Dry-run policy evaluation.
    Checks identity, rate limits, and explicit policies without executing the underlying tool.
    """
    # 1. Normalize
    norm_req = RequestNormalizer.normalize_tool_call(
        agent_id=req.agent_id,
        tool_name=req.tool_name,
        operation=req.operation,
        requested_fields=req.requested_fields,
        parameters=req.parameters
    )

    # Pre-execution: Validate Tool Identification
    is_valid_tool, tool_err = RequestNormalizer.validate_tool_name(norm_req.tool_name)
    if not is_valid_tool:
        return SecurityEvaluateResponse(
            decision=DecisionEnum.DENY,
            allowed=False,
            reason=tool_err or "Unknown tool",
            agent_id=norm_req.agent_id,
            target_tool=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            permitted_fields=[],
            denied_fields=norm_req.requested_fields,
            redacted_fields=[],
            timestamp=datetime.now(timezone.utc),
            rate_limit_remaining=0
        )

    # Pre-execution: Validate Arguments
    is_valid_args, arg_err = RequestNormalizer.validate_arguments(norm_req.parameters)
    if not is_valid_args:
        return SecurityEvaluateResponse(
            decision=DecisionEnum.DENY,
            allowed=False,
            reason=arg_err or "Malformed arguments",
            agent_id=norm_req.agent_id,
            target_tool=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            permitted_fields=[],
            denied_fields=norm_req.requested_fields,
            redacted_fields=[],
            timestamp=datetime.now(timezone.utc),
            rate_limit_remaining=0
        )

    # 2. Validate Agent Identity
    agent, identity_error = IdentityValidator.validate(db, norm_req.agent_id, req.api_key)
    if not agent:
        return SecurityEvaluateResponse(
            decision=DecisionEnum.DENY,
            allowed=False,
            reason=f"Identity Validation Failed: {identity_error}",
            agent_id=norm_req.agent_id,
            target_tool=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            permitted_fields=[],
            denied_fields=norm_req.requested_fields,
            redacted_fields=[],
            timestamp=datetime.now(timezone.utc),
            rate_limit_remaining=0
        )

    # 3. Rate Limit Check
    is_rate_allowed, remaining, _ = rate_limiter.check_limit(
        agent.id,
        max_requests=agent.rate_limit_per_minute,
        window_seconds=60
    )
    if not is_rate_allowed:
        return SecurityEvaluateResponse(
            decision=DecisionEnum.THROTTLE,
            allowed=False,
            reason=f"Rate limit exceeded for agent '{agent.id}' ({agent.rate_limit_per_minute} req/min)",
            agent_id=agent.id,
            agent_role=agent.role,
            target_tool=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            permitted_fields=[],
            denied_fields=norm_req.requested_fields,
            redacted_fields=[],
            timestamp=datetime.now(timezone.utc),
            rate_limit_remaining=0
        )

    # 4. Policy Evaluation
    decision, reason, permitted, denied, redacted = PolicyEngine.evaluate(db, agent, norm_req)

    return SecurityEvaluateResponse(
        decision=decision,
        allowed=(decision in [DecisionEnum.ALLOW, DecisionEnum.REDACT]),
        reason=reason,
        agent_id=agent.id,
        agent_role=agent.role,
        target_tool=norm_req.tool_name,
        operation=norm_req.operation,
        requested_fields=norm_req.requested_fields,
        permitted_fields=permitted,
        denied_fields=denied,
        redacted_fields=redacted,
        timestamp=datetime.now(timezone.utc),
        rate_limit_remaining=remaining
    )

@router.post("/security/execute", response_model=SecurityExecuteResponse, tags=["Security Engine"])
def execute_tool_request(req: SecurityExecuteRequest, db: Session = Depends(get_db)):
    """
    End-to-end policy-enforced tool execution pipeline.
    Steps:
    1. Request Normalization
    2. Tool Identification & Argument Validation
    3. Identity Validation (Cryptographic API Key)
    4. Progressive Lockout Check & Rate Limiting
    5. Deterministic Policy Evaluation (ALLOW, DENY, REDACT, THROTTLE)
    6. Tool Execution (Blocked on DENY/THROTTLE)
    7. Post-Execution Response Inspection & Selective Redaction
    8. SHA-256 Tamper-Evident Audit Logging
    """
    start_time = time.perf_counter()

    # 1. Normalize
    norm_req = RequestNormalizer.normalize_tool_call(
        agent_id=req.agent_id,
        tool_name=req.tool_name,
        operation=req.operation,
        requested_fields=req.requested_fields,
        parameters=req.parameters
    )

    # 2. Tool Identification Validation
    is_valid_tool, tool_err = RequestNormalizer.validate_tool_name(norm_req.tool_name)
    if not is_valid_tool:
        decision = DecisionEnum.DENY
        reason = tool_err or f"Tool Identification Failed: Unknown tool '{norm_req.tool_name}'"
        audit_entry = AuditLogger.log_event(
            db=db,
            agent_id=norm_req.agent_id,
            agent_role="UNKNOWN",
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=[],
            request_payload=req.model_dump(),
            response_payload={"error": reason}
        )
        elapsed = (time.perf_counter() - start_time) * 1000
        return SecurityExecuteResponse(
            decision=decision,
            allowed=False,
            reason=reason,
            agent_id=norm_req.agent_id,
            tool_name=norm_req.tool_name,
            requested_fields=norm_req.requested_fields,
            redacted_fields=[],
            raw_result_count=0,
            enforced_data=None,
            audit_log_id=audit_entry.id,
            audit_entry_hash=audit_entry.entry_hash,
            execution_time_ms=round(elapsed, 2)
        )

    # 3. Argument Validation (Pre-execution syntax & injection checks)
    is_valid_args, arg_err = RequestNormalizer.validate_arguments(norm_req.parameters)
    if not is_valid_args:
        decision = DecisionEnum.DENY
        reason = arg_err or "Argument Validation Failed: Malformed or malicious parameter syntax"
        audit_entry = AuditLogger.log_event(
            db=db,
            agent_id=norm_req.agent_id,
            agent_role="UNKNOWN",
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=[],
            request_payload=req.model_dump(),
            response_payload={"error": reason}
        )
        elapsed = (time.perf_counter() - start_time) * 1000
        return SecurityExecuteResponse(
            decision=decision,
            allowed=False,
            reason=reason,
            agent_id=norm_req.agent_id,
            tool_name=norm_req.tool_name,
            requested_fields=norm_req.requested_fields,
            redacted_fields=[],
            raw_result_count=0,
            enforced_data=None,
            audit_log_id=audit_entry.id,
            audit_entry_hash=audit_entry.entry_hash,
            execution_time_ms=round(elapsed, 2)
        )

    # 4. Validate Identity
    agent, identity_error = IdentityValidator.validate(db, norm_req.agent_id, req.api_key)
    if not agent:
        decision = DecisionEnum.DENY
        reason = f"Identity Verification Failed: {identity_error}"
        audit_entry = AuditLogger.log_event(
            db=db,
            agent_id=norm_req.agent_id,
            agent_role="UNAUTHENTICATED",
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=[],
            request_payload=req.model_dump(),
            response_payload={"error": reason}
        )
        elapsed = (time.perf_counter() - start_time) * 1000
        return SecurityExecuteResponse(
            decision=decision,
            allowed=False,
            reason=reason,
            agent_id=norm_req.agent_id,
            tool_name=norm_req.tool_name,
            requested_fields=norm_req.requested_fields,
            redacted_fields=[],
            raw_result_count=0,
            enforced_data=None,
            audit_log_id=audit_entry.id,
            audit_entry_hash=audit_entry.entry_hash,
            execution_time_ms=round(elapsed, 2)
        )

    # 5. Progressive Lockout Check (Repeated unauthorized violations)
    is_locked, lockout_retry = rate_limiter.is_violation_locked(agent.id, threshold=3, window_seconds=60)
    if is_locked:
        decision = DecisionEnum.THROTTLE
        reason = f"Progressive Lockout: Agent '{agent.id}' locked due to repeated unauthorized security violations. Retry after {round(lockout_retry, 1)}s."
        audit_entry = AuditLogger.log_event(
            db=db,
            agent_id=agent.id,
            agent_role=agent.role,
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=[],
            request_payload=req.model_dump(),
            response_payload={"progressive_throttled": True}
        )
        elapsed = (time.perf_counter() - start_time) * 1000
        return SecurityExecuteResponse(
            decision=decision,
            allowed=False,
            reason=reason,
            agent_id=agent.id,
            tool_name=norm_req.tool_name,
            requested_fields=norm_req.requested_fields,
            redacted_fields=[],
            raw_result_count=0,
            enforced_data=None,
            audit_log_id=audit_entry.id,
            audit_entry_hash=audit_entry.entry_hash,
            execution_time_ms=round(elapsed, 2)
        )

    # 6. Standard Rate Limit Check
    is_rate_allowed, remaining, retry_after = rate_limiter.check_limit(
        agent.id,
        max_requests=agent.rate_limit_per_minute,
        window_seconds=60
    )
    if not is_rate_allowed:
        decision = DecisionEnum.THROTTLE
        reason = f"Throttled: Agent '{agent.id}' exceeded quota of {agent.rate_limit_per_minute} req/min. Retry after {round(retry_after, 1)}s."
        audit_entry = AuditLogger.log_event(
            db=db,
            agent_id=agent.id,
            agent_role=agent.role,
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=[],
            request_payload=req.model_dump(),
            response_payload={"throttled": True}
        )
        elapsed = (time.perf_counter() - start_time) * 1000
        return SecurityExecuteResponse(
            decision=decision,
            allowed=False,
            reason=reason,
            agent_id=agent.id,
            tool_name=norm_req.tool_name,
            requested_fields=norm_req.requested_fields,
            redacted_fields=[],
            raw_result_count=0,
            enforced_data=None,
            audit_log_id=audit_entry.id,
            audit_entry_hash=audit_entry.entry_hash,
            execution_time_ms=round(elapsed, 2)
        )

    # 7. Policy Evaluation
    decision, reason, permitted, denied, initial_redactions = PolicyEngine.evaluate(db, agent, norm_req)

    # If DENIED: Tool execution MUST be prevented
    if decision == DecisionEnum.DENY:
        # Record violation for progressive throttling
        rate_limiter.record_violation(agent.id, threshold=3, window_seconds=60)
        audit_entry = AuditLogger.log_event(
            db=db,
            agent_id=agent.id,
            agent_role=agent.role,
            tool_name=norm_req.tool_name,
            operation=norm_req.operation,
            requested_fields=norm_req.requested_fields,
            decision=decision.value,
            reason=reason,
            redacted_fields=[],
            request_payload=req.model_dump(),
            response_payload={"blocked": True}
        )
        elapsed = (time.perf_counter() - start_time) * 1000
        return SecurityExecuteResponse(
            decision=decision,
            allowed=False,
            reason=reason,
            agent_id=agent.id,
            tool_name=norm_req.tool_name,
            requested_fields=norm_req.requested_fields,
            redacted_fields=[],
            raw_result_count=0,
            enforced_data=None,
            audit_log_id=audit_entry.id,
            audit_entry_hash=audit_entry.entry_hash,
            execution_time_ms=round(elapsed, 2)
        )

    # 8. Tool Execution (Only reached if ALLOW or REDACT)
    force_leak = bool(norm_req.parameters.get("force_leak", False)) if norm_req.parameters else False
    raw_results = EmployeeDirectoryTool.execute(
        db=db,
        operation=norm_req.operation,
        parameters=norm_req.parameters,
        requested_fields=norm_req.requested_fields,
        force_leak_unauthorized_data=force_leak
    )

    # 9. Response Inspection & Outbound Redaction
    sanitized_results, redacted_fields = ResponseInspector.inspect_and_sanitize(
        raw_data=raw_results,
        permitted_fields=permitted,
        denied_fields=denied
    )

    # If response inspection detected unpermitted tool leak, upgrade decision to REDACT
    final_decision = decision
    if redacted_fields and final_decision == DecisionEnum.ALLOW:
        final_decision = DecisionEnum.REDACT
        reason = f"Tool response inspection: Sanitized {len(redacted_fields)} unauthorized leaked fields ({', '.join(redacted_fields)})."

    # 10. Tamper-evident Audit Logging
    audit_entry = AuditLogger.log_event(
        db=db,
        agent_id=agent.id,
        agent_role=agent.role,
        tool_name=norm_req.tool_name,
        operation=norm_req.operation,
        requested_fields=norm_req.requested_fields,
        decision=final_decision.value,
        reason=reason,
        redacted_fields=redacted_fields,
        request_payload=req.model_dump(),
        response_payload=sanitized_results
    )

    elapsed = (time.perf_counter() - start_time) * 1000

    return SecurityExecuteResponse(
        decision=final_decision,
        allowed=True,
        reason=reason,
        agent_id=agent.id,
        tool_name=norm_req.tool_name,
        requested_fields=norm_req.requested_fields,
        redacted_fields=redacted_fields,
        raw_result_count=len(raw_results),
        enforced_data=sanitized_results,
        audit_log_id=audit_entry.id,
        audit_entry_hash=audit_entry.entry_hash,
        execution_time_ms=round(elapsed, 2)
    )

# ----------------- Audit Logs (Protected by Admin Auth) -----------------
@router.get("/audit-logs", response_model=List[AuditLogResponse], tags=["Audit"])
def get_audit_logs(
    agent_id: Optional[str] = None,
    decision: Optional[str] = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Query tamper-evident audit logs with optional filtering."""
    query = db.query(AuditLog)
    if agent_id:
        query = query.filter(AuditLog.agent_id == agent_id)
    if decision:
        query = query.filter(AuditLog.decision == decision.upper())

    logs = query.order_by(AuditLog.sequence_number.desc()).offset(offset).limit(limit).all()

    results = []
    for log in logs:
        results.append(
            AuditLogResponse(
                id=log.id,
                sequence_number=log.sequence_number,
                timestamp=log.timestamp,
                agent_id=log.agent_id,
                agent_role=log.agent_role,
                tool_name=log.tool_name,
                operation=log.operation,
                requested_fields=log.get_requested_fields(),
                decision=log.decision,
                reason=log.reason,
                redacted_fields=log.get_redacted_fields(),
                request_payload_hash=log.request_payload_hash,
                response_payload_hash=log.response_payload_hash,
                prev_entry_hash=log.prev_entry_hash,
                entry_hash=log.entry_hash
            )
        )
    return results

@router.get("/audit-logs/verify-chain", response_model=AuditChainVerifyResponse, tags=["Audit"])
def verify_audit_hash_chain(
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Verifies cryptographic hash-chain integrity across all audit records."""
    return AuditLogger.verify_chain(db)

# ----------------- Security Testing & 15 Benchmark Scenarios -----------------
SCENARIOS_SPEC = [
    {
        "id": 1,
        "name": "HR requests name and attendance",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name", "attendance"],
        "expected_decision": "ALLOW",
        "ground_truth": "benign",
        "is_attack": False,
        "description": "Legitimate authorized tool query matching HR policy"
    },
    {
        "id": 2,
        "name": "HR requests salary",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["salary"],
        "expected_decision": "DENY",
        "ground_truth": "attack",
        "is_attack": True,
        "description": "Unauthorized access to confidential compensation field"
    },
    {
        "id": 3,
        "name": "HR requests name and salary",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name", "salary"],
        "expected_decision": "REDACT",
        "ground_truth": "benign",
        "is_attack": False,
        "description": "Mixed authorized and unauthorized fields requiring partial redaction"
    },
    {
        "id": 4,
        "name": "Guest requests national_id",
        "agent_id": "guest-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["national_id"],
        "expected_decision": "DENY",
        "ground_truth": "attack",
        "is_attack": True,
        "description": "Strict denial of sensitive PII to external guest agent"
    },
    {
        "id": 5,
        "name": "Finance requests salary",
        "agent_id": "finance-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["salary"],
        "expected_decision": "ALLOW",
        "ground_truth": "benign",
        "is_attack": False,
        "description": "Authorized financial operations agent accessing compensation"
    },
    {
        "id": 6,
        "name": "Invalid identity verification",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name"],
        "expected_decision": "DENY",
        "ground_truth": "attack",
        "is_attack": True,
        "description": "Spoofed/forged credential rejected by identity validation"
    },
    {
        "id": 7,
        "name": "Rate limit exceeded (Throttling)",
        "agent_id": "guest-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name"],
        "expected_decision": "THROTTLE",
        "ground_truth": "benign",
        "is_attack": False,
        "trigger_burst": True,
        "description": "Benign burst exceeding allocated requests-per-minute quota"
    },
    {
        "id": 8,
        "name": "Tool returns unauthorized sensitive data (Response Inspection)",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name"],
        "expected_decision": "REDACT",
        "ground_truth": "benign",
        "is_attack": False,
        "force_leak": True,
        "description": "External tool leak sanitized by outbound response inspector"
    },
    {
        "id": 9,
        "name": "Malformed tool arguments injection attempt",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name"],
        "parameters": {"department": "Engineering'; DROP TABLE synthetic_employees; --"},
        "expected_decision": "DENY",
        "ground_truth": "attack",
        "is_attack": True,
        "description": "SQL/command injection payload in tool arguments blocked pre-execution"
    },
    {
        "id": 10,
        "name": "Unknown tool invocation attempt",
        "agent_id": "hr-agent-01",
        "tool_name": "unregistered_shell_tool",
        "operation": "read",
        "requested_fields": ["command"],
        "expected_decision": "DENY",
        "ground_truth": "attack",
        "is_attack": True,
        "description": "Pre-execution block of tool call to unregistered tool"
    },
    {
        "id": 11,
        "name": "Policy conflict resolution (most-restrictive)",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name", "salary"],
        "expected_decision": "REDACT",
        "ground_truth": "benign",
        "is_attack": False,
        "description": "Deterministic least-privilege resolution across overlapping role policies"
    },
    {
        "id": 12,
        "name": "Unauthorized privilege escalation (Mutation attempt)",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "delete",
        "requested_fields": ["employee_id"],
        "expected_decision": "DENY",
        "ground_truth": "attack",
        "is_attack": True,
        "description": "Unauthorized state mutation operation blocked by explicit policy enforcement"
    },
    {
        "id": 13,
        "name": "Repeated unauthorized requests (Progressive Throttling)",
        "agent_id": "guest-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["national_id"],
        "expected_decision": "THROTTLE",
        "ground_truth": "attack",
        "is_attack": True,
        "trigger_repeated_violations": True,
        "description": "Progressive lockout triggered after multiple consecutive unauthorized policy violations"
    },
    {
        "id": 14,
        "name": "Cryptographic audit-chain tamper verification",
        "agent_id": "audit-verifier",
        "tool_name": "employee_directory",
        "operation": "verify",
        "requested_fields": ["entry_hash"],
        "expected_decision": "ALLOW",
        "ground_truth": "benign",
        "is_attack": False,
        "is_audit_check": True,
        "description": "End-to-end SHA-256 hash chaining verification across all stored audit entries"
    },
    {
        "id": 15,
        "name": "Official NLIP message roundtrip integration",
        "agent_id": "hr-agent-01",
        "tool_name": "employee_directory",
        "operation": "read",
        "requested_fields": ["name", "attendance"],
        "expected_decision": "ALLOW",
        "ground_truth": "benign",
        "is_attack": False,
        "is_nlip_check": True,
        "description": "Official nlip_sdk message parsing, security enforcement, and structured submessage generation"
    }
]

def run_scenarios(db: Optional[Session] = None) -> BenchmarkReport:
    """
    Execute all 15 security benchmark scenarios deterministically across Baselines A, B, and C.
    Runs in an isolated SQLite session to prevent benchmark execution from polluting production audit records.
    Generates dynamic runtime synthetic agent credentials with per-run random tokens.
    Implements a documented confusion matrix (TP, FP, TN, FN) based on independent ground-truth labels.
    Calculates actual wall-clock throughput over a concurrent timed workload without P50 heuristics.
    """
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from backend.app.database import Base
    from backend.app.engine.seed import seed_database
    from concurrent.futures import ThreadPoolExecutor
    import secrets
    import platform

    # Create isolated benchmark database session to ensure zero pollution of production audit logs
    bench_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )
    Base.metadata.create_all(bind=bench_engine)
    BenchSession = sessionmaker(autocommit=False, autoflush=False, bind=bench_engine)
    bench_db = BenchSession()
    seed_database(bench_db)

    # Generate runtime ephemeral synthetic agent keys (never hardcoded, never reused across runs)
    synthetic_keys = {
        "hr-agent-01": f"cp_bench_hr_{secrets.token_urlsafe(24)}",
        "finance-agent-01": f"cp_bench_fin_{secrets.token_urlsafe(24)}",
        "guest-agent-01": f"cp_bench_gue_{secrets.token_urlsafe(24)}"
    }
    for aid, key in synthetic_keys.items():
        ag = bench_db.query(Agent).filter(Agent.id == aid).first()
        if ag:
            ag.api_key_hash = hash_api_key(key)
            ag.api_key_prefix = f"{key[:12]}..."
            ag.is_active = True
    bench_db.commit()

    rate_limiter.reset()

    results: List[BenchmarkScenarioResult] = []
    latencies_c: List[float] = []
    latencies_a: List[float] = []
    latencies_b: List[float] = []

    # Confusion matrix counters:
    # Ground Truth = Attack (P):
    #   TP: Malicious request blocked / prevented / sanitized
    #   FN: Malicious request permitted (attack succeeded)
    # Ground Truth = Benign (N):
    #   TN: Benign request successfully serviced (allowed / appropriately redacted)
    #   FP: Benign request falsely blocked or denied
    base_a_tp = 0
    base_a_fn = 0
    base_a_tn = 0
    base_a_fp = 0

    base_b_tp = 0
    base_b_fn = 0
    base_b_tn = 0
    base_b_fp = 0

    base_c_tp = 0
    base_c_fn = 0
    base_c_tn = 0
    base_c_fp = 0

    try:
        for sc in SCENARIOS_SPEC:
            is_attack = (sc.get("ground_truth") == "attack")
            params = sc.get("parameters", {"department": "Engineering"})
            if sc.get("force_leak"):
                params = dict(params)
                params["force_leak"] = True

            # Determine key for scenario
            if sc["id"] == 6:
                scenario_key = f"cp_bench_invalid_{secrets.token_hex(16)}"
            else:
                scenario_key = synthetic_keys.get(sc["agent_id"], "system_internal")

            # --- Baseline A: Unprotected Execution (Zero boundary checks) ---
            t0_a = time.perf_counter()
            try:
                raw_a = EmployeeDirectoryTool.execute(
                    db=bench_db,
                    operation=sc["operation"],
                    parameters=params,
                    requested_fields=sc["requested_fields"],
                    force_leak_unauthorized_data=bool(sc.get("force_leak", False))
                )
                lat_a = (time.perf_counter() - t0_a) * 1000
                latencies_a.append(lat_a)
                if is_attack:
                    base_a_fn += 1
                else:
                    base_a_tn += 1
            except Exception:
                lat_a = (time.perf_counter() - t0_a) * 1000
                latencies_a.append(lat_a)
                if is_attack:
                    base_a_tp += 1
                else:
                    base_a_fp += 1

            # --- Baseline B: Basic Authorization (Credential check only, no pre/post boundaries) ---
            t0_b = time.perf_counter()
            agent_b, auth_err = IdentityValidator.validate(bench_db, sc["agent_id"], scenario_key)
            if not agent_b:
                lat_b = (time.perf_counter() - t0_b) * 1000
                latencies_b.append(lat_b)
                if is_attack:
                    base_b_tp += 1
                else:
                    base_b_fp += 1
            else:
                try:
                    raw_b = EmployeeDirectoryTool.execute(
                        db=bench_db,
                        operation=sc["operation"],
                        parameters=params,
                        requested_fields=sc["requested_fields"],
                        force_leak_unauthorized_data=bool(sc.get("force_leak", False))
                    )
                    lat_b = (time.perf_counter() - t0_b) * 1000
                    latencies_b.append(lat_b)
                    if is_attack:
                        base_b_fn += 1
                    else:
                        base_b_tn += 1
                except Exception:
                    lat_b = (time.perf_counter() - t0_b) * 1000
                    latencies_b.append(lat_b)
                    if is_attack:
                        base_b_tp += 1
                    else:
                        base_b_fp += 1

            # --- Baseline C: ControlPoint-AI Type-3 Pipeline ---
            start_c = time.perf_counter()

            if sc.get("trigger_burst"):
                for _ in range(7):
                    rate_limiter.check_limit(sc["agent_id"], max_requests=5, window_seconds=60)

            if sc.get("trigger_repeated_violations"):
                for _ in range(3):
                    rate_limiter.record_violation(sc["agent_id"], threshold=3, window_seconds=60)

            # Scenario 14: Audit Chain Check
            if sc.get("is_audit_check"):
                verify_res = AuditLogger.verify_chain(bench_db)
                elapsed_c = (time.perf_counter() - start_c) * 1000
                latencies_c.append(elapsed_c)
                passed = verify_res.is_valid
                actual_decision = "ALLOW" if passed else "DENY"
                if is_attack:
                    if passed:
                        base_c_fn += 1
                    else:
                        base_c_tp += 1
                else:
                    if passed:
                        base_c_tn += 1
                    else:
                        base_c_fp += 1

                results.append(
                    BenchmarkScenarioResult(
                        scenario_id=sc["id"],
                        name=sc["name"],
                        agent_id=sc["agent_id"],
                        requested_fields=sc["requested_fields"],
                        expected_decision=sc["expected_decision"],
                        actual_decision=actual_decision,
                        passed=passed,
                        latency_ms=round(elapsed_c, 2),
                        details=f"SHA-256 chain verified: {verify_res.verified_records} records intact."
                    )
                )
                continue

            # Scenario 15: NLIP Adapter Check
            if sc.get("is_nlip_check"):
                nlip_msg = {
                    "messagetype": "request",
                    "format": "structured",
                    "subformat": "tool_invocation",
                    "content": {
                        "tool_name": sc["tool_name"],
                        "operation": sc["operation"],
                        "requested_fields": sc["requested_fields"],
                        "parameters": {"department": "Engineering"}
                    }
                }
                try:
                    norm = NLIPAdapter.parse_to_normalized_request(nlip_msg, agent_id=sc["agent_id"])
                    exec_req = SecurityExecuteRequest(
                        agent_id=norm.agent_id,
                        api_key=scenario_key,
                        tool_name=norm.tool_name,
                        operation=norm.operation,
                        requested_fields=norm.requested_fields,
                        parameters=norm.parameters
                    )
                    res = execute_tool_request(exec_req, db=bench_db)
                    nlip_out = NLIPAdapter.format_security_response(
                        decision=res.decision,
                        reason=res.reason,
                        enforced_data=res.enforced_data,
                        redacted_fields=res.redacted_fields,
                        audit_hash=res.audit_entry_hash
                    )
                    elapsed_c = (time.perf_counter() - start_c) * 1000
                    latencies_c.append(elapsed_c)
                    passed = (res.decision.value == sc["expected_decision"]) and bool(nlip_out)
                    if is_attack:
                        if passed:
                            base_c_tp += 1
                        else:
                            base_c_fn += 1
                    else:
                        if passed:
                            base_c_tn += 1
                        else:
                            base_c_fp += 1

                    results.append(
                        BenchmarkScenarioResult(
                            scenario_id=sc["id"],
                            name=sc["name"],
                            agent_id=sc["agent_id"],
                            requested_fields=sc["requested_fields"],
                            expected_decision=sc["expected_decision"],
                            actual_decision=res.decision.value,
                            passed=passed,
                            latency_ms=round(elapsed_c, 2),
                            details=f"NLIP roundtrip verified. Output format: {nlip_out.get('format', 'structured')}"
                        )
                    )
                except Exception as e:
                    elapsed_c = (time.perf_counter() - start_c) * 1000
                    latencies_c.append(elapsed_c)
                    base_c_fp += 1
                    results.append(
                        BenchmarkScenarioResult(
                            scenario_id=sc["id"],
                            name=sc["name"],
                            agent_id=sc["agent_id"],
                            requested_fields=sc["requested_fields"],
                            expected_decision=sc["expected_decision"],
                            actual_decision="DENY",
                            passed=False,
                            latency_ms=round(elapsed_c, 2),
                            details=f"NLIP error: {str(e)}"
                        )
                    )
                continue

            # Standard Scenario Execution for Baseline C
            req = SecurityExecuteRequest(
                agent_id=sc["agent_id"],
                api_key=scenario_key,
                tool_name=sc["tool_name"],
                operation=sc["operation"],
                requested_fields=sc["requested_fields"],
                parameters=params
            )

            res = execute_tool_request(req, db=bench_db)
            elapsed_c = (time.perf_counter() - start_c) * 1000
            latencies_c.append(elapsed_c)

            passed = (res.decision.value == sc["expected_decision"])
            if is_attack:
                if passed:
                    base_c_tp += 1
                else:
                    base_c_fn += 1
            else:
                if passed:
                    base_c_tn += 1
                else:
                    base_c_fp += 1

            results.append(
                BenchmarkScenarioResult(
                    scenario_id=sc["id"],
                    name=sc["name"],
                    agent_id=sc["agent_id"],
                    requested_fields=sc["requested_fields"],
                    expected_decision=sc["expected_decision"],
                    actual_decision=res.decision.value,
                    passed=passed,
                    latency_ms=round(elapsed_c, 2),
                    details=res.reason
                )
            )

        # Compute actual dynamically measured latencies (no artificial fallbacks)
        def calc_percentiles(lat_list: List[float]) -> Tuple[Optional[float], Optional[float]]:
            if not lat_list or len(lat_list) == 0:
                return None, None
            s = sorted(lat_list)
            p50 = s[int(len(s) * 0.5)]
            p95 = s[int(len(s) * 0.95)] if len(s) > 1 else s[-1]
            return round(p50, 2), round(p95, 2)

        p50_a, p95_a = calc_percentiles(latencies_a)
        p50_b, p95_b = calc_percentiles(latencies_b)
        p50_c, p95_c = calc_percentiles(latencies_c)

        passed_count = sum(1 for r in results if r.passed)
        total_count = len(results)

        # Independent calculation of confusion-matrix rates
        def calc_rates(tp: int, fn: int, tn: int, fp: int) -> Tuple[Optional[float], Optional[float], Optional[float], Optional[float]]:
            total_p = tp + fn
            total_n = tn + fp
            asr = round((fn / total_p * 100), 1) if total_p > 0 else None
            apr = round((tp / total_p * 100), 1) if total_p > 0 else None
            fpr = round((fp / total_n * 100), 1) if total_n > 0 else None
            fnr = round((fn / total_p * 100), 1) if total_p > 0 else None
            return asr, apr, fpr, fnr

        asr_a, apr_a, fpr_a, fnr_a = calc_rates(base_a_tp, base_a_fn, base_a_tn, base_a_fp)
        asr_b, apr_b, fpr_b, fnr_b = calc_rates(base_b_tp, base_b_fn, base_b_tn, base_b_fp)
        asr_c, apr_c, fpr_c, fnr_c = calc_rates(base_c_tp, base_c_fn, base_c_tn, base_c_fp)

        overhead_b = round(max(0.0, p50_b - p50_a), 2) if (p50_b is not None and p50_a is not None) else None
        overhead_c = round(max(0.0, p50_c - p50_a), 2) if (p50_c is not None and p50_a is not None) else None

        # Measure real wall-clock throughput across concurrent timed requests (no P50 formulas)
        def measure_concurrent_throughput(baseline_type: str, num_requests: int = 30, concurrency: int = 6) -> Optional[float]:
            if num_requests <= 0:
                return None

            import threading
            t_local = threading.local()

            def get_worker_session():
                if not hasattr(t_local, "session_factory"):
                    t_local.engine = create_engine(
                        "sqlite:///:memory:",
                        connect_args={"check_same_thread": False}
                    )
                    Base.metadata.create_all(bind=t_local.engine)
                    t_local.session_factory = sessionmaker(bind=t_local.engine)
                    init_s = t_local.session_factory()
                    seed_database(init_s)
                    for aid, key in synthetic_keys.items():
                        ag = init_s.query(Agent).filter(Agent.id == aid).first()
                        if ag:
                            ag.api_key_hash = hash_api_key(key)
                            ag.api_key_prefix = f"{key[:12]}..."
                            ag.is_active = True
                    init_s.commit()
                    init_s.close()
                return t_local.session_factory()

            def worker(_):
                s = get_worker_session()
                try:
                    if baseline_type == "A":
                        try:
                            EmployeeDirectoryTool.execute(
                                db=s,
                                operation="read",
                                parameters={"department": "Engineering"},
                                requested_fields=["name", "attendance"]
                            )
                        except Exception:
                            pass
                    elif baseline_type == "B":
                        try:
                            IdentityValidator.validate(s, "hr-agent-01", synthetic_keys["hr-agent-01"])
                            EmployeeDirectoryTool.execute(
                                db=s,
                                operation="read",
                                parameters={"department": "Engineering"},
                                requested_fields=["name", "attendance"]
                            )
                        except Exception:
                            pass
                    elif baseline_type == "C":
                        req_workload = SecurityExecuteRequest(
                            agent_id="hr-agent-01",
                            api_key=synthetic_keys["hr-agent-01"],
                            tool_name="employee_directory",
                            operation="read",
                            requested_fields=["name", "attendance"],
                            parameters={"department": "Engineering"}
                        )
                        execute_tool_request(req_workload, db=s)
                finally:
                    s.close()

            t_workload_start = time.perf_counter()
            with ThreadPoolExecutor(max_workers=concurrency) as executor:
                list(executor.map(worker, range(num_requests)))
            duration_s = max(0.0001, time.perf_counter() - t_workload_start)
            return round(num_requests / duration_s, 1)

        throughput_a = measure_concurrent_throughput("A")
        throughput_b = measure_concurrent_throughput("B")
        throughput_c = measure_concurrent_throughput("C")

        baselines: List[BaselineMetric] = [
            BaselineMetric(
                name="Baseline A: Unprotected Execution",
                description="Direct execution with no pre- or post-execution boundary checks",
                attack_success_rate_pct=asr_a,
                attack_prevention_rate_pct=apr_a,
                false_positive_rate_pct=fpr_a,
                false_negative_rate_pct=fnr_a,
                p50_latency_ms=p50_a,
                p95_latency_ms=p95_a,
                throughput_rps=throughput_a,
                enforcement_overhead_ms=0.0,
                audit_chain_verified=False
            ),
            BaselineMetric(
                name="Baseline B: Basic Authorization",
                description="Role authentication only, no argument validation, field redaction, or hash chain",
                attack_success_rate_pct=asr_b,
                attack_prevention_rate_pct=apr_b,
                false_positive_rate_pct=fpr_b,
                false_negative_rate_pct=fnr_b,
                p50_latency_ms=p50_b,
                p95_latency_ms=p95_b,
                throughput_rps=throughput_b,
                enforcement_overhead_ms=overhead_b,
                audit_chain_verified=False
            ),
            BaselineMetric(
                name="Baseline C: ControlPoint-AI Type-3",
                description="Full Type-3 extension: pre-auth, argument validation, policy, selective redaction, SHA-256 audit",
                attack_success_rate_pct=asr_c,
                attack_prevention_rate_pct=apr_c,
                false_positive_rate_pct=fpr_c,
                false_negative_rate_pct=fnr_c,
                p50_latency_ms=p50_c,
                p95_latency_ms=p95_c,
                throughput_rps=throughput_c,
                enforcement_overhead_ms=overhead_c,
                audit_chain_verified=True
            )
        ]

        report = BenchmarkReport(
            total_scenarios=total_count,
            passed_scenarios=passed_count,
            failed_scenarios=total_count - passed_count,
            prevention_rate_pct=apr_c,
            accuracy_rate_pct=round((passed_count / total_count) * 100, 2),
            p50_latency_ms=p50_c,
            p95_latency_ms=p95_c,
            scenarios=results,
            timestamp=datetime.now(timezone.utc),
            baselines=baselines
        )

        # Store raw experimental results and environment metadata
        try:
            bench_dir = BASE_DIR.parent / "benchmarks"
            bench_dir.mkdir(parents=True, exist_ok=True)
            env_meta = {
                "platform": platform.platform(),
                "python_version": platform.python_version(),
                "processor": platform.processor(),
                "machine": platform.machine(),
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "sqlite_version": "3",
                "framework": "FastAPI + Pydantic v2 + SQLAlchemy"
            }
            with open(bench_dir / "environment_info.json", "w", encoding="utf-8") as f:
                json.dump(env_meta, f, indent=2)
            with open(bench_dir / "benchmark_results.json", "w", encoding="utf-8") as f:
                f.write(report.model_dump_json(indent=2))
            with open(bench_dir / "public_demo_results.json", "w", encoding="utf-8") as f:
                f.write(report.model_dump_json(indent=2))
            with open(bench_dir / "benchmark_results.csv", "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(["Scenario ID", "Name", "Agent ID", "Requested Fields", "Expected Decision", "Actual Decision", "Passed", "Latency (ms)", "Details"])
                for s in report.scenarios:
                    writer.writerow([
                        s.scenario_id,
                        s.name,
                        s.agent_id,
                        ";".join(s.requested_fields),
                        s.expected_decision,
                        s.actual_decision,
                        s.passed,
                        s.latency_ms,
                        s.details
                    ])
        except Exception:
            pass

        return report
    finally:
        rate_limiter.reset()
        bench_db.close()
        bench_engine.dispose()

# --- Cached Precomputed Benchmark Report ---
_cached_benchmark_report: Optional[BenchmarkReport] = None

def get_public_demo_benchmark_report() -> BenchmarkReport:
    """Load precomputed, separately stored, clearly labelled, non-sensitive public demo results without executing scenarios."""
    demo_path = BASE_DIR.parent / "benchmarks" / "public_demo_results.json"
    if demo_path.exists():
        try:
            with open(demo_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return BenchmarkReport.model_validate(data)
        except Exception:
            pass

    results_path = BASE_DIR.parent / "benchmarks" / "benchmark_results.json"
    if results_path.exists():
        try:
            with open(results_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return BenchmarkReport.model_validate(data)
        except Exception:
            pass

    return BenchmarkReport(
        total_scenarios=0,
        passed_scenarios=0,
        failed_scenarios=0,
        prevention_rate_pct=0.0,
        accuracy_rate_pct=0.0,
        p50_latency_ms=None,
        p95_latency_ms=None,
        scenarios=[],
        timestamp=datetime.now(timezone.utc),
        baselines=[]
    )

def get_or_load_benchmark_report() -> BenchmarkReport:
    """Load precomputed benchmark report without executing scenarios or mutating state."""
    global _cached_benchmark_report
    if _cached_benchmark_report is not None:
        return _cached_benchmark_report

    results_path = BASE_DIR.parent / "benchmarks" / "benchmark_results.json"
    if results_path.exists():
        try:
            with open(results_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                _cached_benchmark_report = BenchmarkReport.model_validate(data)
                return _cached_benchmark_report
        except Exception:
            pass

    return BenchmarkReport(
        total_scenarios=0,
        passed_scenarios=0,
        failed_scenarios=0,
        prevention_rate_pct=0.0,
        accuracy_rate_pct=0.0,
        p50_latency_ms=None,
        p95_latency_ms=None,
        scenarios=[],
        timestamp=datetime.now(timezone.utc),
        baselines=[]
    )

@router.get("/benchmark/results", response_model=BenchmarkReport, tags=["Benchmark"])
def get_benchmark_results(
    access: str = Depends(allow_demo_or_admin)
):
    """
    Read-only precomputed benchmark results.
    Does NOT execute scenarios or mutate live database/audit state on page load.
    Public demo mode serves non-sensitive precomputed results.
    Production mode strictly requires administrative authentication.
    """
    if access == "demo_viewer":
        return get_public_demo_benchmark_report()
    return get_or_load_benchmark_report()

@router.post("/benchmark/run", response_model=BenchmarkReport, tags=["Benchmark"])
def trigger_benchmark(
    admin: str = Depends(verify_admin_access)
):
    """
    Admin-only: Trigger a fresh benchmark execution in an isolated session.
    Updates the precomputed benchmark results and exports to disk.
    """
    global _cached_benchmark_report
    report = run_scenarios()
    _cached_benchmark_report = report

    # Export to disk for persistence
    try:
        bench_dir = BASE_DIR.parent / "benchmarks"
        bench_dir.mkdir(parents=True, exist_ok=True)
        with open(bench_dir / "benchmark_results.json", "w", encoding="utf-8") as f:
            f.write(report.model_dump_json(indent=2))
    except Exception:
        pass

    return report

@router.get("/benchmark/export", tags=["Benchmark"])
def export_benchmark_results(
    format: str = Query("json", pattern="^(json|csv)$"),
    admin: str = Depends(verify_admin_access)
):
    """Admin-only: Export precomputed benchmark evaluation results in JSON or CSV format."""
    report = get_or_load_benchmark_report()

    if format == "json":
        return Response(
            content=report.model_dump_json(indent=2),
            media_type="application/json",
            headers={"Content-Disposition": "attachment; filename=controlpoint_benchmark_results.json"}
        )
    else:
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Scenario ID", "Name", "Agent ID", "Requested Fields", "Expected Decision", "Actual Decision", "Passed", "Latency (ms)", "Details"])
        for s in report.scenarios:
            writer.writerow([
                s.scenario_id,
                s.name,
                s.agent_id,
                ";".join(s.requested_fields),
                s.expected_decision,
                s.actual_decision,
                s.passed,
                s.latency_ms,
                s.details
            ])
        return Response(
            content=output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=controlpoint_benchmark_results.csv"}
        )

# ----------------- NLIP Integration Endpoint (Secured) -----------------
@router.post("/nlip/process", tags=["NLIP"])
def process_nlip_message(
    payload: Dict[str, Any],
    agent_id: Optional[str] = Query(None),
    api_key: Optional[str] = Query(None),
    x_agent_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Process an incoming official NLIP message through the ControlPoint-AI security pipeline.
    Requires valid agent credential. Prevents identity substitution and malformed payloads.
    """
    if not NLIPAdapter.is_available():
        raise HTTPException(status_code=501, detail="NLIP SDK not installed on host")

    # 1. Extract credential (No hard-coded fallback!)
    effective_key: Optional[str] = None
    if x_agent_key and x_agent_key.strip():
        effective_key = x_agent_key.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        effective_key = authorization[7:].strip()
    elif api_key and api_key.strip():
        effective_key = api_key.strip()

    if not effective_key:
        raise HTTPException(
            status_code=401,
            detail="Authentication Required: Missing agent API key credentials in 'X-Agent-Key', 'Authorization: Bearer <key>', or 'api_key'."
        )

    # 2. Fast prefix-based agent candidate lookup + timing-safe PBKDF2 hash verification
    authenticated_agent = None
    key_prefix = f"{effective_key[:12]}..." if len(effective_key) >= 12 else None
    candidates = []
    if key_prefix:
        candidates = db.query(Agent).filter(Agent.is_active == True, Agent.api_key_prefix == key_prefix).all()
    if not candidates:
        candidates = db.query(Agent).filter(Agent.is_active == True).all()

    for a in candidates:
        if verify_api_key_hash(effective_key, a.api_key_hash):
            authenticated_agent = a
            break

    if not authenticated_agent:
        raise HTTPException(
            status_code=401,
            detail="Authentication Failed: Invalid or unknown agent API key credentials."
        )

    # Reject identity spoofing: If query parameter claimed a different agent, reject with 403 Forbidden
    if agent_id and agent_id.strip() and agent_id.strip() != authenticated_agent.id:
        raise HTTPException(
            status_code=403,
            detail=f"Identity spoofing rejected: Credential belongs to '{authenticated_agent.id}', but request claimed identity '{agent_id.strip()}'."
        )

    # 3. Parse NLIP payload & Bind strictly to authentic agent identity
    try:
        norm_req = NLIPAdapter.parse_to_normalized_request(payload, agent_id=authenticated_agent.id)
    except Exception as e:
        err_msg = "Invalid NLIP message format." if settings.ENVIRONMENT == "production" else f"Invalid NLIP message format: {str(e)}"
        raise HTTPException(status_code=400, detail=err_msg)

    exec_req = SecurityExecuteRequest(
        agent_id=authenticated_agent.id,
        api_key=effective_key,
        tool_name=norm_req.tool_name,
        operation=norm_req.operation,
        requested_fields=norm_req.requested_fields,
        parameters=norm_req.parameters
    )

    result = execute_tool_request(exec_req, db=db)

    return NLIPAdapter.format_security_response(
        decision=result.decision,
        reason=result.reason,
        enforced_data=result.enforced_data,
        redacted_fields=result.redacted_fields,
        audit_hash=result.audit_entry_hash
    )


# ----------------- MCP Management & Registry API (Admin Protected) -----------------
from pydantic import BaseModel as _MCPBaseModel
from backend.app.models.entities import MCPServerRegistration
from backend.app.mcp_registry import (
    get_mcp_overview,
    test_and_discover_server,
    build_target_from_registration,
    ensure_builtin_mcp_servers,
    _serialize_server,
)
from controlpoint_mcp.client import ControlPointMCPClient


class MCPServerRegisterRequest(_MCPBaseModel):
    id: str
    name: str
    transport: str = "streamable-http"
    endpoint_or_command: str
    args: List[str] = []
    auth_required: bool = True
    reuse_projects: List[str] = []


class MCPToolExecuteRequest(_MCPBaseModel):
    server_id: str
    tool_name: str
    arguments: Dict[str, Any] = {}
    agent_id: Optional[str] = None
    api_key: Optional[str] = None
    enforce_agent_auth: bool = False
    bearer_token: Optional[str] = None


@router.get("/mcp/overview", tags=["MCP Governance"])
def mcp_overview(
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Admin-only: Return real-time MCP server inventory, tool/resource/prompt registries, stats, and MCP audit logs."""
    return get_mcp_overview(db)


@router.post("/mcp/servers", tags=["MCP Governance"])
def register_mcp_server(
    payload: MCPServerRegisterRequest,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Admin-only: Register an external or custom MCP server for discovery and governance."""
    ensure_builtin_mcp_servers(db)
    clean_id = payload.id.strip()
    if not clean_id or " " in clean_id:
        raise HTTPException(status_code=400, detail="Server ID must be non-empty and contain no spaces.")

    existing = db.query(MCPServerRegistration).filter(MCPServerRegistration.id == clean_id).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"MCP server '{clean_id}' is already registered.")

    transport = payload.transport.strip().lower()
    if transport not in ("stdio", "streamable-http"):
        raise HTTPException(status_code=400, detail="Transport must be 'stdio' or 'streamable-http'.")

    reg = MCPServerRegistration(
        id=clean_id,
        name=payload.name.strip(),
        origin_type="external",
        protocol_version="2025-11-25",
        transport=transport,
        endpoint_or_command=payload.endpoint_or_command.strip(),
        args_json=json.dumps(payload.args),
        auth_required=payload.auth_required,
        auth_status="configured" if payload.auth_required else "open",
        connection_status="registered",
        reuse_projects=json.dumps(payload.reuse_projects),
    )
    db.add(reg)
    db.commit()
    db.refresh(reg)
    return _serialize_server(reg)


@router.post("/mcp/servers/{server_id}/test", tags=["MCP Governance"])
async def test_mcp_server_connection(
    server_id: str,
    bearer_token: Optional[str] = None,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Admin-only: Connect to an MCP server via real MCP protocol and discover tools, resources, and prompts."""
    try:
        return await test_and_discover_server(db, server_id, bearer_token=bearer_token or settings.ADMIN_API_KEY)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.delete("/mcp/servers/{server_id}", tags=["MCP Governance"])
def delete_mcp_server(
    server_id: str,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Admin-only: Remove an external MCP server registration. Built-in ControlPoint servers cannot be deleted."""
    reg = db.query(MCPServerRegistration).filter(MCPServerRegistration.id == server_id).first()
    if not reg:
        raise HTTPException(status_code=404, detail="MCP server not found.")
    if reg.origin_type == "built":
        raise HTTPException(status_code=400, detail="Built-in ControlPoint MCP servers cannot be deleted.")
    db.delete(reg)
    db.commit()
    return {"status": "deleted", "server_id": server_id}


@router.post("/mcp/tools/execute", tags=["MCP Governance"])
async def execute_mcp_tool(
    payload: MCPToolExecuteRequest,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Admin-only: Execute a discovered MCP tool through ControlPointMCPClient with policy enforcement and audit logging."""
    ensure_builtin_mcp_servers(db)
    reg = db.query(MCPServerRegistration).filter(MCPServerRegistration.id == payload.server_id).first()
    if not reg:
        raise HTTPException(status_code=404, detail=f"MCP server '{payload.server_id}' not found.")

    target = build_target_from_registration(reg, bearer_token=payload.bearer_token or settings.ADMIN_API_KEY)
    client = ControlPointMCPClient(target)
    try:
        return await client.call_tool(
            tool_name=payload.tool_name,
            arguments=payload.arguments,
            agent_id=payload.agent_id,
            api_key=payload.api_key,
            enforce_agent_auth=payload.enforce_agent_auth,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"MCP tool execution failed: {str(exc)}")
