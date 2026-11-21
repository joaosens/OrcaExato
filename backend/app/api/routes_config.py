"""Rotas de configuração financeira/Pix da empresa e seed multi-tenant (ADMIN)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.config import settings
from app.db import get_session
from app.models.entities import CompanyConfig, User
from app.modules.auth.security import require_roles
from app.schemas.api import CompanyConfigOut, CompanyConfigUpdate, SeedResponse
from app.seed import seed_database

router = APIRouter(tags=["config"])


@router.get("/api/config", response_model=CompanyConfigOut)
def get_company_config(
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> CompanyConfig:
    """Retorna os parâmetros financeiros e Pix do tenant do administrador."""
    config = session.exec(
        select(CompanyConfig).where(CompanyConfig.tenant_id == current_user.tenant_id)
    ).first()
    if config is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Configuração da empresa não encontrada.",
        )
    return config


@router.put("/api/config", response_model=CompanyConfigOut)
def update_company_config(
    payload: CompanyConfigUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> CompanyConfig:
    """Atualiza parâmetros tributários, comissão, travas de margem e Pix do tenant."""
    if payload.min_margin_bps > payload.target_margin_bps:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A margem mínima travada não pode exceder a margem líquida alvo.",
        )
    total_deduction = (
        payload.tax_bps + payload.commission_bps + payload.target_margin_bps
    )
    if total_deduction >= settings.MAX_TOTAL_DEDUCTION_BPS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "A soma de imposto + comissão + margem alvo deve ser menor que "
                f"{settings.MAX_TOTAL_DEDUCTION_BPS / 100:.2f}% ({settings.MAX_TOTAL_DEDUCTION_BPS} bps)."
            ),
        )

    config = session.exec(
        select(CompanyConfig).where(CompanyConfig.tenant_id == current_user.tenant_id)
    ).first()
    if config is None:
        config = CompanyConfig(
            tenant_id=current_user.tenant_id,
            company_name=payload.company_name.strip(),
            cnpj=payload.cnpj.strip(),
            phone_whatsapp=payload.phone_whatsapp.strip(),
            tax_bps=payload.tax_bps,
            commission_bps=payload.commission_bps,
            target_margin_bps=payload.target_margin_bps,
            min_margin_bps=payload.min_margin_bps,
            quote_validity_days=payload.quote_validity_days,
            pix_key=payload.pix_key.strip(),
            pix_merchant_name=payload.pix_merchant_name.strip(),
            pix_merchant_city=payload.pix_merchant_city.strip()
            or settings.DEFAULT_PIX_MERCHANT_CITY,
            down_payment_bps=payload.down_payment_bps,
        )
        session.add(config)
    else:
        config.company_name = payload.company_name.strip()
        config.cnpj = payload.cnpj.strip()
        config.phone_whatsapp = payload.phone_whatsapp.strip()
        config.tax_bps = payload.tax_bps
        config.commission_bps = payload.commission_bps
        config.target_margin_bps = payload.target_margin_bps
        config.min_margin_bps = payload.min_margin_bps
        config.quote_validity_days = payload.quote_validity_days
        config.pix_key = payload.pix_key.strip()
        config.pix_merchant_name = payload.pix_merchant_name.strip()
        config.pix_merchant_city = (
            payload.pix_merchant_city.strip() or settings.DEFAULT_PIX_MERCHANT_CITY
        )
        config.down_payment_bps = payload.down_payment_bps

    session.commit()
    session.refresh(config)
    return config


@router.post("/api/demo/seed", response_model=SeedResponse)
def run_demo_seed(
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> SeedResponse:
    """Popula dados realistas de demonstração de forma idempotente (bloqueado em produção)."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seed de demonstração desabilitado em produção.",
        )
    result = seed_database(session, tenant_id=current_user.tenant_id)
    return SeedResponse(**result)
