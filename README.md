# OrcaExato CPQ Engine

## Overview
OrcaExato is a deterministic **Configure‑Price‑Quote (CPQ)** platform tailored for custom‑manufacturing businesses (furniture, glass, metalwork). It calculates material consumption, applies loss factors, enforces a *margin guard* to prevent under‑pricing, generates 2D guillotine cutting plans, and creates a ready‑to‑pay proposal PDF with Pix payment integration.

## Tech Stack
- **Backend**: FastAPI (Python 3.12), SQLModel, PostgreSQL (fallback SQLite), Pydantic Settings
- **Frontend**: Next.js 14 (React 18), Tailwind CSS, TypeScript
- **Containerisation**: Docker Compose (development & production), Caddy for TLS termination
- **Payments**: MercadoPago (Pix) webhook integration
- **Testing**: Pytest (unit & e2e), TestClient, coverage
- **Security**: JWT auth, strict AST‑based formula evaluator (no eval), environment‑driven configuration

## Architecture & Core Features
- **Multi‑tenant design** – each tenant (company) isolated by `Tenant` entity; RBAC roles (ADMIN, USER, DEMO).
- **Financial precision** – all monetary values stored as integer cents; dimensions in integer millimetres; percentages in basis points. No floating‑point arithmetic.
- **Parametric formula engine** – safe AST evaluator supports `+ - * / %`, unary ops and whitelisted functions (`ceil`, `floor`, `min`, `max`, `round`).
- **Margin Guard** – `enforce_margin_guard` validates that the net margin never falls below the configured minimum before a quote is persisted.
- **BOM & 2D Cutting** – `BomRule` defines material, unit cost, waste BPS and rounding; `simulate_quote_preview` returns a full BOM and a SVG/PNG cutting plan.
- **Seeding & Demo mode** – automatic seed of two demo tenants with pre‑populated users, materials and templates when `AUTO_SEED_ON_STARTUP` is true and environment is not production.
- **API versioning** – `/api/v1/...` endpoints for auth, quotes, materials, configuration, billing and public approval links.
- **CI/CD ready** – environment variables defined in `.env.prod` follow Sens Labs contract; Docker images built reproducibly.

## Quick Setup (Development)
1. **Clone repo**
   ```bash
   git clone https://github.com/senslabs/OrcaExato.git && cd OrcaExato
   ```
2. **Start containers**
   ```bash
   docker compose up -d --build
   ```
   - Backend runs on `http://localhost:8000`
   - Frontend runs on `http://localhost:3000`
3. **Create a demo user** (already seeded). Obtain a JWT via:
   ```bash
   curl -X POST http://localhost:8000/api/auth/demo-login \
        -H "Content-Type: application/json" \
        -d '{"role":"ADMIN","tenant_slug":"atelier-metais"}'
   ```
4. **Run tests**
   ```bash
   cd backend && pytest -q
   ```
5. **Build production images**
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
   Ensure the required `.env.prod` variables are present.

## Extending the Engine
- Add new environment variables in `backend/app/config.py` following the Sens Labs contract.
- Register additional whitelisted functions in `app/modules/formula_engine/ast_evaluator.py`.
- Extend `BomRule` or create new `TemplatePricingInput` subclasses for custom pricing logic.
- Update the Tailwind configuration in `frontend/tailwind.config.{js,ts}` for UI branding.

---
For detailed API specs, see the OpenAPI docs at `/docs` after the server starts.
