"""
Comprehensive tests for ControlPoint-AI Security Analytics Dashboard endpoints:
- Authentication & role isolation
- Empty database behavior & unavailable test results
- Decision distribution aggregation (ALLOW, DENY, REDACT, THROTTLE)
- Date filtering (24h, 7d, 30d, all, invalid range rejection)
- Agent activity hourly/daily time-series aggregation
- Policy violation classification (excluding auth failures & rate-limit throttles)
- Live MCP server health status & probing
- JUnit XML security test import & validation
"""
import datetime

from backend.app.analytics_service import (
    DEFAULT_JUNIT_PATH,
    classify_policy_violation,
    get_security_tests_analytics,
)
from backend.app.core.config import settings
from backend.app.engine.audit import AuditLogger
from backend.app.models.entities import AuditLog


def _admin_headers():
    return {"X-Admin-Key": settings.ADMIN_API_KEY}


def test_analytics_requires_admin_auth(client):
    """Unauthenticated and agent-key requests must be rejected with 401."""
    endpoints = [
        "/api/analytics/overview",
        "/api/analytics/security-decisions",
        "/api/analytics/agent-activity",
        "/api/analytics/policy-violations",
        "/api/analytics/mcp-status",
        "/api/analytics/security-tests",
    ]
    for path in endpoints:
        res = client.get(path)
        assert res.status_code == 401, f"{path} should return 401 without credentials"

        agent_res = client.get(path, headers={"X-Admin-Key": "cp_live_hr_fake_agent_token"})
        assert agent_res.status_code == 403, f"{path} should reject agent-prefixed tokens with 403"

    post_res = client.post("/api/analytics/security-tests/import-junit", json={"xml_content": "<testsuite/>"})
    assert post_res.status_code == 401


def test_analytics_empty_database_and_unavailable_tests(client, db_session, monkeypatch):
    """Empty audit log returns zero counts and missing JUnit XML returns unavailable."""
    # Point default JUnit path to a non-existent file to verify honest unavailable state
    monkeypatch.setattr("backend.app.analytics_service.DEFAULT_JUNIT_PATH", "Z:/nonexistent/junit.xml")

    res = client.get("/api/analytics/overview?range=7d", headers=_admin_headers())
    assert res.status_code == 200
    body = res.json()

    assert body["decisions"]["total_requests"] == 0
    assert body["decisions"]["counts"] == {"ALLOW": 0, "DENY": 0, "REDACT": 0, "THROTTLE": 0}
    assert body["policy_violations"]["total_violations"] == 0
    assert body["policy_violations"]["non_violation_denies"] == 0

    tests_res = get_security_tests_analytics(db_session, junit_path="Z:/nonexistent/junit.xml")
    assert tests_res["available"] is False
    assert tests_res["status"] == "unavailable"
    assert tests_res["passed"] is None
    assert tests_res["total"] is None


def test_decision_aggregation_and_date_filtering(client, db_session):
    """Decision counts, percentages, and date filters reflect real AuditLog timestamps."""
    now = datetime.datetime.now(datetime.timezone.utc)
    # 2 recent events (within 24h)
    AuditLogger.log_event(
        db_session,
        agent_id="hr-agent-01",
        agent_role="HR Specialist",
        tool_name="hr_tool",
        operation="read",
        requested_fields=["name"],
        decision="ALLOW",
        reason="Access granted under policy 'HR Specialist Access'.",
        redacted_fields=[],
    )
    AuditLogger.log_event(
        db_session,
        agent_id="finance-agent-01",
        agent_role="Finance Analyst",
        tool_name="hr_tool",
        operation="read",
        requested_fields=["name", "salary"],
        decision="REDACT",
        reason="Partial authorization under policy 'Finance Analyst Access'. Redacting unauthorized fields: [salary].",
        redacted_fields=["salary"],
    )
    # 1 older event (5 days ago: included in 7d, excluded in 24h)
    old_log = AuditLogger.log_event(
        db_session,
        agent_id="guest-agent-01",
        agent_role="External Guest",
        tool_name="hr_tool",
        operation="write",
        requested_fields=["salary"],
        decision="DENY",
        reason="Operation 'write' is not authorized for tool 'hr_tool' under policy 'Guest Policy'.",
        redacted_fields=[],
    )
    old_log.timestamp = now - datetime.timedelta(days=5)
    db_session.commit()

    res_24h = client.get("/api/analytics/security-decisions?range=24h", headers=_admin_headers())
    assert res_24h.status_code == 200
    d24 = res_24h.json()
    assert d24["total_requests"] == 2
    assert d24["counts"]["ALLOW"] == 1
    assert d24["counts"]["REDACT"] == 1
    assert d24["counts"]["DENY"] == 0

    res_7d = client.get("/api/analytics/security-decisions?range=7d", headers=_admin_headers())
    assert res_7d.status_code == 200
    d7 = res_7d.json()
    assert d7["total_requests"] == 3
    assert d7["counts"]["DENY"] == 1

    # Invalid start_date > end_date returns 400
    bad = client.get(
        "/api/analytics/security-decisions?start_date=2026-12-10T00:00:00Z&end_date=2026-12-01T00:00:00Z",
        headers=_admin_headers(),
    )
    assert bad.status_code == 400


