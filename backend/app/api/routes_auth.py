"""Rotas de autenticação JWT e troca rápida de perfil demo multi-tenant."""

from __future__ import annotations

from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.models.entities import Tenant, User
from app.modules.auth.security import (
    create_access_token,
    get_current_user,
    verify_password,
)
from app.schemas.api import (
    AuthMeResponse,
    AuthTokenResponse,
    DemoLoginRequest,
    LoginRequest,
    TenantOut,
    UserOut,
)

router = APIRouter(tags=["auth"])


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
        tenant=TenantOut.model_validate(tenant),
    )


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
    """Autenticação rápida de demonstração por papel e slug do tenant."""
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
        tenant=TenantOut.model_validate(tenant),
    )
