"""
Shared database and ControlPoint-AI security engine integration helpers for MCP servers.
Ensures DB initialization and safe, fail-closed access to ControlPoint-AI's security layer.
"""
from contextlib import contextmanager
from typing import Generator
from sqlalchemy.orm import Session

from backend.app.database import Base, SessionLocal, engine
from backend.app.engine.seed import seed_database


def ensure_database_ready() -> None:
    """Ensure tables exist and default seed data is present for standalone STDIO runs."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()


@contextmanager
def get_db_session() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy session for MCP tool/resource handlers."""
    ensure_database_ready()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
