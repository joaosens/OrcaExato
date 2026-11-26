"""Rotas de simulação instantânea, criação, revisões, consulta e PDFs de orçamentos."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlmodel import Session, select

from app.api.routes_billing import ensure_pro_plan_for_tenant
from app.db import get_session
from app.models.entities import (
    BomRule,
    CompanyConfig,
    Material,
    ProductTemplate,
    Quote,
    QuoteItem,
    QuoteItemCost,
    QuoteRevision,
    User,
    utc_now,
)
from app.modules.auth.security import require_roles
from app.modules.pdf_generator.builder import (
    generate_client_proposal_pdf,
    generate_workshop_bom_pdf,
)
from app.modules.pricing_engine.calculator import (
    BPS_BASE,
    BomRuleInput,
    CompanyPricingParams,
    MarginGuardViolationError,
    PricingValidationError,
    QuoteItemInput,
    QuoteSimulationResult,
    TemplatePricingInput,
    _ceil_div,
    compute_margin_health,
    enforce_margin_guard,
    simulate_quote_preview,
)
from app.schemas.api import (
    BomLineOut,
    DashboardMetricsOut,
    MarginHealth,
    QuoteCreateRequest,
    QuoteDetailOut,
    QuoteItemCreate,
    QuoteItemOut,
    QuoteListResponse,
    QuoteRevisionCreateRequest,
    QuoteRevisionItemSnapshotOut,
    QuoteRevisionOut,
    QuoteSimulateRequest,
    QuoteSimulationResponse,
    QuoteStatusUpdate,
    QuoteSummaryOut,
    SellerDashboardMetricsOut,
    SellerQuoteDetailOut,
    SellerQuoteItemOut,
    SellerQuoteListResponse,
    SellerQuoteRevisionItemOut,
    SellerQuoteRevisionOut,
    SellerQuoteSimulateOut,
    SellerQuoteSummaryOut,
    SellerSimulatedQuoteItemOut,
    SimulatedQuoteItemOut,
)

router = APIRouter(tags=["quotes"])


def _get_company_config(session: Session, tenant_id: int) -> CompanyConfig:
    config = session.exec(
        select(CompanyConfig).where(CompanyConfig.tenant_id == tenant_id)
    ).first()
    if config is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Configuração da empresa não encontrada para este tenant.",
        )
    return config


def build_company_params(config: CompanyConfig) -> CompanyPricingParams:
    return CompanyPricingParams(
        tax_bps=config.tax_bps,
        commission_bps=config.commission_bps,
        target_margin_bps=config.target_margin_bps,
        min_margin_bps=config.min_margin_bps,
    )


def load_template_pricing_map(
    session: Session,
    template_ids: set[int],
    tenant_id: int,
) -> dict[int, TemplatePricingInput]:
    """Carrega templates, regras de BOM e materiais do tenant atual."""
    templates = list(
        session.exec(
            select(ProductTemplate).where(
                ProductTemplate.id.in_(template_ids),  # type: ignore[attr-defined]
                ProductTemplate.tenant_id == tenant_id,
            )
        ).all()
    )
    tpl_map = {t.id: t for t in templates if t.id is not None}
    missing = sorted(tid for tid in template_ids if tid not in tpl_map)
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Templates não encontrados neste tenant: {missing}",
        )

    rules = list(
        session.exec(
            select(BomRule)
            .where(BomRule.template_id.in_(template_ids))  # type: ignore[attr-defined]
            .order_by(BomRule.id)
        ).all()
    )
    material_ids = {r.material_id for r in rules}
    materials = list(
        session.exec(
            select(Material).where(
                Material.id.in_(material_ids),  # type: ignore[attr-defined]
                Material.tenant_id == tenant_id,
            )
        ).all()
    )
    mat_map = {m.id: m for m in materials if m.id is not None}

    rules_by_tpl: dict[int, list[BomRuleInput]] = {}
    for rule in rules:
        material = mat_map.get(rule.material_id)
        if material is None or material.id is None:
            continue
        rules_by_tpl.setdefault(rule.template_id, []).append(
            BomRuleInput(
                material_id=material.id,
                material_code=material.code,
                material_name=material.name,
                unit_type=material.unit_type,
                unit_cost_cents=material.unit_cost_cents,
                quantity_formula=rule.quantity_formula,
                waste_bps=rule.waste_bps,
                round_up_unit=rule.round_up_unit,
            )
        )

    result: dict[int, TemplatePricingInput] = {}
    for tid, tpl in tpl_map.items():
        result[tid] = TemplatePricingInput(
            template_id=tid,
            template_name=tpl.name,
            allow_depth=tpl.allow_depth,
            min_width_mm=tpl.min_width_mm,
            max_width_mm=tpl.max_width_mm,
            min_height_mm=tpl.min_height_mm,
            max_height_mm=tpl.max_height_mm,
            bom_rules=tuple(rules_by_tpl.get(tid, [])),
        )
    return result


def _run_simulation_from_db(
    session: Session,
    tenant_id: int,
    items_in: list[QuoteItemCreate],
    discount_cents: int,
) -> tuple[CompanyConfig, QuoteSimulationResult]:
    config = _get_company_config(session, tenant_id)
    template_ids = {item.template_id for item in items_in}
    templates_map = load_template_pricing_map(session, template_ids, tenant_id)

    domain_items = [
        QuoteItemInput(
            template=templates_map[item.template_id],
            item_label=item.item_label.strip(),
            width_mm=item.width_mm,
            height_mm=item.height_mm,
            depth_mm=item.depth_mm,
            quantity=item.quantity,
        )
        for item in items_in
    ]

    try:
        simulation = simulate_quote_preview(
            company=build_company_params(config),
            items=domain_items,
            discount_cents=discount_cents,
        )
    except PricingValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    return config, simulation


def _next_quote_number(session: Session, tenant_id: int, created_at: datetime) -> str:
    prefix = f"ORC-{created_at.year}-"
    existing_numbers = list(
        session.exec(
            select(Quote.quote_number).where(Quote.tenant_id == tenant_id)
        ).all()
    )
    pattern = re.compile(rf"^{re.escape(prefix)}(\d+)$")
    max_seq = 0
    for q_num in existing_numbers:
        match = pattern.match(q_num)
        if match:
            max_seq = max(max_seq, int(match.group(1)))
    next_seq = max(max_seq + 1, len(existing_numbers) + 1)
    existing_set = set(existing_numbers)
    while f"{prefix}{next_seq:04d}" in existing_set:
        next_seq += 1
    return f"{prefix}{next_seq:04d}"


def build_items_snapshot_json(simulation: QuoteSimulationResult) -> str:
    """Serializa snapshot completo dos itens + BOM congelada para QuoteRevision."""
    payload = [
        {
            "template_id": item.template_id,
            "template_name": item.template_name,
            "item_label": item.item_label,
            "width_mm": item.width_mm,
            "height_mm": item.height_mm,
            "depth_mm": item.depth_mm,
            "quantity": item.quantity,
            "unit_direct_cost_cents": item.unit_direct_cost_cents,
            "unit_suggested_price_cents": item.unit_suggested_price_cents,
            "line_total_suggested_cents": item.line_total_suggested_cents,
            "costs": [
                {
                    "material_code": b.material_code,
                    "material_name": b.material_name,
                    "unit_type": b.unit_type,
                    "net_qty_milli": b.net_qty_milli,
                    "gross_qty_milli": b.gross_qty_milli,
                    "unit_cost_snapshot_cents": b.unit_cost_snapshot_cents,
                    "total_cost_cents": b.total_cost_cents,
                }
                for b in item.bom_lines
            ],
        }
        for item in simulation.items
    ]
    return json.dumps(payload, ensure_ascii=False)


def _insert_quote_items_and_costs(
    session: Session,
    quote_id: int,
    simulation: QuoteSimulationResult,
) -> None:
    for calc_item in simulation.items:
        q_item = QuoteItem(
            quote_id=quote_id,
            template_id=calc_item.template_id,
            item_label=calc_item.item_label,
            width_mm=calc_item.width_mm,
            height_mm=calc_item.height_mm,
            depth_mm=calc_item.depth_mm,
            quantity=calc_item.quantity,
            unit_direct_cost_cents=calc_item.unit_direct_cost_cents,
            unit_suggested_price_cents=calc_item.unit_suggested_price_cents,
            line_total_suggested_cents=calc_item.line_total_suggested_cents,
        )
        session.add(q_item)
        session.flush()
        assert q_item.id is not None

        for bom_line in calc_item.bom_lines:
            cost_row = QuoteItemCost(
                quote_item_id=q_item.id,
                material_code=bom_line.material_code,
                material_name=bom_line.material_name,
                unit_type=bom_line.unit_type,
                net_qty_milli=bom_line.net_qty_milli,
                gross_qty_milli=bom_line.gross_qty_milli,
                unit_cost_snapshot_cents=bom_line.unit_cost_snapshot_cents,
                total_cost_cents=bom_line.total_cost_cents,
            )
            session.add(cost_row)


def persist_quote_from_simulation(
    session: Session,
    *,
    tenant_id: int,
    customer_name: str,
    customer_phone: str,
    customer_document: str | None,
    notes: str,
    status_value: str,
    validity_days: int,
    simulation: QuoteSimulationResult,
    quote_number: str | None = None,
    created_at: datetime | None = None,
    approved_at: datetime | None = None,
    approved_by_name: str | None = None,
    approved_by_doc: str | None = None,
    created_by_name: str = "Sistema",
    change_reason: str = "Emissão inicial da proposta",
) -> Quote:
    """Persiste Quote, QuoteItem, QuoteItemCost congelados e QuoteRevision v1."""
    now = created_at or utc_now()
    number = quote_number or _next_quote_number(session, tenant_id, now)

    quote = Quote(
        tenant_id=tenant_id,
        quote_number=number,
        revision_number=1,
        customer_name=customer_name.strip(),
        customer_phone=customer_phone.strip(),
        customer_document=customer_document.strip() if customer_document else None,
        status=status_value,
        subtotal_suggested_cents=simulation.subtotal_suggested_cents,
        discount_cents=simulation.discount_cents,
        total_final_cents=simulation.total_final_cents,
        total_direct_cost_cents=simulation.total_direct_cost_cents,
        effective_margin_bps=simulation.effective_margin_bps,
        notes=notes.strip(),
        valid_until=now + timedelta(days=validity_days),
        approved_at=approved_at,
        approved_by_name=approved_by_name,
        approved_by_doc=approved_by_doc,
        created_at=now,
    )
    session.add(quote)
    session.flush()
    assert quote.id is not None

    _insert_quote_items_and_costs(session, quote.id, simulation)

    revision = QuoteRevision(
        tenant_id=tenant_id,
        quote_id=quote.id,
        revision_number=1,
        status_at_revision=quote.status,
        subtotal_suggested_cents=quote.subtotal_suggested_cents,
        discount_cents=quote.discount_cents,
        total_final_cents=quote.total_final_cents,
        total_direct_cost_cents=quote.total_direct_cost_cents,
        effective_margin_bps=quote.effective_margin_bps,
        notes=quote.notes,
        change_reason=change_reason,
        items_snapshot_json=build_items_snapshot_json(simulation),
        created_by_name=created_by_name,
        created_at=now,
    )
    session.add(revision)
    session.flush()
    return quote


def create_quote_revision_from_simulation(
    session: Session,
    *,
    quote: Quote,
    config: CompanyConfig,
    simulation: QuoteSimulationResult,
    change_reason: str,
    created_by_name: str,
    notes_override: str | None = None,
    status_override: str | None = None,
    created_at: datetime | None = None,
) -> QuoteRevision:
    """Atualiza o orçamento para nova revisão e grava snapshot imutável em QuoteRevision."""
    assert quote.id is not None
    now = created_at or utc_now()

    existing_items = list(
        session.exec(
            select(QuoteItem).where(QuoteItem.quote_id == quote.id)
        ).all()
    )
    existing_item_ids = [item.id for item in existing_items if item.id is not None]
    if existing_item_ids:
        existing_costs = list(
            session.exec(
                select(QuoteItemCost).where(
                    QuoteItemCost.quote_item_id.in_(existing_item_ids)  # type: ignore[attr-defined]
                )
            ).all()
        )
        for cost_row in existing_costs:
            session.delete(cost_row)
        session.flush()
    for old_item in existing_items:
        session.delete(old_item)
    session.flush()

    quote.revision_number += 1
    quote.subtotal_suggested_cents = simulation.subtotal_suggested_cents
    quote.discount_cents = simulation.discount_cents
    quote.total_final_cents = simulation.total_final_cents
    quote.total_direct_cost_cents = simulation.total_direct_cost_cents
    quote.effective_margin_bps = simulation.effective_margin_bps
    quote.valid_until = now + timedelta(days=config.quote_validity_days)
    if notes_override is not None:
        quote.notes = notes_override.strip()
    if status_override is not None:
        quote.status = status_override

    _insert_quote_items_and_costs(session, quote.id, simulation)

    revision = QuoteRevision(
        tenant_id=quote.tenant_id,
        quote_id=quote.id,
        revision_number=quote.revision_number,
        status_at_revision=quote.status,
        subtotal_suggested_cents=quote.subtotal_suggested_cents,
        discount_cents=quote.discount_cents,
        total_final_cents=quote.total_final_cents,
        total_direct_cost_cents=quote.total_direct_cost_cents,
        effective_margin_bps=quote.effective_margin_bps,
        notes=quote.notes,
        change_reason=change_reason.strip(),
        items_snapshot_json=build_items_snapshot_json(simulation),
        created_by_name=created_by_name,
        created_at=now,
    )
    session.add(revision)
    session.flush()
    return revision


def load_quote_bundle(
    session: Session,
    quote_id: int,
    tenant_id: int,
) -> tuple[
    CompanyConfig,
    Quote,
    list[tuple[QuoteItem, str, list[QuoteItemCost]]],
    list[BomLineOut],
]:
    """Carrega orçamento completo validando pertencimento ao tenant atual."""
    quote = session.exec(
        select(Quote).where(Quote.id == quote_id, Quote.tenant_id == tenant_id)
    ).first()
    if quote is None or quote.id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Orçamento não encontrado.",
        )

    config = _get_company_config(session, tenant_id)
    items = list(
        session.exec(
            select(QuoteItem)
            .where(QuoteItem.quote_id == quote.id)
            .order_by(QuoteItem.id)
        ).all()
    )
    tpl_ids = {item.template_id for item in items}
    tpl_map: dict[int, str] = {}
    if tpl_ids:
        tpls = list(
            session.exec(
                select(ProductTemplate).where(
                    ProductTemplate.id.in_(tpl_ids),  # type: ignore[attr-defined]
                    ProductTemplate.tenant_id == tenant_id,
                )
            ).all()
        )
        tpl_map = {t.id: t.name for t in tpls if t.id is not None}

    item_ids = [item.id for item in items if item.id is not None]
    costs_by_item: dict[int, list[QuoteItemCost]] = {}
    if item_ids:
        cost_rows = list(
            session.exec(
                select(QuoteItemCost)
                .where(QuoteItemCost.quote_item_id.in_(item_ids))  # type: ignore[attr-defined]
                .order_by(QuoteItemCost.id)
            ).all()
        )
        for row in cost_rows:
            costs_by_item.setdefault(row.quote_item_id, []).append(row)

    consolidated: dict[str, BomLineOut] = {}
    bundled_items: list[tuple[QuoteItem, str, list[QuoteItemCost]]] = []
    for item in items:
        assert item.id is not None
        item_costs = costs_by_item.get(item.id, [])
        tpl_name = tpl_map.get(item.template_id, "Produto Paramétrico")
        bundled_items.append((item, tpl_name, item_costs))
        for cost in item_costs:
            existing = consolidated.get(cost.material_code)
            if existing is None:
                consolidated[cost.material_code] = BomLineOut(
                    material_code=cost.material_code,
                    material_name=cost.material_name,
                    unit_type=cost.unit_type,
                    net_qty_milli=cost.net_qty_milli,
                    gross_qty_milli=cost.gross_qty_milli,
                    unit_cost_snapshot_cents=cost.unit_cost_snapshot_cents,
                    total_cost_cents=cost.total_cost_cents,
                )
            else:
                consolidated[cost.material_code] = BomLineOut(
                    material_code=existing.material_code,
                    material_name=existing.material_name,
                    unit_type=existing.unit_type,
                    net_qty_milli=existing.net_qty_milli + cost.net_qty_milli,
                    gross_qty_milli=existing.gross_qty_milli + cost.gross_qty_milli,
                    unit_cost_snapshot_cents=existing.unit_cost_snapshot_cents,
                    total_cost_cents=existing.total_cost_cents + cost.total_cost_cents,
                )

    bom_summary = sorted(consolidated.values(), key=lambda line: line.material_code)
    return config, quote, bundled_items, bom_summary


def _compute_quote_discount_limits(
    config: CompanyConfig,
    quote: Quote,
) -> tuple[int, int, MarginHealth]:
    if quote.subtotal_suggested_cents == 0:
        max_discount_cents = 0
        min_allowed_price_cents = 0
    else:
        min_divisor = BPS_BASE - (
            config.tax_bps + config.commission_bps + config.min_margin_bps
        )
        raw_min_allowed = max(
            1,
            _ceil_div(quote.total_direct_cost_cents * BPS_BASE, min_divisor),
        )
        max_discount_cents = max(0, quote.subtotal_suggested_cents - raw_min_allowed)
        min_allowed_price_cents = quote.subtotal_suggested_cents - max_discount_cents

    health = compute_margin_health(
        effective_margin_bps=quote.effective_margin_bps,
        min_margin_bps=config.min_margin_bps,
        is_margin_allowed=quote.effective_margin_bps >= config.min_margin_bps,
    )
    return max_discount_cents, min_allowed_price_cents, health  # type: ignore[return-value]


def _serialize_quote_detail_for_role(
    role: str,
    config: CompanyConfig,
    quote: Quote,
    bundled_items: list[tuple[QuoteItem, str, list[QuoteItemCost]]],
    bom_summary: list[BomLineOut],
) -> QuoteDetailOut | SellerQuoteDetailOut:
    assert quote.id is not None
    max_discount_cents, min_allowed_price_cents, margin_health = (
        _compute_quote_discount_limits(config, quote)
    )

    if role == "VENDEDOR":
        return SellerQuoteDetailOut(
            id=quote.id,
            quote_number=quote.quote_number,
            revision_number=quote.revision_number,
            public_token=quote.public_token,
            customer_name=quote.customer_name,
            customer_phone=quote.customer_phone,
            customer_document=quote.customer_document,
            status=quote.status,
            subtotal_suggested_cents=quote.subtotal_suggested_cents,
            discount_cents=quote.discount_cents,
            max_discount_cents=max_discount_cents,
            min_allowed_price_cents=min_allowed_price_cents,
            total_final_cents=quote.total_final_cents,
            margin_health=margin_health,
            notes=quote.notes,
            valid_until=quote.valid_until,
            approved_at=quote.approved_at,
            approved_by_name=quote.approved_by_name,
            approved_by_doc=quote.approved_by_doc,
            created_at=quote.created_at,
            items=[
                SellerQuoteItemOut(
                    id=item.id or 0,
                    template_id=item.template_id,
                    template_name=tpl_name,
                    item_label=item.item_label,
                    width_mm=item.width_mm,
                    height_mm=item.height_mm,
                    depth_mm=item.depth_mm,
                    quantity=item.quantity,
                    unit_suggested_price_cents=item.unit_suggested_price_cents,
                    line_total_suggested_cents=item.line_total_suggested_cents,
                )
                for item, tpl_name, _ in bundled_items
            ],
        )

    items_out = [
        QuoteItemOut(
            id=item.id or 0,
            template_id=item.template_id,
            template_name=tpl_name,
            item_label=item.item_label,
            width_mm=item.width_mm,
            height_mm=item.height_mm,
            depth_mm=item.depth_mm,
            quantity=item.quantity,
            unit_direct_cost_cents=item.unit_direct_cost_cents,
            unit_suggested_price_cents=item.unit_suggested_price_cents,
            line_total_suggested_cents=item.line_total_suggested_cents,
            costs=[
                BomLineOut(
                    material_code=c.material_code,
                    material_name=c.material_name,
                    unit_type=c.unit_type,
                    net_qty_milli=c.net_qty_milli,
                    gross_qty_milli=c.gross_qty_milli,
                    unit_cost_snapshot_cents=c.unit_cost_snapshot_cents,
                    total_cost_cents=c.total_cost_cents,
                )
                for c in item_costs
            ],
        )
        for item, tpl_name, item_costs in bundled_items
    ]
    return QuoteDetailOut(
        id=quote.id,
        quote_number=quote.quote_number,
        revision_number=quote.revision_number,
        public_token=quote.public_token,
        customer_name=quote.customer_name,
        customer_phone=quote.customer_phone,
        customer_document=quote.customer_document,
        status=quote.status,
        subtotal_suggested_cents=quote.subtotal_suggested_cents,
        discount_cents=quote.discount_cents,
        total_final_cents=quote.total_final_cents,
        total_direct_cost_cents=quote.total_direct_cost_cents,
        effective_margin_bps=quote.effective_margin_bps,
        min_margin_bps=config.min_margin_bps,
        max_discount_cents=max_discount_cents,
        min_allowed_price_cents=min_allowed_price_cents,
        margin_health=margin_health,
        notes=quote.notes,
        valid_until=quote.valid_until,
        approved_at=quote.approved_at,
        approved_by_name=quote.approved_by_name,
        approved_by_doc=quote.approved_by_doc,
        created_at=quote.created_at,
        items=items_out,
        bom_summary=bom_summary,
    )


def _raise_margin_guard_http_422(
    exc: MarginGuardViolationError,
    role: str,
) -> None:
    if role == "VENDEDOR":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": (
                    "Desconto excede o limite permitido pela política comercial. "
                    f"Desconto máximo permitido: R$ {exc.max_discount_cents // 100},"
                    f"{abs(exc.max_discount_cents) % 100:02d}."
                ),
                "max_discount_cents": exc.max_discount_cents,
                "requested_discount_cents": exc.requested_discount_cents,
            },
        ) from exc

    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail={
            "message": str(exc),
            "effective_margin_bps": exc.effective_margin_bps,
            "min_margin_bps": exc.min_margin_bps,
            "max_discount_cents": exc.max_discount_cents,
            "requested_discount_cents": exc.requested_discount_cents,
        },
    ) from exc


@router.post(
    "/api/quotes/simulate",
    responses={200: {"model": QuoteSimulationResponse | SellerQuoteSimulateOut}},
)
def simulate_quote(
    payload: QuoteSimulateRequest,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Simula orçamento em tempo real sem persistir (sem custos/BOM para VENDEDOR)."""
    _, sim = _run_simulation_from_db(
        session,
        current_user.tenant_id,
        payload.items,
        payload.discount_cents,
    )
    margin_health: MarginHealth = compute_margin_health(  # type: ignore[assignment]
        effective_margin_bps=sim.effective_margin_bps,
        min_margin_bps=sim.min_margin_bps,
        is_margin_allowed=sim.is_margin_allowed,
    )

    if current_user.role == "VENDEDOR":
        seller_dto = SellerQuoteSimulateOut(
            items=[
                SellerSimulatedQuoteItemOut(
                    template_id=item.template_id,
                    template_name=item.template_name,
                    item_label=item.item_label,
                    width_mm=item.width_mm,
                    height_mm=item.height_mm,
                    depth_mm=item.depth_mm,
                    quantity=item.quantity,
                    unit_suggested_price_cents=item.unit_suggested_price_cents,
                    line_total_suggested_cents=item.line_total_suggested_cents,
                )
                for item in sim.items
            ],
            subtotal_suggested_cents=sim.subtotal_suggested_cents,
            discount_cents=sim.discount_cents,
            max_discount_cents=sim.max_discount_cents,
            min_allowed_price_cents=sim.min_allowed_price_cents,
            total_final_cents=sim.total_final_cents,
            is_margin_allowed=sim.is_margin_allowed,
            margin_health=margin_health,
        )
        return JSONResponse(content=jsonable_encoder(seller_dto))

    admin_dto = QuoteSimulationResponse(
        items=[
            SimulatedQuoteItemOut(
                template_id=item.template_id,
                template_name=item.template_name,
                item_label=item.item_label,
                width_mm=item.width_mm,
                height_mm=item.height_mm,
                depth_mm=item.depth_mm,
                quantity=item.quantity,
                unit_direct_cost_cents=item.unit_direct_cost_cents,
                unit_suggested_price_cents=item.unit_suggested_price_cents,
                line_total_suggested_cents=item.line_total_suggested_cents,
                line_direct_cost_cents=item.line_direct_cost_cents,
                bom_lines=[
                    BomLineOut(
                        material_code=b.material_code,
                        material_name=b.material_name,
                        unit_type=b.unit_type,
                        net_qty_milli=b.net_qty_milli,
                        gross_qty_milli=b.gross_qty_milli,
                        unit_cost_snapshot_cents=b.unit_cost_snapshot_cents,
                        total_cost_cents=b.total_cost_cents,
                    )
                    for b in item.bom_lines
                ],
            )
            for item in sim.items
        ],
        bom_summary=[
            BomLineOut(
                material_code=b.material_code,
                material_name=b.material_name,
                unit_type=b.unit_type,
                net_qty_milli=b.net_qty_milli,
                gross_qty_milli=b.gross_qty_milli,
                unit_cost_snapshot_cents=b.unit_cost_snapshot_cents,
                total_cost_cents=b.total_cost_cents,
            )
            for b in sim.bom_summary
        ],
        subtotal_suggested_cents=sim.subtotal_suggested_cents,
        discount_cents=sim.discount_cents,
        total_final_cents=sim.total_final_cents,
        total_direct_cost_cents=sim.total_direct_cost_cents,
        tax_bps=sim.tax_bps,
        commission_bps=sim.commission_bps,
        target_margin_bps=sim.target_margin_bps,
        min_margin_bps=sim.min_margin_bps,
        effective_margin_bps=sim.effective_margin_bps,
        tax_amount_cents=sim.tax_amount_cents,
        commission_amount_cents=sim.commission_amount_cents,
        net_profit_cents=sim.net_profit_cents,
        max_discount_cents=sim.max_discount_cents,
        min_allowed_price_cents=sim.min_allowed_price_cents,
        is_margin_allowed=sim.is_margin_allowed,
        margin_health=margin_health,
    )
    return JSONResponse(content=jsonable_encoder(admin_dto))


