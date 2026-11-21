"""Rotas CRUD de templates paramétricos e validação ao vivo de fórmulas AST."""

from __future__ import annotations

from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlmodel import Session, select

from app.db import get_session
from app.models.entities import BomRule, Material, ProductTemplate, User
from app.modules.auth.security import require_roles
from app.modules.formula_engine.ast_evaluator import (
    FormulaValidationError,
    evaluate_formula,
    validate_formula_syntax,
)
from app.schemas.api import (
    BomRuleOut,
    ProductTemplateCreate,
    ProductTemplateOut,
    SellerProductTemplateOut,
    ValidateFormulaRequest,
    ValidateFormulaResponse,
)

router = APIRouter(tags=["templates"])


def _serialize_template(
    template: ProductTemplate,
    rules_with_materials: list[tuple[BomRule, Material]],
) -> ProductTemplateOut:
    assert template.id is not None
    bom_out = [
        BomRuleOut(
            id=rule.id or 0,
            material_id=material.id or 0,
            material_code=material.code,
            material_name=material.name,
            unit_type=material.unit_type,
            unit_cost_cents=material.unit_cost_cents,
            quantity_formula=rule.quantity_formula,
            waste_bps=rule.waste_bps,
            round_up_unit=rule.round_up_unit,
        )
        for rule, material in rules_with_materials
    ]
    return ProductTemplateOut(
        id=template.id,
        tenant_id=template.tenant_id,
        name=template.name,
        niche=template.niche,
        description=template.description,
        allow_depth=template.allow_depth,
        min_width_mm=template.min_width_mm,
        max_width_mm=template.max_width_mm,
        min_height_mm=template.min_height_mm,
        max_height_mm=template.max_height_mm,
        bom_rules=bom_out,
    )


def _serialize_seller_template(
    template: ProductTemplate,
    rules_count: int,
) -> SellerProductTemplateOut:
    assert template.id is not None
    return SellerProductTemplateOut(
        id=template.id,
        name=template.name,
        niche=template.niche,
        description=template.description,
        allow_depth=template.allow_depth,
        min_width_mm=template.min_width_mm,
        max_width_mm=template.max_width_mm,
        min_height_mm=template.min_height_mm,
        max_height_mm=template.max_height_mm,
        rules_count=rules_count,
    )


def _format_milli_qty(milli: int, unit_type: str) -> str:
    whole = milli // 1000
    frac = abs(milli) % 1000
    suffix_map = {"M2": "m²", "ML": "m", "UN": "un", "HOUR": "h"}
    suffix = suffix_map.get(unit_type, unit_type)
    if unit_type == "UN" and frac == 0:
        return f"{whole} {suffix}"
    return f"{whole},{frac:03d} {suffix}"


