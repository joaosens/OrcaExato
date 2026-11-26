"""Entrypoint FastAPI da aplicação multi-tenant OrcaExato."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session

from app.api.routes_auth import router as auth_router
from app.api.routes_billing import router as billing_router
from app.api.routes_config import router as config_router
from app.api.routes_materials import router as materials_router
from app.api.routes_public import router as public_router
from app.api.routes_quotes import router as quotes_router
from app.api.routes_templates import router as templates_router
from app.api.routes_workshop import router as workshop_router
from app.config import settings
from app.db import create_db_and_tables, engine
from app.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Inicializa esquema do banco (migrando v0.1 legado) e popula seed apenas fora de produção."""
    create_db_and_tables(engine)
    if settings.AUTO_SEED_ON_STARTUP and not settings.is_production:
        with Session(engine) as session:
            seed_database(session)
    yield


app = FastAPI(
    title="OrcaExato API",
    version="0.2.0",
    description="Motor Determinístico CPQ Multi-Tenant, RBAC, Plano de Corte 2D e Pix",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(billing_router)
app.include_router(config_router)
app.include_router(materials_router)
app.include_router(templates_router)
app.include_router(quotes_router)
app.include_router(workshop_router)
app.include_router(public_router)


@app.get("/health", include_in_schema=False)
@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Healthcheck simples da API."""
    return {"status": "ok"}