def test_agent_activity_hourly_and_daily_aggregation(client, db_session):
    """Time-series buckets aggregate ALLOW, DENY, REDACT, THROTTLE accurately."""
    AuditLogger.log_event(
        db_session,
        agent_id="hr-agent-01",
        agent_role="HR Specialist",
        tool_name="hr_tool",
        operation="read",
        requested_fields=["name"],
        decision="ALLOW",
        reason="Access granted under policy 'HR Specialist Access'.",
        redacted_fields=[],
    )
    AuditLogger.log_event(
        db_session,
        agent_id="hr-agent-01",
        agent_role="HR Specialist",
        tool_name="hr_tool",
        operation="read",
        requested_fields=["name"],
        decision="THROTTLE",
        reason="Rate limit exceeded for agent 'hr-agent-01'.",
        redacted_fields=[],
    )

    hourly = client.get("/api/analytics/agent-activity?range=24h&granularity=hour", headers=_admin_headers())
    assert hourly.status_code == 200
    h_body = hourly.json()
    assert h_body["granularity"] == "hour"
    assert h_body["total_events"] == 2
    assert sum(p["total"] for p in h_body["series"]) == 2
    assert sum(p["throttle"] for p in h_body["series"]) == 1

    daily = client.get("/api/analytics/agent-activity?range=7d&granularity=day", headers=_admin_headers())
    assert daily.status_code == 200
    d_body = daily.json()
    assert d_body["granularity"] == "day"
    assert sum(p["allow"] for p in d_body["series"]) == 1


def test_policy_violation_classification_excludes_non_policy_denies(client, db_session):
    """
    Auth failures and rate-limit throttles must NOT be counted as policy violations.
    """
    # Non-violations
    assert classify_policy_violation("DENY", "Authentication failed: Invalid API key for agent 'hr-agent-01'.") == (None, None)
    assert classify_policy_violation("THROTTLE", "Rate limit exceeded.") == (None, None)

    # Real violations
    assert classify_policy_violation(
        "DENY",
        "Operation 'delete' is not authorized for tool 'hr_tool' under policy 'HR Access'.",
    ) == ("unauthorized_operation", "HR Access")

    # Seed mixed events
    AuditLogger.log_event(
        db_session,
        agent_id="unknown-agent",
        agent_role="Unknown",
        tool_name="hr_tool",
        operation="read",
        requested_fields=[],
        decision="DENY",
        reason="Authentication failed: Invalid API key.",
        redacted_fields=[],
    )
    AuditLogger.log_event(
        db_session,
        agent_id="guest-agent-01",
        agent_role="External Guest",
        tool_name="hr_tool",
        operation="write",
        requested_fields=["salary"],
        decision="DENY",
        reason="Operation 'write' is not authorized for tool 'hr_tool' under policy 'Guest Policy'.",
        redacted_fields=[],
    )
    AuditLogger.log_event(
        db_session,
        agent_id="finance-agent-01",
        agent_role="Finance Analyst",
        tool_name="hr_tool",
        operation="read",
        requested_fields=["national_id"],
        decision="REDACT",
        reason="Partial authorization under policy 'Finance Policy'. Redacting unauthorized fields: [national_id].",
        redacted_fields=["national_id"],
    )

    res = client.get("/api/analytics/policy-violations?range=7d", headers=_admin_headers())
    assert res.status_code == 200
    body = res.json()
    assert body["total_violations"] == 2
    assert body["non_violation_denies"] == 1
    policies = {p["policy"]: p["violations"] for p in body["most_violated_policies"]}
    assert policies["Guest Policy"] == 1
    assert policies["Finance Policy"] == 1


def test_mcp_status_distinguishes_disconnected_and_probes_live(client):
    """
    Configured servers start as 'disconnected' (never falsely 'connected'),
    and live probe (?probe=true) verifies all 3 servers and measures latency_ms.
    """
    initial = client.get("/api/analytics/mcp-status?probe=false", headers=_admin_headers())
    assert initial.status_code == 200
    init_body = initial.json()
    assert init_body["total_servers"] == 3
    assert init_body["connected_count"] == 0
    for srv in init_body["servers"]:
        assert srv["status"] == "disconnected"
        assert srv["latency_ms"] is None

    probed = client.get("/api/analytics/mcp-status?probe=true", headers=_admin_headers())
    assert probed.status_code == 200
    probe_body = probed.json()
    assert probe_body["probed"] is True
    assert probe_body["connected_count"] == 3
    for srv in probe_body["servers"]:
        assert srv["status"] == "connected"
        assert isinstance(srv["latency_ms"], float)
        assert srv["latency_ms"] > 0
        assert srv["last_checked_at"] is not None


def test_junit_xml_import_and_security_tests_endpoint(client):
    """Controlled JUnit XML import persists real Pytest counts and rejects unsafe XML."""
    sample_xml = """<?xml version="1.0" encoding="utf-8"?>
<testsuites>
  <testsuite name="pytest" errors="0" failures="1" skipped="2" tests="15" time="4.321" timestamp="2026-12-10T12:00:00Z">
    <testcase classname="test_sample" name="test_ok" time="0.1"/>
  </testsuite>
</testsuites>"""

    imp = client.post(
        "/api/analytics/security-tests/import-junit",
        headers=_admin_headers(),
        json={"xml_content": sample_xml, "suite_name": "controlpoint-suite"},
    )
    assert imp.status_code == 200
    imp_body = imp.json()
    assert imp_body["total"] == 15
    assert imp_body["passed"] == 12
    assert imp_body["failed"] == 1
    assert imp_body["skipped"] == 2
    assert imp_body["status"] == "failed"

    get_res = client.get("/api/analytics/security-tests", headers=_admin_headers())
    assert get_res.status_code == 200
    g_body = get_res.json()
    assert g_body["available"] is True
    assert g_body["total"] == 15
    assert g_body["passed"] == 12

    # Reject DOCTYPE XXE attempt
    bad_xml = '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><testsuite tests="1"/>'
    bad_res = client.post(
        "/api/analytics/security-tests/import-junit",
        headers=_admin_headers(),
        json={"xml_content": bad_xml},
    )
    assert bad_res.status_code == 400
