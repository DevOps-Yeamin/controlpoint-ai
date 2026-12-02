"""
Integration tests for the complete authentication session lifecycle and protected endpoints.
Tests the exact 8-step verification sequence specified in the remediation guidelines.
"""
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.config import settings

@pytest.fixture
def client():
    return TestClient(app)

def test_complete_auth_session_lifecycle(client):
    protected_endpoints = [
        "/api/dashboard/summary",
        "/api/agents",
        "/api/policies",
        "/api/audit-logs",
        "/api/audit-logs/verify-chain",
        "/api/benchmark/results",
    ]

    # -------------------------------------------------------------
    # Step 1: Unauthenticated request to protected API must return 401
    # -------------------------------------------------------------
    for ep in protected_endpoints:
        res = client.get(ep)
        assert res.status_code == 401, f"Expected 401 for unauthenticated {ep}, got {res.status_code}"
        assert "detail" in res.json()

    # Verify session endpoint before login returns 200 with unauthenticated state
    session_res = client.get("/api/auth/session")
    assert session_res.status_code == 200
    session_data = session_res.json()
    assert session_data["authenticated"] is False
    assert session_data["role"] in ("anonymous", "demo_viewer")
    assert session_data.get("csrf_token") is None

    # -------------------------------------------------------------
    # Step 2: Authenticate through the intended login mechanism
    # -------------------------------------------------------------
    login_res = client.post(
        "/api/auth/login",
        json={"key": settings.ADMIN_API_KEY}
    )
    assert login_res.status_code == 200, f"Login failed: {login_res.text}"
    login_body = login_res.json()
    assert login_body["authenticated"] is True
    assert login_body["status"] == "authenticated"
    assert login_body["role"] == "superadmin"
    assert login_body["csrf_token"] is not None

    # -------------------------------------------------------------
    # Step 3: Verify session cookie is issued
    # -------------------------------------------------------------
    cookies = client.cookies
    assert "cp_session" in cookies, "cp_session cookie was not set in client cookies"
    assert "cp_csrf_token" in cookies, "cp_csrf_token cookie was not set in client cookies"

    # Also inspect Set-Cookie headers on response
    set_cookie_headers = [v for k, v in login_res.headers.items() if k.lower() == "set-cookie"]
    cookie_str = "; ".join(set_cookie_headers)
    assert "cp_session=" in cookie_str
    assert "HttpOnly" in cookie_str
    assert "Path=/" in cookie_str
    assert "SameSite=lax" in cookie_str

    # -------------------------------------------------------------
    # Step 4: Verify authenticated session endpoint returns the correct authenticated state
    # -------------------------------------------------------------
    auth_session_res = client.get("/api/auth/session")
    assert auth_session_res.status_code == 200
    auth_session_data = auth_session_res.json()
    assert auth_session_data["authenticated"] is True
    assert auth_session_data["role"] == "superadmin"
    assert auth_session_data["csrf_token"] == login_body["csrf_token"]

    # -------------------------------------------------------------
    # Step 5: Verify dashboard summary returns 200
    # -------------------------------------------------------------
    dash_res = client.get("/api/dashboard/summary")
    assert dash_res.status_code == 200, f"Expected 200 for dashboard summary, got {dash_res.status_code}"
    dash_data = dash_res.json()
    assert "total_requests" in dash_data
    assert "chain_integrity" in dash_data
    assert "recent_events" in dash_data

    # -------------------------------------------------------------
    # Step 6: Verify agents, policies, audit logs, and benchmark results return 200
    # -------------------------------------------------------------
    for ep in [
        "/api/agents",
        "/api/policies",
        "/api/audit-logs",
        "/api/audit-logs/verify-chain",
        "/api/benchmark/results",
    ]:
        res = client.get(ep)
        assert res.status_code == 200, f"Expected 200 for authenticated {ep}, got {res.status_code}"

    # Also test mutating CSRF-protected benchmark run
    csrf_token = auth_session_data["csrf_token"]
    run_res = client.post("/api/benchmark/run", headers={"X-CSRF-Token": csrf_token})
    assert run_res.status_code == 200, f"Benchmark execution failed: {run_res.text}"
    bench_report = run_res.json()
    assert bench_report["total_scenarios"] == 15

    # -------------------------------------------------------------
    # Step 7: Verify logout invalidates the session
    # -------------------------------------------------------------
    logout_res = client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_token})
    assert logout_res.status_code == 200
    logout_data = logout_res.json()
    assert logout_data.get("authenticated") is False

    # Check that session endpoint now returns unauthenticated
    post_logout_session = client.get("/api/auth/session")
    assert post_logout_session.status_code == 200
    assert post_logout_session.json()["authenticated"] is False

    # -------------------------------------------------------------
    # Step 8: Verify expired/invalid session returns 401
    # -------------------------------------------------------------
    for ep in protected_endpoints:
        res = client.get(ep)
        assert res.status_code == 401, f"Expected 401 for post-logout {ep}, got {res.status_code}"

    # Test with tampered/forged session cookie
    tampered_client = TestClient(app)
    tampered_client.cookies.set("cp_session", "fake_session_id:fake_csrf:12345:fakesignature")
    for ep in protected_endpoints:
        res = tampered_client.get(ep)
        assert res.status_code == 401, f"Expected 401 for tampered cookie on {ep}, got {res.status_code}"