@router.get(
    "/api/quotes",
    responses={200: {"model": QuoteListResponse | SellerQuoteListResponse}},
)
def list_quotes(
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Lista orçamentos do tenant atual com KPIs comerciais."""
    quotes = list(
        session.exec(
            select(Quote)
            .where(Quote.tenant_id == current_user.tenant_id)
            .order_by(Quote.id.desc())  # type: ignore[union-attr]
        ).all()
    )
    quote_ids = [q.id for q in quotes if q.id is not None]
    item_counts: dict[int, int] = {}
    if quote_ids:
        all_items = list(
            session.exec(
                select(QuoteItem).where(QuoteItem.quote_id.in_(quote_ids))  # type: ignore[attr-defined]
            ).all()
        )
        for item in all_items:
            item_counts[item.quote_id] = item_counts.get(item.quote_id, 0) + 1

    open_pipeline_cents = sum(
        q.total_final_cents for q in quotes if q.status in ("DRAFT", "SENT")
    )
    approved_quotes = [q for q in quotes if q.status == "APPROVED"]
    approved_total_cents = sum(q.total_final_cents for q in approved_quotes)

    total_quotes = len(quotes)
    conversion_rate_bps = (
        (len(approved_quotes) * 10000) // total_quotes if total_quotes > 0 else 0
    )

    if current_user.role == "VENDEDOR":
        seller_dto = SellerQuoteListResponse(
            metrics=SellerDashboardMetricsOut(
                open_pipeline_cents=open_pipeline_cents,
                approved_total_cents=approved_total_cents,
                conversion_rate_bps=conversion_rate_bps,
                total_quotes=total_quotes,
            ),
            quotes=[
                SellerQuoteSummaryOut(
                    id=q.id or 0,
                    quote_number=q.quote_number,
                    revision_number=q.revision_number,
                    public_token=q.public_token,
                    customer_name=q.customer_name,
                    customer_phone=q.customer_phone,
                    customer_document=q.customer_document,
                    status=q.status,
                    subtotal_suggested_cents=q.subtotal_suggested_cents,
                    discount_cents=q.discount_cents,
                    total_final_cents=q.total_final_cents,
                    valid_until=q.valid_until,
                    approved_at=q.approved_at,
                    created_at=q.created_at,
                    items_count=item_counts.get(q.id or 0, 0),
                )
                for q in quotes
            ],
        )
        return JSONResponse(content=jsonable_encoder(seller_dto))

    average_margin_bps = (
        sum(q.effective_margin_bps for q in quotes) // total_quotes
        if total_quotes > 0
        else 0
    )

    admin_dto = QuoteListResponse(
        metrics=DashboardMetricsOut(
            open_pipeline_cents=open_pipeline_cents,
            approved_total_cents=approved_total_cents,
            conversion_rate_bps=conversion_rate_bps,
            average_margin_bps=average_margin_bps,
            total_quotes=total_quotes,
        ),
        quotes=[
            QuoteSummaryOut(
                id=q.id or 0,
                quote_number=q.quote_number,
                revision_number=q.revision_number,
                public_token=q.public_token,
                customer_name=q.customer_name,
                customer_phone=q.customer_phone,
                customer_document=q.customer_document,
                status=q.status,
                subtotal_suggested_cents=q.subtotal_suggested_cents,
                discount_cents=q.discount_cents,
                total_final_cents=q.total_final_cents,
                total_direct_cost_cents=q.total_direct_cost_cents,
                effective_margin_bps=q.effective_margin_bps,
                valid_until=q.valid_until,
                approved_at=q.approved_at,
                created_at=q.created_at,
                items_count=item_counts.get(q.id or 0, 0),
            )
            for q in quotes
        ],
    )
    return JSONResponse(content=jsonable_encoder(admin_dto))


@router.post(
    "/api/quotes",
    status_code=status.HTTP_201_CREATED,
    responses={201: {"model": QuoteDetailOut | SellerQuoteDetailOut}},
)
def create_quote(
    payload: QuoteCreateRequest,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Cria orçamento congelando snapshot de BOM + revisão v1 e aplicando trava de margem."""
    config, simulation = _run_simulation_from_db(
        session,
        current_user.tenant_id,
        payload.items,
        payload.discount_cents,
    )

    try:
        enforce_margin_guard(simulation)
    except MarginGuardViolationError as exc:
        _raise_margin_guard_http_422(exc, current_user.role)

    quote = persist_quote_from_simulation(
        session,
        tenant_id=current_user.tenant_id,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        customer_document=payload.customer_document,
        notes=payload.notes,
        status_value=payload.status,
        validity_days=config.quote_validity_days,
        simulation=simulation,
        created_by_name=current_user.full_name,
    )
    session.commit()
    assert quote.id is not None

    cfg, loaded_quote, bundled_items, bom_summary = load_quote_bundle(
        session, quote.id, current_user.tenant_id
    )
    dto = _serialize_quote_detail_for_role(
        current_user.role, cfg, loaded_quote, bundled_items, bom_summary
    )
    return JSONResponse(
        content=jsonable_encoder(dto),
        status_code=status.HTTP_201_CREATED,
    )


@router.get(
    "/api/quotes/{quote_id}",
    responses={200: {"model": QuoteDetailOut | SellerQuoteDetailOut}},
)
def get_quote_detail(
    quote_id: int,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Retorna visão do orçamento conforme papel (ADMIN com BOM/custos; VENDEDOR sem custos)."""
    config, quote, bundled_items, bom_summary = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    dto = _serialize_quote_detail_for_role(
        current_user.role, config, quote, bundled_items, bom_summary
    )
    return JSONResponse(content=jsonable_encoder(dto))


@router.patch(
    "/api/quotes/{quote_id}/status",
    responses={200: {"model": QuoteDetailOut | SellerQuoteDetailOut}},
)
def update_quote_status(
    quote_id: int,
    payload: QuoteStatusUpdate,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Atualiza o status comercial do orçamento do tenant atual."""
    quote = session.exec(
        select(Quote).where(
            Quote.id == quote_id,
            Quote.tenant_id == current_user.tenant_id,
        )
    ).first()
    if quote is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Orçamento não encontrado.",
        )

    quote.status = payload.status
    if payload.status == "APPROVED" and quote.approved_at is None:
        quote.approved_at = utc_now()
    session.commit()

    config, loaded_quote, bundled_items, bom_summary = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    dto = _serialize_quote_detail_for_role(
        current_user.role, config, loaded_quote, bundled_items, bom_summary
    )
    return JSONResponse(content=jsonable_encoder(dto))


@router.get(
    "/api/quotes/{quote_id}/revisions",
    responses={200: {"model": list[QuoteRevisionOut] | list[SellerQuoteRevisionOut]}},
)
def list_quote_revisions(
    quote_id: int,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Lista histórico de revisões (v1, v2, ...) do orçamento do tenant."""
    quote = session.exec(
        select(Quote).where(
            Quote.id == quote_id,
            Quote.tenant_id == current_user.tenant_id,
        )
    ).first()
    if quote is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Orçamento não encontrado.",
        )

    revisions = list(
        session.exec(
            select(QuoteRevision)
            .where(
                QuoteRevision.quote_id == quote_id,
                QuoteRevision.tenant_id == current_user.tenant_id,
            )
            .order_by(QuoteRevision.revision_number)
        ).all()
    )

    if current_user.role == "VENDEDOR":
        seller_revs = []
        for rev in revisions:
            raw_items = json.loads(rev.items_snapshot_json or "[]")
            seller_items = [
                SellerQuoteRevisionItemOut(
                    template_id=int(item["template_id"]),
                    template_name=str(item["template_name"]),
                    item_label=str(item["item_label"]),
                    width_mm=int(item["width_mm"]),
                    height_mm=int(item["height_mm"]),
                    depth_mm=int(item.get("depth_mm", 0)),
                    quantity=int(item["quantity"]),
                    unit_suggested_price_cents=int(item["unit_suggested_price_cents"]),
                    line_total_suggested_cents=int(item["line_total_suggested_cents"]),
                )
                for item in raw_items
            ]
            seller_revs.append(
                SellerQuoteRevisionOut(
                    id=rev.id or 0,
                    quote_id=rev.quote_id,
                    revision_number=rev.revision_number,
                    status_at_revision=rev.status_at_revision,
                    subtotal_suggested_cents=rev.subtotal_suggested_cents,
                    discount_cents=rev.discount_cents,
                    total_final_cents=rev.total_final_cents,
                    notes=rev.notes,
                    change_reason=rev.change_reason,
                    created_by_name=rev.created_by_name,
                    created_at=rev.created_at,
                    items_snapshot=seller_items,
                )
            )
        return JSONResponse(content=jsonable_encoder(seller_revs))

    admin_revs = []
    for rev in revisions:
        raw_items = json.loads(rev.items_snapshot_json or "[]")
        admin_items = [
            QuoteRevisionItemSnapshotOut(
                template_id=int(item["template_id"]),
                template_name=str(item["template_name"]),
                item_label=str(item["item_label"]),
                width_mm=int(item["width_mm"]),
                height_mm=int(item["height_mm"]),
                depth_mm=int(item.get("depth_mm", 0)),
                quantity=int(item["quantity"]),
                unit_direct_cost_cents=int(item["unit_direct_cost_cents"]),
                unit_suggested_price_cents=int(item["unit_suggested_price_cents"]),
                line_total_suggested_cents=int(item["line_total_suggested_cents"]),
                costs=[
                    BomLineOut(**cost_dict)
                    for cost_dict in item.get("costs", [])
                ],
            )
            for item in raw_items
        ]
        admin_revs.append(
            QuoteRevisionOut(
                id=rev.id or 0,
                quote_id=rev.quote_id,
                revision_number=rev.revision_number,
                status_at_revision=rev.status_at_revision,
                subtotal_suggested_cents=rev.subtotal_suggested_cents,
                discount_cents=rev.discount_cents,
                total_final_cents=rev.total_final_cents,
                total_direct_cost_cents=rev.total_direct_cost_cents,
                effective_margin_bps=rev.effective_margin_bps,
                notes=rev.notes,
                change_reason=rev.change_reason,
                created_by_name=rev.created_by_name,
                created_at=rev.created_at,
                items_snapshot=admin_items,
            )
        )
    return JSONResponse(content=jsonable_encoder(admin_revs))


@router.post(
    "/api/quotes/{quote_id}/revisions",
    status_code=status.HTTP_201_CREATED,
    responses={201: {"model": QuoteDetailOut | SellerQuoteDetailOut}},
)
def create_quote_revision(
    quote_id: int,
    payload: QuoteRevisionCreateRequest,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> JSONResponse:
    """Cria nova revisão (v2, v3...) congelando novos snapshots de BOM e validando margem."""
    quote = session.exec(
        select(Quote).where(
            Quote.id == quote_id,
            Quote.tenant_id == current_user.tenant_id,
        )
    ).first()
    if quote is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Orçamento não encontrado.",
        )

    if quote.status == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Orçamento já aprovado pelo cliente não pode receber novas revisões.",
        )

    config, simulation = _run_simulation_from_db(
        session,
        current_user.tenant_id,
        payload.items,
        payload.discount_cents,
    )

    try:
        enforce_margin_guard(simulation)
    except MarginGuardViolationError as exc:
        _raise_margin_guard_http_422(exc, current_user.role)

    create_quote_revision_from_simulation(
        session,
        quote=quote,
        config=config,
        simulation=simulation,
        change_reason=payload.change_reason,
        created_by_name=current_user.full_name,
        notes_override=payload.notes,
        status_override=payload.status,
    )
    session.commit()

    cfg, loaded_quote, bundled_items, bom_summary = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    dto = _serialize_quote_detail_for_role(
        current_user.role, cfg, loaded_quote, bundled_items, bom_summary
    )
    return JSONResponse(
        content=jsonable_encoder(dto),
        status_code=status.HTTP_201_CREATED,
    )


@router.get("/api/quotes/{quote_id}/pdf/proposal")
def download_client_proposal_pdf(
    quote_id: int,
    current_user: User = Depends(require_roles("ADMIN", "VENDEDOR")),
    session: Session = Depends(get_session),
) -> Response:
    """Gera e retorna PDF comercial para o cliente sem custos ou insumos internos."""
    config, quote, bundled_items, _ = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    ensure_pro_plan_for_tenant(session, current_user.tenant_id)
    client_items = [(item, tpl_name) for item, tpl_name, _ in bundled_items]
    pdf_bytes = generate_client_proposal_pdf(
        company=config,
        quote=quote,
        items=client_items,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="proposta-{quote.quote_number}-v{quote.revision_number}.pdf"'
        },
    )


@router.get("/api/quotes/{quote_id}/pdf/bom")
def download_workshop_bom_pdf(
    quote_id: int,
    current_user: User = Depends(require_roles("ADMIN", "OFICINA")),
    session: Session = Depends(get_session),
) -> Response:
    """Gera PDF da Ordem de Produção (com custos para ADMIN; sem custos para OFICINA)."""
    config, quote, bundled_items, bom_summary = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    ensure_pro_plan_for_tenant(session, current_user.tenant_id)
    pdf_bytes = generate_workshop_bom_pdf(
        company=config,
        quote=quote,
        items=bundled_items,
        consolidated_bom=bom_summary,
        include_costs=(current_user.role == "ADMIN"),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="ordem-producao-{quote.quote_number}-v{quote.revision_number}.pdf"'
        },
    )
