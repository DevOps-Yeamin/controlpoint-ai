import sys
import os
from pathlib import Path

# Ensure project root is in sys.path for Vercel and serverless execution
_project_root = Path(__file__).resolve().parent.parent.parent
if str(_project_root) not in sys.path:
    sys.path.insert(0, str(_project_root))

import hmac
from contextlib import asynccontextmanager, AsyncExitStack
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse

from backend.app.core.config import settings
from backend.app.core.auth import validate_session_cookie
from backend.app.database import engine, Base, SessionLocal
from backend.app.engine.seed import seed_database
from backend.app.mcp_registry import ensure_builtin_mcp_servers
from backend.app.api.endpoints import router as api_router
from backend.app.api.analytics import router as analytics_router
from controlpoint_mcp.config import mcp_config
from controlpoint_mcp.servers.security_server import security_mcp
from controlpoint_mcp.servers.audit_server import audit_mcp
from controlpoint_mcp.servers.resource_server import resource_mcp

_security_mcp_http = security_mcp.streamable_http_app(streamable_http_path="/")
_audit_mcp_http = audit_mcp.streamable_http_app(streamable_http_path="/")
_resource_mcp_http = resource_mcp.streamable_http_app(streamable_http_path="/")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize database tables and seed defaults + MCP registry
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        ensure_builtin_mcp_servers(db)
    finally:
        db.close()

    async with AsyncExitStack() as stack:
        import anyio
        for mgr in (security_mcp.session_manager, audit_mcp.session_manager, resource_mcp.session_manager):
            if getattr(mgr, "_has_started", False) and getattr(mgr, "_task_group", None) is None:
                mgr._has_started = False
                mgr._run_lock = anyio.Lock()
            await stack.enter_async_context(mgr.run())
        yield

app = FastAPI(
    title=settings.PROJECT_NAME,
    description=(
        "ControlPoint-AI: A Framework-Agnostic Type-3 Security Extension for Policy-Enforced AI Agent Interactions.\n\n"
        "Features:\n"
        "- Deterministic Least-Privilege Authorization (ALLOW, DENY, REDACT, THROTTLE)\n"
        "- Request Normalization & Agent Identity Verification\n"
        "- Sensitive Data Pattern Inspection & Response Redaction\n"
        "- Tamper-Evident Hash-Chain Audit Logging\n"
        "- Official NLIP Protocol Adapter\n"
        "- Administrative RBAC & Secret Governance"
    ),
    version=settings.VERSION,
    lifespan=lifespan,
    license_info={
        "name": "Apache 2.0",
        "url": "https://www.apache.org/licenses/LICENSE-2.0.html",
    }
)

# Explicit CORS Origins (No wildcard when credentials are enabled)
cors_origins = settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else [settings.CORS_ORIGINS]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Admin-Key", "X-Agent-Key", "X-CSRF-Token"],
)

# Security Headers & Request Limit Middleware
@app.middleware("http")
async def security_middleware(request: Request, call_next):
    # Enforce request size limit (5MB max)
    content_length = request.headers.get("content-length")
    if content_length and int(content_length) > 5 * 1024 * 1024:
        return JSONResponse(
            status_code=413,
            content={"detail": "Payload too large. Maximum allowable request size is 5MB."}
        )

    # Enforce authentication for remote Streamable HTTP MCP endpoints (/mcp/*)
    if request.url.path.startswith("/mcp") and mcp_config.require_remote_auth:
        authorized = False
        if "cp_session" in request.cookies and validate_session_cookie(request):
            authorized = True
        else:
            auth_hdr = request.headers.get("authorization", "")
            admin_hdr = request.headers.get("x-admin-key", "")
            token = ""
            if auth_hdr.lower().startswith("bearer "):
                token = auth_hdr[7:].strip()
            elif admin_hdr:
                token = admin_hdr.strip()

            expected_tokens = [t for t in (mcp_config.auth_token, settings.ADMIN_API_KEY) if t]
            if token and any(hmac.compare_digest(token, exp) for exp in expected_tokens):
                authorized = True

        if not authorized:
            return JSONResponse(
                status_code=401,
                content={"detail": "MCP authentication required. Provide valid Bearer token or admin session."}
            )

    try:
        response = await call_next(request)
    except Exception as exc:
        # In production, avoid leaking raw stack tracebacks
        if settings.ENVIRONMENT == "production":
            return JSONResponse(
                status_code=500,
                content={"detail": "Internal server error. Incident logged for security review."}
            )
        raise exc

    # Attach baseline security headers
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    response.headers["X-XSS-Protection"] = "1; mode=block"

    return response

# Include API Router
app.include_router(api_router, prefix=settings.API_V1_STR)
app.include_router(analytics_router, prefix=settings.API_V1_STR)

# Mount Streamable HTTP MCP Servers
app.mount("/mcp/security", _security_mcp_http)
app.mount("/mcp/audit", _audit_mcp_http)
app.mount("/mcp/resources", _resource_mcp_http)

# Serve compiled React frontend if present
frontend_dist = settings.FRONTEND_DIST_DIR
if frontend_dist.exists() and (frontend_dist / "index.html").exists():
    app.mount("/assets", StaticFiles(directory=str(frontend_dist / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        file_path = frontend_dist / full_path
        if file_path.exists() and file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(frontend_dist / "index.html")
else:
    @app.get("/")
    def root_info():
        return {
            "service": settings.PROJECT_NAME,
            "organization": settings.ORGANIZATION,
            "tagline": settings.TAGLINE,
            "version": settings.VERSION,
            "docs": "/docs",
            "environment": settings.ENVIRONMENT
        }
