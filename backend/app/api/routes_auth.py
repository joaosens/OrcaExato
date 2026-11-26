"""Rotas de autenticação JWT e troca rápida de perfil demo multi-tenant."""

from __future__ import annotations

import re
import secrets
import unicodedata

from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlmodel import Session, select

from app.config import settings
from app.db import get_session
from app.models.entities import Tenant, User
from app.modules.auth.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.schemas.api import (
    AuthMeResponse,
    AuthTokenResponse,
    DemoLoginRequest,
    LoginRequest,
    RegisterWorkspaceRequest,
    TenantOut,
    UserOut,
)
from app.seed import provision_starter_catalog_for_tenant

router = APIRouter(tags=["auth"])


def _tenant_out(tenant: Tenant) -> TenantOut:
    assert tenant.id is not None
    return TenantOut(
        id=tenant.id,
        slug=tenant.slug,
        name=tenant.name,
        active=tenant.active,
        plan_tier=tenant.plan_tier,
        subscription_status=tenant.subscription_status,
        upgrade_price_cents=settings.PRO_PLAN_PRICE_CENTS,
    )


def _build_token_response(user: User, tenant: Tenant) -> AuthTokenResponse:
    assert user.id is not None
    access_token = create_access_token(
        {
            "sub": str(user.id),
            "tenant_id": user.tenant_id,
            "role": user.role,
            "email": user.email,
        }
    )
    return AuthTokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserOut.model_validate(user),
        tenant=_tenant_out(tenant),
    )


def _slugify_company(raw: str) -> str:
    ascii_text = (
        unicodedata.normalize("NFKD", raw)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
    )
    cleaned = re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-")
    return (cleaned[:48] or "workspace").strip("-") or "workspace"


@router.post(
    "/api/auth/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_workspace(
    payload: RegisterWorkspaceRequest,
    session: Session = Depends(get_session),
) -> AuthTokenResponse:
    """Cria novo Tenant (Workspace), usuário ADMIN e catálogo paramétrico inicial."""
    normalized_email = payload.email.strip().lower()
    existing_user = session.exec(
        select(User).where(User.email == normalized_email)
    ).first()
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe uma conta cadastrada com este e-mail corporativo.",
        )

    base_slug = _slugify_company(payload.workspace_slug or payload.company_name)
    slug = base_slug
    existing_tenant = session.exec(select(Tenant).where(Tenant.slug == slug)).first()
    if existing_tenant is not None:
        slug = f"{base_slug[:40]}-{secrets.token_hex(3)}"

    tenant = Tenant(
        slug=slug,
        name=payload.company_name.strip(),
        active=True,
        plan_tier="FREE",
        subscription_status="TRIAL_FREE",
    )
    session.add(tenant)
    session.flush()
    assert tenant.id is not None

    user = User(
        tenant_id=tenant.id,
        email=normalized_email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="ADMIN",
        active=True,
    )
    session.add(user)
    session.flush()

    provision_starter_catalog_for_tenant(
        session,
        tenant=tenant,
        cnpj=payload.cnpj.strip(),
        phone_whatsapp=payload.phone_whatsapp.strip(),
        niche=payload.niche,
    )
    session.commit()
    session.refresh(user)
    session.refresh(tenant)
    return _build_token_response(user, tenant)


@router.post("/api/auth/login", response_model=AuthTokenResponse)
def login(
    payload: LoginRequest,
    session: Session = Depends(get_session),
) -> AuthTokenResponse:
    """Autentica usuário por e-mail e senha retornando JWT HS256."""
    normalized_email = payload.email.strip().lower()
    user = session.exec(
        select(User).where(User.email == normalized_email)
    ).first()
    if (
        user is None
        or not user.active
        or not verify_password(payload.password, user.password_hash)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )

    tenant = session.get(Tenant, user.tenant_id)
    if tenant is None or not tenant.active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Organização inativa ou não encontrada.",
        )

    return _build_token_response(user, tenant)


@router.post("/api/auth/demo-login", response_model=AuthTokenResponse)
def demo_login(
    payload: DemoLoginRequest = Body(default_factory=DemoLoginRequest),
    session: Session = Depends(get_session),
) -> AuthTokenResponse:
    """Autenticação rápida de demonstração por papel e slug do tenant (bloqueada em produção)."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Login de demonstração desabilitado em produção.",
        )
    slug = payload.tenant_slug.strip().lower()
    tenant = session.exec(select(Tenant).where(Tenant.slug == slug)).first()
    if tenant is None or not tenant.active or tenant.id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tenant '{slug}' não encontrado.",
        )

    user = session.exec(
        select(User).where(
            User.tenant_id == tenant.id,
            User.role == payload.role,
            User.active == True,  # noqa: E712
        )
    ).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Usuário demo '{payload.role}' não encontrado para '{slug}'.",
        )

    if payload.reset_to_free:
        tenant.plan_tier = "FREE"
        tenant.subscription_status = "TRIAL_FREE"
        tenant.billing_provider = None
        tenant.external_payment_ref = None
        tenant.unlocked_at = None
        session.add(tenant)
        session.commit()
        session.refresh(tenant)

    return _build_token_response(user, tenant)


@router.get("/api/auth/me", response_model=AuthMeResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> AuthMeResponse:
    """Retorna usuário e tenant autenticados no JWT atual."""
    tenant = session.get(Tenant, current_user.tenant_id)
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tenant não encontrado.",
        )
    return AuthMeResponse(
        user=UserOut.model_validate(current_user),
        tenant=_tenant_out(tenant),
    )
