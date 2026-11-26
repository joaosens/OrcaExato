"""Configuração de engine SQLModel, detecção de schema legado e sessão de banco."""

from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine

from app.config import settings


def _normalize_database_url(raw_url: str) -> str:
    """Normaliza prefixos postgres:// e postgresql:// para postgresql+psycopg://."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def build_engine(database_url: str) -> Engine:
    """Cria engine SQLAlchemy/SQLModel compatível com SQLite e PostgreSQL."""
    normalized_url = _normalize_database_url(database_url)
    if normalized_url.startswith("sqlite"):
        return create_engine(
            normalized_url,
            echo=False,
            connect_args={"check_same_thread": False},
        )
    return create_engine(
        normalized_url,
        echo=False,
        pool_pre_ping=True,
    )


engine = build_engine(settings.DATABASE_URL)


def _has_legacy_v01_schema(target_engine: Engine) -> bool:
    """Detecta se o banco já contém tabelas da v0.1 sem suporte multi-tenant/v0.2."""
    inspector = inspect(target_engine)
    table_names = set(inspector.get_table_names())
    if not table_names:
        return False

    if "material" in table_names:
        if "tenant" not in table_names or "quote_revision" not in table_names:
            return True
        mat_cols = {col["name"] for col in inspector.get_columns("material")}
        if "tenant_id" not in mat_cols or "sheet_width_mm" not in mat_cols:
            return True

    if "company_config" in table_names:
        cfg_cols = {col["name"] for col in inspector.get_columns("company_config")}
        if "tenant_id" not in cfg_cols or "pix_key" not in cfg_cols:
            return True

    if "quote" in table_names:
        quote_cols = {col["name"] for col in inspector.get_columns("quote")}
        if "tenant_id" not in quote_cols or "revision_number" not in quote_cols:
            return True

    if "tenant" in table_names:
        tenant_cols = {col["name"] for col in inspector.get_columns("tenant")}
        if "plan_tier" not in tenant_cols or "payment_webhook_event" not in table_names:
            return True

    return False


def _drop_all_existing_tables(target_engine: Engine) -> None:
    """Remove todas as tabelas existentes para recriação limpa do schema multi-tenant."""
    inspector = inspect(target_engine)
    existing_tables = inspector.get_table_names()
    if not existing_tables:
        return

    with target_engine.begin() as conn:
        if target_engine.dialect.name == "sqlite":
            conn.execute(text("PRAGMA foreign_keys = OFF"))
        for table_name in reversed(existing_tables):
            safe_name = table_name.replace('"', '""')
            if target_engine.dialect.name == "sqlite":
                conn.execute(text(f'DROP TABLE IF EXISTS "{safe_name}"'))
            else:
                conn.execute(text(f'DROP TABLE IF EXISTS "{safe_name}" CASCADE'))
        if target_engine.dialect.name == "sqlite":
            conn.execute(text("PRAGMA foreign_keys = ON"))


def create_db_and_tables(target_engine: Engine | None = None) -> None:
    """Garante criação de todas as tabelas registradas, migrando bancos v0.1 legados."""
    import app.models.entities  # noqa: F401

    eng = target_engine or engine
    if _has_legacy_v01_schema(eng):
        _drop_all_existing_tables(eng)
    SQLModel.metadata.create_all(eng)


def get_session() -> Generator[Session, None, None]:
    """Dependency FastAPI que fornece sessão transacional."""
    with Session(engine) as session:
        yield session
