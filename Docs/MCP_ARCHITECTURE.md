# ControlPoint-AI MCP Architecture

ControlPoint-AI implements the Model Context Protocol (MCP) using the official Python `mcp` SDK (`mcp>=2.0.0`, tested on `2.3.0`, protocol version `2025-11-25`) as an independent, reusable package (`controlpoint_mcp/`) integrated with ControlPoint-AI's deterministic Type-3 security engine.

## Architecture Diagram

```mermaid
flowchart LR
    Ext["External AI Project<br/>(examples/external_agent_project)"] -->|STDIO / Streamable HTTP| Client["ControlPointMCPClient<br/>(Allowlist, Denylist, Auth, Redaction, Audit)"]
    UI["ControlPoint-AI UI<br/>(MCP Governance View)"] -->|REST /api/mcp/*| Reg["MCPServerRegistry<br/>(backend/app/mcp_registry.py)"]
    Reg -->|Real MCP Handshake| Client

    Client -->|STDIO or /mcp/security/| S1["controlpoint-security-mcp<br/>(6 Security Tools)"]
    Client -->|STDIO or /mcp/audit/| S2["controlpoint-audit-mcp<br/>(5 Audit Tools)"]
    Client -->|STDIO or /mcp/resources/| S3["controlpoint-resource-mcp<br/>(4 Resources, 3 Prompts)"]

    S1 --> Engine["ControlPoint-AI Security Engine<br/>(IdentityValidator, RateLimiter, PolicyEngine, ResponseInspector, AuditLogger)"]
    S2 --> Engine
    S3 --> DB[("SQLite / SQLAlchemy<br/>Sanitized Read-Only Views")]
    Engine --> DB
```

## Endpoint & Capability Summary
- **Built MCP Servers**: 3 (`controlpoint-security-mcp`, `controlpoint-audit-mcp`, `controlpoint-resource-mcp`)
- **MCP Tools**: 11 (6 Security + 5 Audit & Monitoring)
- **MCP Resources**: 4 (`security://policies`, `security://permissions`, `security://agent-status`, `security://audit-summary`)
- **MCP Prompts**: 3 (`security_review`, `agent_permission_review`, `tool_call_risk_assessment`)
- **Transports**: STDIO (`stdio`) and Streamable HTTP (`streamable-http` mounted at `/mcp/security/`, `/mcp/audit/`, `/mcp/resources/`)
- **External Third-Party MCP Servers Used**: 0 (registry supports registering and discovering external STDIO/HTTP servers dynamically)
