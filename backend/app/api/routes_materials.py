"""Rotas CRUD do catálogo de insumos isolado por tenant (somente ADMIN)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.models.entities import Material, User, utc_now
from app.modules.auth.security import require_roles
from app.schemas.api import MaterialCreate, MaterialOut, MaterialUpdate

router = APIRouter(tags=["materials"])


@router.get("/api/materials", response_model=list[MaterialOut])
def list_materials(
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> list[Material]:
    """Lista os insumos do tenant atual ordenados por categoria e código."""
    stmt = (
        select(Material)
        .where(Material.tenant_id == current_user.tenant_id)
        .order_by(Material.category, Material.code)
    )
    return list(session.exec(stmt).all())


@router.post(
    "/api/materials",
    response_model=MaterialOut,
    status_code=status.HTTP_201_CREATED,
)
def create_material(
    payload: MaterialCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> Material:
    """Cadastra novo insumo no catálogo do tenant atual."""
    normalized_code = payload.code.strip().upper()
    existing = session.exec(
        select(Material).where(
            Material.tenant_id == current_user.tenant_id,
            Material.code == normalized_code,
        )
    ).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Já existe um insumo cadastrado com o código '{normalized_code}'.",
        )

    material = Material(
        tenant_id=current_user.tenant_id,
        code=normalized_code,
        name=payload.name.strip(),
        category=payload.category,
        unit_type=payload.unit_type,
        unit_cost_cents=payload.unit_cost_cents,
        sheet_width_mm=payload.sheet_width_mm,
        sheet_height_mm=payload.sheet_height_mm,
        active=payload.active,
        updated_at=utc_now(),
    )
    session.add(material)
    session.commit()
    session.refresh(material)
    return material


@router.patch("/api/materials/{material_id}", response_model=MaterialOut)
def update_material(
    material_id: int,
    payload: MaterialUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> Material:
    """Atualiza custo unitário, dimensões de chapa ou dados cadastrais do insumo do tenant."""
    material = session.exec(
        select(Material).where(
            Material.id == material_id,
            Material.tenant_id == current_user.tenant_id,
        )
    ).first()
    if material is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Insumo não encontrado.",
        )

    if payload.name is not None:
        material.name = payload.name.strip()
    if payload.category is not None:
        material.category = payload.category
    if payload.unit_type is not None:
        material.unit_type = payload.unit_type
    if payload.unit_cost_cents is not None:
        material.unit_cost_cents = payload.unit_cost_cents
    if payload.sheet_width_mm is not None:
        material.sheet_width_mm = payload.sheet_width_mm
    if payload.sheet_height_mm is not None:
        material.sheet_height_mm = payload.sheet_height_mm
    if payload.active is not None:
        material.active = payload.active

    material.updated_at = utc_now()
    session.commit()
    session.refresh(material)
    return material
