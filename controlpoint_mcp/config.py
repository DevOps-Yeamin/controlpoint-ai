"""
Environment-based configuration for reusable ControlPoint-AI MCP servers and clients.
"""
import os
from dataclasses import dataclass, field
from typing import List


def _split_csv(value: str) -> List[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass
class MCPConfig:
    """Configuration for ControlPoint-AI MCP servers and clients."""

    environment: str = field(
        default_factory=lambda: os.getenv("ENVIRONMENT", os.getenv("ENV", "development")).lower()
    )
    auth_token: str = field(
        default_factory=lambda: os.getenv("CONTROLPOINT_MCP_TOKEN", os.getenv("ADMIN_API_KEY", ""))
    )
    timeout_seconds: float = field(
        default_factory=lambda: float(os.getenv("CONTROLPOINT_MCP_TIMEOUT_SECONDS", "15.0"))
    )
    tool_allowlist: List[str] = field(
        default_factory=lambda: _split_csv(os.getenv("CONTROLPOINT_MCP_ALLOWLIST", ""))
    )
    tool_denylist: List[str] = field(
        default_factory=lambda: _split_csv(
            os.getenv("CONTROLPOINT_MCP_DENYLIST", "shell_exec,raw_sql,delete_database")
        )
    )
    require_remote_auth: bool = field(
        default_factory=lambda: os.getenv("CONTROLPOINT_MCP_REQUIRE_AUTH", "true").lower()
        in ("true", "1", "yes")
    )

    def validate(self) -> None:
        if self.timeout_seconds <= 0:
            raise ValueError("CONTROLPOINT_MCP_TIMEOUT_SECONDS must be positive.")
        if self.environment == "production" and self.require_remote_auth and not self.auth_token:
            raise ValueError("Production remote MCP servers require CONTROLPOINT_MCP_TOKEN or ADMIN_API_KEY.")


mcp_config = MCPConfig()
