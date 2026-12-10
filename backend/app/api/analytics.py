"""
ControlPoint-AI Security Analytics API Router.

All endpoints enforce administrative authentication (verify_admin_access),
validate date-range and granularity parameters with Pydantic/FastAPI, and
return real database/MCP/Pytest-derived telemetry without fabricating data.
"""
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.analytics_service import (
    Granularity,
    RangePreset,
    get_agent_activity_analytics,
    get_mcp_status_analytics,
    get_policy_violations_analytics,
    get_security_decisions_analytics,
    get_security_tests_analytics,
    import_junit_xml_results,
)
from backend.app.core.auth import verify_admin_access
from backend.app.database import get_db

router = APIRouter(prefix="/analytics", tags=["Security Analytics"])


class JUnitImportRequest(BaseModel):
    xml_content: str = Field(..., min_length=10, max_length=2_000_000, description="Pytest JUnit XML report content")
    suite_name: str = Field(default="pytest", min_length=1, max_length=128)


@router.get("/security-decisions")
def analytics_security_decisions(
    range_preset: RangePreset = Query(default="7d", alias="range"),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Return ALLOW, DENY, REDACT, and THROTTLE decision counts and percentages."""
    try:
        return get_security_decisions_analytics(
            db, range_preset=range_preset, start_date=start_date, end_date=end_date
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/agent-activity")
def analytics_agent_activity(
    range_preset: RangePreset = Query(default="7d", alias="range"),
    granularity: Optional[Granularity] = Query(default=None),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Return hourly or daily time-series of agent requests and decisions."""
    try:
        return get_agent_activity_analytics(
            db,
            range_preset=range_preset,
            start_date=start_date,
            end_date=end_date,
            granularity=granularity,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/policy-violations")
def analytics_policy_violations(
    range_preset: RangePreset = Query(default="7d", alias="range"),
    granularity: Optional[Granularity] = Query(default=None),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Return classified policy violation trends, categories, and top violated policies."""
    try:
        return get_policy_violations_analytics(
            db,
            range_preset=range_preset,
            start_date=start_date,
            end_date=end_date,
            granularity=granularity,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/mcp-status")
async def analytics_mcp_status(
    probe: bool = Query(default=False, description="Run live MCP STDIO health probes and measure latency"),
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Return live health status for the 3 ControlPoint MCP servers."""
    return await get_mcp_status_analytics(db, probe=probe)


@router.get("/security-tests")
def analytics_security_tests(
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Return latest real Pytest execution summary or unavailable status."""
    return get_security_tests_analytics(db)


@router.post("/security-tests/import-junit")
def analytics_import_junit(
    payload: JUnitImportRequest,
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Admin-only: Parse and persist a Pytest JUnit XML report."""
    try:
        record = import_junit_xml_results(
            db,
            xml_content=payload.xml_content,
            suite_name=payload.suite_name,
        )
        return {
            "id": record.id,
            "suite_name": record.suite_name,
            "run_source": record.run_source,
            "status": record.status,
            "passed": record.passed,
            "failed": record.failed,
            "skipped": record.skipped,
            "errors": record.errors,
            "total": record.total,
            "duration_seconds": record.duration_seconds,
            "last_executed_at": record.executed_at.isoformat() if record.executed_at else None,
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid JUnit XML: {str(exc)}")


@router.get("/overview")
async def analytics_overview(
    range_preset: RangePreset = Query(default="7d", alias="range"),
    granularity: Optional[Granularity] = Query(default=None),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    probe_mcp: bool = Query(default=False),
    db: Session = Depends(get_db),
    admin: str = Depends(verify_admin_access),
):
    """Unified Security Analytics endpoint returning all five datasets."""
    try:
        decisions = get_security_decisions_analytics(
            db, range_preset=range_preset, start_date=start_date, end_date=end_date
        )
        activity = get_agent_activity_analytics(
            db,
            range_preset=range_preset,
            start_date=start_date,
            end_date=end_date,
            granularity=granularity,
        )
        violations = get_policy_violations_analytics(
            db,
            range_preset=range_preset,
            start_date=start_date,
            end_date=end_date,
            granularity=granularity,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    mcp_status = await get_mcp_status_analytics(db, probe=probe_mcp)
    security_tests = get_security_tests_analytics(db)

    return {
        "range": range_preset,
        "granularity": activity["granularity"],
        "decisions": decisions,
        "agent_activity": activity,
        "policy_violations": violations,
        "mcp_status": mcp_status,
        "security_tests": security_tests,
    }