@router.get(
    "/api/templates",
    responses={200: {"model": list[ProductTemplateOut] | list[SellerProductTemplateOut]}},
)
def list_templates(
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Lista templates do tenant (sem custos/BOM para o papel VENDEDOR)."""
    templates = list(
        session.exec(
            select(ProductTemplate)
            .where(ProductTemplate.tenant_id == current_user.tenant_id)
            .order_by(ProductTemplate.id)
        ).all()
    )
    if not templates:
        return JSONResponse(content=[])

    tpl_ids = [t.id for t in templates if t.id is not None]
    materials = {
        m.id: m
        for m in session.exec(
            select(Material).where(Material.tenant_id == current_user.tenant_id)
        ).all()
        if m.id is not None
    }
    rules = list(
        session.exec(
            select(BomRule)
            .where(BomRule.template_id.in_(tpl_ids))  # type: ignore[attr-defined]
            .order_by(BomRule.id)
        ).all()
    )

    rules_by_tpl: dict[int, list[tuple[BomRule, Material]]] = {}
    for rule in rules:
        material = materials.get(rule.material_id)
        if material is not None:
            rules_by_tpl.setdefault(rule.template_id, []).append((rule, material))

    if current_user.role == "VENDEDOR":
        seller_out = [
            _serialize_seller_template(tpl, len(rules_by_tpl.get(tpl.id or 0, [])))
            for tpl in templates
        ]
        return JSONResponse(content=jsonable_encoder(seller_out))

    admin_out = [
        _serialize_template(tpl, rules_by_tpl.get(tpl.id or 0, []))
        for tpl in templates
    ]
    return JSONResponse(content=jsonable_encoder(admin_out))


@router.post(
    "/api/templates",
    response_model=ProductTemplateOut,
    status_code=status.HTTP_201_CREATED,
)
def create_template(
    payload: ProductTemplateCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    session: Session = Depends(get_session),
) -> ProductTemplateOut:
    """Cria novo template paramétrico para o tenant validando segurança AST."""
    if payload.min_width_mm > payload.max_width_mm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Largura mínima não pode ser maior que largura máxima.",
        )
    if payload.min_height_mm > payload.max_height_mm:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Altura mínima não pode ser maior que altura máxima.",
        )

    material_ids = {rule.material_id for rule in payload.bom_rules}
    materials_list = list(
        session.exec(
            select(Material).where(
                Material.id.in_(material_ids),  # type: ignore[attr-defined]
                Material.tenant_id == current_user.tenant_id,
            )
        ).all()
    )
    materials_map = {m.id: m for m in materials_list if m.id is not None}

    missing_ids = sorted(mid for mid in material_ids if mid not in materials_map)
    if missing_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Insumos não encontrados neste tenant: {missing_ids}",
        )

    sample_context = {
        "largura_mm": payload.min_width_mm,
        "altura_mm": payload.min_height_mm,
        "profundidade_mm": 500 if payload.allow_depth else 0,
        "quantidade": 1,
    }
    for idx, rule_in in enumerate(payload.bom_rules, start=1):
        try:
            validate_formula_syntax(rule_in.quantity_formula)
            evaluate_formula(
                rule_in.quantity_formula,
                sample_context,
                require_positive=True,
            )
        except FormulaValidationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Regra #{idx} possui fórmula inválida: {exc}",
            ) from exc

    template = ProductTemplate(
        tenant_id=current_user.tenant_id,
        name=payload.name.strip(),
        niche=payload.niche,
        description=payload.description.strip(),
        allow_depth=payload.allow_depth,
        min_width_mm=payload.min_width_mm,
        max_width_mm=payload.max_width_mm,
        min_height_mm=payload.min_height_mm,
        max_height_mm=payload.max_height_mm,
    )
    session.add(template)
    session.flush()
    assert template.id is not None

    created_pairs: list[tuple[BomRule, Material]] = []
    for rule_in in payload.bom_rules:
        rule = BomRule(
            template_id=template.id,
            material_id=rule_in.material_id,
            quantity_formula=rule_in.quantity_formula.strip(),
            waste_bps=rule_in.waste_bps,
            round_up_unit=rule_in.round_up_unit,
        )
        session.add(rule)
        created_pairs.append((rule, materials_map[rule_in.material_id]))

    session.commit()
    session.refresh(template)
    for rule, _ in created_pairs:
        session.refresh(rule)

    return _serialize_template(template, created_pairs)


@router.post("/api/templates/validate-formula", response_model=ValidateFormulaResponse)
def validate_formula_endpoint(
    payload: ValidateFormulaRequest,
    _current_user: User = Depends(require_roles("ADMIN")),
) -> ValidateFormulaResponse:
    """Testa uma fórmula AST ao vivo com medidas de exemplo (somente ADMIN)."""
    context = {
        "largura_mm": payload.largura_mm,
        "altura_mm": payload.altura_mm,
        "profundidade_mm": payload.profundidade_mm,
        "quantidade": payload.quantidade,
    }
    try:
        net_qty = evaluate_formula(
            payload.quantity_formula,
            context,
            require_positive=True,
        )
    except FormulaValidationError as exc:
        return ValidateFormulaResponse(valid=False, error=str(exc))

    gross_qty = net_qty * (Decimal(1) + Decimal(payload.waste_bps) / Decimal(10000))
    if payload.unit_type == "UN" and payload.round_up_unit:
        gross_qty = gross_qty.to_integral_value(rounding=ROUND_CEILING)

    net_milli = int((net_qty * Decimal(1000)).to_integral_value(rounding=ROUND_HALF_UP))
    gross_milli = int(
        (gross_qty * Decimal(1000)).to_integral_value(rounding=ROUND_HALF_UP)
    )

    return ValidateFormulaResponse(
        valid=True,
        net_qty_milli=net_milli,
        gross_qty_milli=gross_milli,
        net_qty_formatted=_format_milli_qty(net_milli, payload.unit_type),
        gross_qty_formatted=_format_milli_qty(gross_milli, payload.unit_type),
        error=None,
    )
