# ControlPoint-AI — Figma Design Package

Every screen of ControlPoint-AI is exported as an individual, Figma-ready `1280×860` SVG artboard under `design/pages/` (plus the combined multi-frame artboard `controlpoint-ai-figma-screens.svg`).

## Individual Page Files (`design/pages/`)

1. `01-auth-signin.svg` — Admin Sign In (`AuthBarrier` + Sign-In Modal)
2. `02-overview-dark.svg` — Security Operations Overview (Dark Mode)
3. `03-overview-light.svg` — Security Operations Overview (Light Mode)
4. `04-audit-logs.svg` — Audit Logs & Expanded Cryptographic Proof
5. `05-ai-agents.svg` — AI Agent Identity Directory (`Rotate` / `Revoke` / `Register`)
6. `06-policies-inspector.svg` — Policies & Access (Master-Detail Policy Inspector)
7. `07-policies-matrix.svg` — Policies & Access (Tool Permission Matrix)
8. `08-security-playground.svg` — Security Engine Playground (Redaction Output & Proof)
9. `09-evaluation-suite.svg` — Evaluation & Benchmarking Suite (Tri-Baseline + 15 Scenarios)
10. `10-nlip-protocol.svg` — NLIP Protocol Adapter (`nlip-sdk 0.1.3`)
11. `11-design-system-tokens.svg` — Design System Tokens & Semantic Security Badges

## How to Host in Figma

1. Open a new or existing Figma Design file (`https://www.figma.com`).
2. Select all 11 `.svg` files in `design/pages/` and drag-and-drop them onto the Figma canvas.
3. Figma converts every frame, sidebar item, table, chart, and badge into **editable native vector layers and text nodes**.
4. Click **Share → Copy link** in Figma to get your hosted Figma URL.
