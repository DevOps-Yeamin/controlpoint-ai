"""
ControlPoint-AI Security Analytics Service.

Provides real database-backed aggregations, UTC-consistent time-series bucketing,
policy violation classification, live MCP health probing, and Pytest JUnit XML
test result parsing. Never fabricates metrics or exposes sensitive payloads.
"""
from __future__ import annotations

import datetime
import json
import os
import re
import time
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Literal, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.mcp_registry import BUILTIN_SERVERS, ensure_builtin_mcp_servers, test_and_discover_server
from backend.app.models.entities import AuditLog, MCPServerRegistration, SecurityTestRun
from backend.app.schemas.schemas import DecisionEnum

RangePreset = Literal["24h", "7d", "30d", "all"]
Granularity = Literal["hour", "day"]

TARGET_MCP_SERVER_IDS = [
    "controlpoint-security-mcp",
    "controlpoint-audit-mcp",
    "controlpoint-resource-mcp",
]

# In-process cache of last measured probe latency per server_id (None if never probed)
_LAST_MEASURED_LATENCY_MS: Dict[str, Optional[float]] = {}

DEFAULT_JUNIT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "benchmarks", "pytest_results.xml")
)


def _to_utc(dt: datetime.datetime) -> datetime.datetime:
    """Normalize a naive or timezone-aware datetime to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def resolve_time_window(
    range_preset: RangePreset = "7d",
    start_date: Optional[datetime.datetime] = None,
    end_date: Optional[datetime.datetime] = None,
    granularity: Optional[Granularity] = None,
) -> Tuple[Optional[datetime.datetime], datetime.datetime, Granularity]:
    """
    Resolve start/end UTC bounds and bucket granularity from query parameters.
    Raises ValueError if start_date > end_date.
    """
    now = datetime.datetime.now(datetime.timezone.utc)
    resolved_end = _to_utc(end_date) if end_date else now

    if start_date is not None:
        resolved_start: Optional[datetime.datetime] = _to_utc(start_date)
    elif range_preset == "24h":
        resolved_start = resolved_end - datetime.timedelta(hours=24)
    elif range_preset == "7d":
        resolved_start = resolved_end - datetime.timedelta(days=7)
    elif range_preset == "30d":
        resolved_start = resolved_end - datetime.timedelta(days=30)
    else:
        resolved_start = None

    if resolved_start is not None and resolved_start > resolved_end:
        raise ValueError("start_date must be earlier than or equal to end_date.")

    if granularity is not None:
        resolved_granularity: Granularity = granularity
    elif range_preset == "24h" or (
        resolved_start is not None and (resolved_end - resolved_start) <= datetime.timedelta(hours=48)
    ):
        resolved_granularity = "hour"
    else:
        resolved_granularity = "day"

    return resolved_start, resolved_end, resolved_granularity


def _apply_date_filter(query, start_dt: Optional[datetime.datetime], end_dt: datetime.datetime):
    """Apply UTC date bounds to an AuditLog SQLAlchemy query."""
    if start_dt is not None:
        query = query.filter(AuditLog.timestamp >= start_dt)
    query = query.filter(AuditLog.timestamp <= end_dt)
    return query


def _bucket_key(dt: datetime.datetime, granularity: Granularity) -> str:
    utc_dt = _to_utc(dt)
    if granularity == "hour":
        return utc_dt.strftime("%Y-%m-%dT%H:00:00Z")
    return utc_dt.strftime("%Y-%m-%d")


def _bucket_label(key: str, granularity: Granularity) -> str:
    if granularity == "hour":
        # Format YYYY-MM-DDTHH:00:00Z -> MM-DD HH:00
        return f"{key[5:10]} {key[11:16]}"
    return key[5:10]  # MM-DD


def _generate_bucket_keys(
    start_dt: Optional[datetime.datetime],
    end_dt: datetime.datetime,
    granularity: Granularity,
    observed_dts: List[datetime.datetime],
) -> List[str]:
    """Generate continuous sorted bucket keys so missing hours/days render as zero."""
    if start_dt is None:
        if not observed_dts:
            return []
        effective_start = min(_to_utc(d) for d in observed_dts)
    else:
        effective_start = start_dt

    effective_end = end_dt
    if effective_start > effective_end:
        return []

    keys: List[str] = []
    if granularity == "hour":
        cursor = effective_start.replace(minute=0, second=0, microsecond=0)
        end_floor = effective_end.replace(minute=0, second=0, microsecond=0)
        step = datetime.timedelta(hours=1)
        # Safety cap: max 720 hourly buckets (30 days)
        count = 0
        while cursor <= end_floor and count < 720:
            keys.append(cursor.strftime("%Y-%m-%dT%H:00:00Z"))
            cursor += step
            count += 1
    else:
        cursor = effective_start.replace(hour=0, minute=0, second=0, microsecond=0)
        end_floor = effective_end.replace(hour=0, minute=0, second=0, microsecond=0)
        step = datetime.timedelta(days=1)
        count = 0
        while cursor <= end_floor and count < 366:
            keys.append(cursor.strftime("%Y-%m-%d"))
            cursor += step
            count += 1
    return keys


def get_security_decisions_analytics(
    db: Session,
    range_preset: RangePreset = "7d",
    start_date: Optional[datetime.datetime] = None,
    end_date: Optional[datetime.datetime] = None,
) -> Dict[str, Any]:
    """Aggregate ALLOW, DENY, REDACT, and THROTTLE counts and percentages from AuditLog."""
    start_dt, end_dt, _ = resolve_time_window(range_preset, start_date, end_date)
    q = db.query(AuditLog.decision, func.count(AuditLog.id))
    q = _apply_date_filter(q, start_dt, end_dt)
    rows = q.group_by(AuditLog.decision).all()

    counts = {
        DecisionEnum.ALLOW.value: 0,
        DecisionEnum.DENY.value: 0,
        DecisionEnum.REDACT.value: 0,
        DecisionEnum.THROTTLE.value: 0,
    }
    for decision, cnt in rows:
        if decision in counts:
            counts[decision] = int(cnt)

    total = sum(counts.values())
    breakdown = []
    for decision_name in [
        DecisionEnum.ALLOW.value,
        DecisionEnum.DENY.value,
        DecisionEnum.REDACT.value,
        DecisionEnum.THROTTLE.value,
    ]:
        val = counts[decision_name]
        pct = round((val / total) * 100.0, 1) if total > 0 else 0.0
        breakdown.append({
            "decision": decision_name,
            "count": val,
            "percentage": pct,
        })

    return {
        "range": range_preset,
        "start_date": start_dt.isoformat() if start_dt else None,
        "end_date": end_dt.isoformat(),
        "total_requests": total,
        "counts": counts,
        "breakdown": breakdown,
    }


def get_agent_activity_analytics(
    db: Session,
    range_preset: RangePreset = "7d",
    start_date: Optional[datetime.datetime] = None,
    end_date: Optional[datetime.datetime] = None,
    granularity: Optional[Granularity] = None,
) -> Dict[str, Any]:
    """Aggregate agent requests over time into hourly or daily UTC buckets."""
    start_dt, end_dt, resolved_granularity = resolve_time_window(
        range_preset, start_date, end_date, granularity
    )
    q = db.query(AuditLog.timestamp, AuditLog.decision)
    q = _apply_date_filter(q, start_dt, end_dt)
    rows = q.order_by(AuditLog.timestamp.asc()).all()

    observed_dts = [r[0] for r in rows if r[0] is not None]
    bucket_keys = _generate_bucket_keys(start_dt, end_dt, resolved_granularity, observed_dts)

    buckets: Dict[str, Dict[str, Any]] = {
        k: {
            "timestamp": k,
            "label": _bucket_label(k, resolved_granularity),
            "total": 0,
            "allow": 0,
            "deny": 0,
            "redact": 0,
            "throttle": 0,
        }
        for k in bucket_keys
    }

    for ts, decision in rows:
        if ts is None:
            continue
        key = _bucket_key(ts, resolved_granularity)
        if key not in buckets:
            buckets[key] = {
                "timestamp": key,
                "label": _bucket_label(key, resolved_granularity),
                "total": 0,
                "allow": 0,
                "deny": 0,
                "redact": 0,
                "throttle": 0,
            }
        b = buckets[key]
        b["total"] += 1
        if decision == DecisionEnum.ALLOW.value:
            b["allow"] += 1
        elif decision == DecisionEnum.DENY.value:
            b["deny"] += 1
        elif decision == DecisionEnum.REDACT.value:
            b["redact"] += 1
        elif decision == DecisionEnum.THROTTLE.value:
            b["throttle"] += 1

    series = [buckets[k] for k in sorted(buckets.keys())]
    return {
        "range": range_preset,
        "granularity": resolved_granularity,
        "start_date": start_dt.isoformat() if start_dt else None,
        "end_date": end_dt.isoformat(),
        "total_events": len(rows),
        "series": series,
    }


_POLICY_ID_OR_NAME_RE = re.compile(r"under policy '([^']+)'")


def classify_policy_violation(decision: str, reason: str) -> Tuple[Optional[str], Optional[str]]:
    """
    Classify an AuditLog entry into a policy violation category ONLY when it
    represents an actual policy violation rather than an auth failure, malformed
    input, or rate-limit throttle.

    Returns (category, policy_name_or_id) or (None, None) if not a policy violation.
    """
    reason_text = reason or ""
    lower = reason_text.lower()

    # Non-policy denials / operational controls:
    # - Invalid API key / unknown or revoked agent -> authentication failure, not policy violation
    # - Rate limit exceeded (THROTTLE) -> operational rate limiting
    # - Malformed / invalid arguments -> input validation block
    if decision == DecisionEnum.ALLOW.value or decision == DecisionEnum.THROTTLE.value:
        return None, None
    if any(
        marker in lower
        for marker in (
            "invalid api key",
            "unknown agent",
            "agent is inactive",
            "revoked",
            "authentication failed",
            "rate limit",
            "invalid argument",
            "malformed",
            "injection pattern",
        )
    ):
        return None, None

    policy_match = _POLICY_ID_OR_NAME_RE.search(reason_text)
    policy_ref = policy_match.group(1) if policy_match else None

    if "is not authorized for tool" in lower:
        return "unauthorized_operation", policy_ref
    if "access denied under policy" in lower or "none of the requested fields are permitted" in lower:
        return "denied_field_access", policy_ref
    if decision == DecisionEnum.REDACT.value or "redacting unauthorized fields" in lower:
        return "sensitive_field_redaction", policy_ref
    if "default deny:" in lower or "no active policy allows" in lower:
        return "default_deny_unpermitted_tool", policy_ref

    return None, None


def get_policy_violations_analytics(
    db: Session,
    range_preset: RangePreset = "7d",
    start_date: Optional[datetime.datetime] = None,
    end_date: Optional[datetime.datetime] = None,
    granularity: Optional[Granularity] = None,
) -> Dict[str, Any]:
    """
    Aggregate genuine policy violations over time, by category, and by policy.
    Explicitly separates non-violation DENY/THROTTLE events (e.g. auth failures, throttles).
    """
    start_dt, end_dt, resolved_granularity = resolve_time_window(
        range_preset, start_date, end_date, granularity
    )
    q = db.query(AuditLog.timestamp, AuditLog.decision, AuditLog.reason, AuditLog.tool_name)
    q = _apply_date_filter(q, start_dt, end_dt)
    rows = q.filter(
        AuditLog.decision.in_([
            DecisionEnum.DENY.value,
            DecisionEnum.REDACT.value,
            DecisionEnum.THROTTLE.value,
        ])
    ).order_by(AuditLog.timestamp.asc()).all()

    observed_dts = [r[0] for r in rows if r[0] is not None]
    bucket_keys = _generate_bucket_keys(start_dt, end_dt, resolved_granularity, observed_dts)

    buckets: Dict[str, Dict[str, Any]] = {
        k: {
            "timestamp": k,
            "label": _bucket_label(k, resolved_granularity),
            "total_violations": 0,
            "unauthorized_operation": 0,
            "denied_field_access": 0,
            "sensitive_field_redaction": 0,
            "default_deny_unpermitted_tool": 0,
        }
        for k in bucket_keys
    }

    category_totals = {
        "unauthorized_operation": 0,
        "denied_field_access": 0,
        "sensitive_field_redaction": 0,
        "default_deny_unpermitted_tool": 0,
    }
    policy_counts: Dict[str, int] = {}
    total_violations = 0
    non_violation_denies = 0

    for ts, decision, reason, _tool_name in rows:
        category, policy_ref = classify_policy_violation(decision, reason)
        if category is None:
            if decision == DecisionEnum.DENY.value:
                non_violation_denies += 1
            continue

        total_violations += 1
        category_totals[category] += 1
        if policy_ref:
            # Split multi-policy comma strings if any
            for p_name in [p.strip() for p in policy_ref.split(",") if p.strip()]:
                policy_counts[p_name] = policy_counts.get(p_name, 0) + 1
        elif category == "default_deny_unpermitted_tool":
            policy_counts["Default-Deny Fallback"] = policy_counts.get("Default-Deny Fallback", 0) + 1

        if ts is not None:
            key = _bucket_key(ts, resolved_granularity)
            if key not in buckets:
                buckets[key] = {
                    "timestamp": key,
                    "label": _bucket_label(key, resolved_granularity),
                    "total_violations": 0,
                    "unauthorized_operation": 0,
                    "denied_field_access": 0,
                    "sensitive_field_redaction": 0,
                    "default_deny_unpermitted_tool": 0,
                }
            buckets[key]["total_violations"] += 1
            buckets[key][category] += 1

    most_violated_policies = [
        {"policy": k, "violations": v}
        for k, v in sorted(policy_counts.items(), key=lambda item: (-item[1], item[0]))[:8]
    ]

    return {
        "range": range_preset,
        "granularity": resolved_granularity,
        "start_date": start_dt.isoformat() if start_dt else None,
        "end_date": end_dt.isoformat(),
        "total_violations": total_violations,
        "non_violation_denies": non_violation_denies,
        "by_category": [
            {"category": "unauthorized_operation", "label": "Unauthorized Operation", "count": category_totals["unauthorized_operation"]},
            {"category": "denied_field_access", "label": "Denied Field Access", "count": category_totals["denied_field_access"]},
            {"category": "sensitive_field_redaction", "label": "Sensitive Field Redaction", "count": category_totals["sensitive_field_redaction"]},
            {"category": "default_deny_unpermitted_tool", "label": "Default-Deny Unpermitted Tool", "count": category_totals["default_deny_unpermitted_tool"]},
        ],
        "most_violated_policies": most_violated_policies,
        "series": [buckets[k] for k in sorted(buckets.keys())],
    }


def _map_mcp_connection_state(raw_status: Optional[str]) -> Literal["connected", "disconnected", "unavailable", "unknown"]:
    """
    Distinguish connected, disconnected, unavailable, and unknown.
    Never marks a server 'connected' merely because it exists in configuration ('ready'/'registered').
    """
    if not raw_status:
        return "unknown"
    norm = raw_status.strip().lower()
    if norm == "connected":
        return "connected"
    if norm in ("error", "unavailable", "failed"):
        return "unavailable"
    if norm in ("ready", "registered", "disconnected"):
        return "disconnected"
    return "unknown"


def _sanitize_error_message(msg: Optional[str]) -> Optional[str]:
    """Strip any potential tokens or file-system secrets from error strings."""
    if not msg:
        return None
    cleaned = re.sub(r"cp_[a-zA-Z0-9_\-]+", "[REDACTED_TOKEN]", msg)
    cleaned = re.sub(r"Bearer\s+[A-Za-z0-9\-\._~\+\/]+=*", "Bearer [REDACTED]", cleaned, flags=re.IGNORECASE)
    return cleaned[:300]


async def get_mcp_status_analytics(db: Session, probe: bool = False) -> Dict[str, Any]:
    """
    Return live health status for the 3 ControlPoint MCP servers.
    When probe=True, runs real MCP STDIO initialize+discovery handshakes and measures latency_ms.
    Never exposes credentials, tokens, or internal command arguments.
    """
    ensure_builtin_mcp_servers(db)

    if probe:
        for server_id in TARGET_MCP_SERVER_IDS:
            t0 = time.perf_counter()
            try:
                res = await test_and_discover_server(
                    db,
                    server_id,
                    bearer_token=settings.ADMIN_API_KEY,
                )
                elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                _LAST_MEASURED_LATENCY_MS[server_id] = elapsed_ms if res.get("ok") else None
            except Exception:
                _LAST_MEASURED_LATENCY_MS[server_id] = None

    regs = (
        db.query(MCPServerRegistration)
        .filter(MCPServerRegistration.id.in_(TARGET_MCP_SERVER_IDS))
        .all()
    )
    reg_map = {r.id: r for r in regs}

    servers_out: List[Dict[str, Any]] = []
    for spec in BUILTIN_SERVERS:
        sid = spec["id"]
        reg = reg_map.get(sid)
        if not reg:
            servers_out.append({
                "server_id": sid,
                "name": spec["name"],
                "status": "unknown",
                "transport": spec["transport"],
                "last_checked_at": None,
                "last_error": "Server registration missing from database.",
                "latency_ms": None,
                "tool_count": 0,
                "resource_count": 0,
                "prompt_count": 0,
            })
            continue

        status_val = _map_mcp_connection_state(reg.connection_status)
        tools = json.loads(reg.tools_json or "[]")
        resources = json.loads(reg.resources_json or "[]")
        prompts = json.loads(reg.prompts_json or "[]")

        servers_out.append({
            "server_id": reg.id,
            "name": reg.name,
            "status": status_val,
            "transport": reg.transport,
            "last_checked_at": reg.last_connected_at.isoformat() if reg.last_connected_at else None,
            "last_error": _sanitize_error_message(reg.last_error),
            "latency_ms": _LAST_MEASURED_LATENCY_MS.get(reg.id) if status_val == "connected" else None,
            "tool_count": len(tools),
            "resource_count": len(resources),
            "prompt_count": len(prompts),
        })

    connected_count = sum(1 for s in servers_out if s["status"] == "connected")
    return {
        "probed": probe,
        "checked_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "total_servers": len(servers_out),
        "connected_count": connected_count,
        "servers": servers_out,
    }


def parse_junit_xml(xml_content: str, default_suite_name: str = "pytest") -> Dict[str, Any]:
    """
    Safely parse a Pytest JUnit XML report string into structured test counts.
    Never executes code or resolves external entities.
    """
    if not xml_content or not xml_content.strip():
        raise ValueError("JUnit XML content is empty.")
    if "<!DOCTYPE" in xml_content.upper() or "<!ENTITY" in xml_content.upper():
        raise ValueError("XML DOCTYPE/ENTITY declarations are forbidden.")

    root = ET.fromstring(xml_content)
    suites: List[ET.Element] = []
    if root.tag == "testsuites":
        suites = list(root.findall("testsuite"))
    elif root.tag == "testsuite":
        suites = [root]
    else:
        raise ValueError(f"Unsupported JUnit XML root element: '{root.tag}'.")

    if not suites:
        raise ValueError("No <testsuite> elements found in JUnit XML.")

    total = 0
    failures = 0
    errors = 0
    skipped = 0
    duration = 0.0
    suite_names: List[str] = []
    executed_at: Optional[datetime.datetime] = None

    for s in suites:
        s_tests = int(s.attrib.get("tests", 0))
        s_failures = int(s.attrib.get("failures", 0))
        s_errors = int(s.attrib.get("errors", 0))
        s_skipped = int(s.attrib.get("skipped", 0))
        s_time = float(s.attrib.get("time", 0.0))

        total += s_tests
        failures += s_failures
        errors += s_errors
        skipped += s_skipped
        duration += s_time
        if s.attrib.get("name"):
            suite_names.append(s.attrib["name"])

        ts_str = s.attrib.get("timestamp")
        if ts_str and executed_at is None:
            try:
                parsed_ts = datetime.datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                executed_at = _to_utc(parsed_ts)
            except ValueError:
                pass

    passed = max(0, total - failures - errors - skipped)
    if failures > 0:
        status_val = "failed"
    elif errors > 0:
        status_val = "error"
    elif total == 0:
        status_val = "unknown"
    else:
        status_val = "passed"

    return {
        "suite_name": ", ".join(suite_names) if suite_names else default_suite_name,
        "total": total,
        "passed": passed,
        "failed": failures,
        "errors": errors,
        "skipped": skipped,
        "duration_seconds": round(duration, 2),
        "status": status_val,
        "executed_at": executed_at or datetime.datetime.now(datetime.timezone.utc),
    }


def import_junit_xml_results(
    db: Session,
    xml_content: str,
    suite_name: str = "pytest",
    run_source: str = "junit_xml_upload",
) -> SecurityTestRun:
    """Parse JUnit XML and persist a SecurityTestRun record in the database."""
    parsed = parse_junit_xml(xml_content, default_suite_name=suite_name)
    record = SecurityTestRun(
        suite_name=parsed["suite_name"][:128],
        run_source=run_source,
        passed=parsed["passed"],
        failed=parsed["failed"],
        skipped=parsed["skipped"],
        errors=parsed["errors"],
        total=parsed["total"],
        duration_seconds=parsed["duration_seconds"],
        status=parsed["status"],
        executed_at=parsed["executed_at"],
        details_json=json.dumps({"imported": True}),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get_security_tests_analytics(
    db: Session,
    junit_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Return the latest real Pytest execution summary from SecurityTestRun DB records,
    or if none exist in DB, from a verified JUnit XML file at junit_path.
    Returns available=False ('unavailable') when no real test execution exists.
    """
    latest = (
        db.query(SecurityTestRun)
        .order_by(SecurityTestRun.executed_at.desc(), SecurityTestRun.id.desc())
        .first()
    )

    if latest is not None:
        return {
            "available": True,
            "run_source": latest.run_source,
            "suite_name": latest.suite_name,
            "status": latest.status,
            "passed": latest.passed,
            "failed": latest.failed,
            "skipped": latest.skipped,
            "errors": latest.errors,
            "total": latest.total,
            "duration_seconds": latest.duration_seconds,
            "last_executed_at": _to_utc(latest.executed_at).isoformat() if latest.executed_at else None,
            "message": None,
        }

    resolved_path = DEFAULT_JUNIT_PATH if junit_path is None else junit_path
    if resolved_path and os.path.isfile(resolved_path):
        try:
            with open(resolved_path, "r", encoding="utf-8") as fh:
                parsed = parse_junit_xml(fh.read(), default_suite_name="pytest")
            return {
                "available": True,
                "run_source": "junit_xml_file",
                "suite_name": parsed["suite_name"],
                "status": parsed["status"],
                "passed": parsed["passed"],
                "failed": parsed["failed"],
                "skipped": parsed["skipped"],
                "errors": parsed["errors"],
                "total": parsed["total"],
                "duration_seconds": parsed["duration_seconds"],
                "last_executed_at": parsed["executed_at"].isoformat(),
                "message": None,
            }
        except Exception as exc:
            return {
                "available": False,
                "run_source": None,
                "suite_name": None,
                "status": "unavailable",
                "passed": None,
                "failed": None,
                "skipped": None,
                "errors": None,
                "total": None,
                "duration_seconds": None,
                "last_executed_at": None,
                "message": f"Failed to parse JUnit XML report: {exc}",
            }

    return {
        "available": False,
        "run_source": None,
        "suite_name": None,
        "status": "unavailable",
        "passed": None,
        "failed": None,
        "skipped": None,
        "errors": None,
        "total": None,
        "duration_seconds": None,
        "last_executed_at": None,
        "message": "No Pytest JUnit XML report imported yet. Run pytest with --junitxml and import it.",
    }
