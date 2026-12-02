import hmac
import hashlib
import secrets
import time
from typing import Optional, Tuple, Dict, Any
from fastapi import Request, Response, Header, HTTPException, status
from backend.app.core.config import settings

# Predefined agent key prefixes to detect and prevent agent privilege escalation attempts
AGENT_KEY_PREFIXES = (
    "cp_live_hr_", "cp_live_finance_", "cp_live_guest_",
    "cp_bench_", "cp_agent_", "cp_dev_hr_", "cp_dev_finance_", "cp_dev_guest_"
)

# In-memory session registry: session_id -> {csrf_token, created_at, role}
ACTIVE_SESSIONS: Dict[str, Dict[str, Any]] = {}
SESSION_MAX_AGE_SECONDS = 86400  # 24 hours

def _get_signing_key() -> bytes:
    """Return secret key bytes for HMAC cookie signature."""
    secret = settings.SECRET_KEY or "fallback_secret_for_local_testing_only_32c"
    return secret.encode("utf-8")

def create_admin_session(response: Response, is_secure: bool = False) -> Dict[str, str]:
    """
    Create a cryptographically signed session with HttpOnly, Secure, SameSite cookie
    and an independent CSRF token.
    """
    session_id = secrets.token_urlsafe(32)
    csrf_token = secrets.token_urlsafe(32)
    timestamp = int(time.time())

    # Sign payload: session_id:csrf_token:timestamp
    payload = f"{session_id}:{csrf_token}:{timestamp}"
    signature = hmac.new(_get_signing_key(), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    cookie_value = f"{payload}:{signature}"

    # Record in active sessions registry
    ACTIVE_SESSIONS[session_id] = {
        "csrf_token": csrf_token,
        "created_at": timestamp,
        "role": "superadmin"
    }

    # Set HttpOnly, SameSite=Lax session cookie
    response.set_cookie(
        key="cp_session",
        value=cookie_value,
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_secure,
        path="/"
    )

    # Set readable CSRF cookie so frontend JS can include it in X-CSRF-Token header
    response.set_cookie(
        key="cp_csrf_token",
        value=csrf_token,
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=False,
        samesite="lax",
        secure=is_secure,
        path="/"
    )

    return {"session_id": session_id, "csrf_token": csrf_token}

def validate_session_cookie(request: Request) -> Optional[Tuple[str, str]]:
    """
    Validate the 'cp_session' cookie. Returns (session_id, csrf_token) if valid, else None.
    """
    cookie = request.cookies.get("cp_session")
    if not cookie:
        return None

    parts = cookie.split(":")
    if len(parts) != 4:
        return None

    session_id, csrf_token, timestamp_str, sig = parts
    payload = f"{session_id}:{csrf_token}:{timestamp_str}"
    expected_sig = hmac.new(_get_signing_key(), payload.encode("utf-8"), hashlib.sha256).hexdigest()

    if not hmac.compare_digest(sig, expected_sig):
        return None

    try:
        ts = int(timestamp_str)
        if time.time() - ts > SESSION_MAX_AGE_SECONDS:
            return None
    except ValueError:
        return None

    # Check active registry
    session_data = ACTIVE_SESSIONS.get(session_id)
    if not session_data:
        return None

    if not hmac.compare_digest(csrf_token, session_data["csrf_token"]):
        return None

    return session_id, csrf_token

def terminate_admin_session(request: Request, response: Response):
    """Invalidate session and clear session & CSRF cookies."""
    cookie = request.cookies.get("cp_session")
    if cookie:
        parts = cookie.split(":")
        if len(parts) >= 1:
            ACTIVE_SESSIONS.pop(parts[0], None)

    response.delete_cookie(key="cp_session", path="/")
    response.delete_cookie(key="cp_csrf_token", path="/")

def verify_admin_access(
    request: Request,
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_csrf_token: Optional[str] = Header(None)
) -> str:
    """
    Enforce strict administrative authentication and role separation.
    Supports:
    1. Cryptographically verified HttpOnly session cookie + CSRF check on mutating methods.
    2. Direct API header authentication ('X-Admin-Key' or 'Authorization: Bearer <token>') for automated clients.
    Separates ordinary AI agent identities from administrative privileges.
    """
    # 1. Check HttpOnly session cookie
    if "cp_session" in request.cookies:
        session_info = validate_session_cookie(request)
        if not session_info:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication failed: Invalid or expired administrative session."
            )
        _, session_csrf = session_info

        # On mutating requests (POST, PUT, DELETE, PATCH), enforce CSRF token protection
        if request.method in ("POST", "PUT", "DELETE", "PATCH"):
            header_csrf = x_csrf_token or request.headers.get("X-CSRF-Token")
            if not header_csrf or not hmac.compare_digest(header_csrf, session_csrf):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="CSRF validation failed: Missing or invalid CSRF token."
                )

        return "superadmin"

    # 2. Check direct API header authentication
    token: Optional[str] = None
    if x_admin_key:
        token = x_admin_key.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin authentication required. Provide valid administrative credentials or session."
        )

    # Detect privilege escalation: An ordinary agent attempting to act as admin
    if any(token.startswith(prefix) for prefix in AGENT_KEY_PREFIXES):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Agent identities are strictly separated from administrative privileges. Privilege escalation denied."
        )

    # Constant-time comparison against configured ADMIN_API_KEY
    if not settings.ADMIN_API_KEY or not hmac.compare_digest(token, settings.ADMIN_API_KEY):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed: Invalid administrative credentials."
        )

    return "superadmin"

def allow_demo_or_admin(
    request: Request,
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None)
) -> str:
    """
    Controls access to high-level telemetry and benchmark results.
    - If valid superadmin credentials/session provided: returns 'superadmin'.
    - If non-production demo mode enabled and unauthenticated: allows public viewing as 'demo_viewer'.
    - In production mode or when demo mode is disabled: fails closed and requires superadmin credentials.
    """
    # 1. Check session cookie
    if "cp_session" in request.cookies:
        session_info = validate_session_cookie(request)
        if session_info:
            return "superadmin"
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed: Invalid or expired administrative session."
        )

    # 2. Check direct header token
    token: Optional[str] = None
    if x_admin_key:
        token = x_admin_key.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()

    if token:
        if any(token.startswith(prefix) for prefix in AGENT_KEY_PREFIXES):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Forbidden: Agent identities cannot access administrative views."
            )
        if settings.ADMIN_API_KEY and hmac.compare_digest(token, settings.ADMIN_API_KEY):
            return "superadmin"
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed: Invalid administrative credentials."
        )

    # 3. No token/session provided: allow read-only viewing in demo mode if NOT production
    if settings.ENABLE_DEMO_MODE and settings.ENVIRONMENT != "production":
        return "demo_viewer"

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Provide valid administrative credentials."
    )
