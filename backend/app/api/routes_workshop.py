"""Rotas exclusivas da Oficina / Plano de Corte 2D (zero preços, custos ou margens)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session, select

from app.api.routes_quotes import load_quote_bundle
from app.config import settings
from app.db import get_session
from app.models.entities import Quote, QuoteItem, User
from app.modules.auth.security import require_roles
from app.modules.cutting_engine.guillotine import (
    CuttingPlanError,
    QuoteCuttingPlan,
    build_quote_cutting_plan,
)
from app.schemas.api import (
    CuttingOffcutOut,
    CuttingPlacementOut,
    CuttingPlanOut,
    CuttingSheetOut,
    MaterialCuttingPlanOut,
    WorkshopBomLineOut,
    WorkshopOrderDetailOut,
    WorkshopOrderItemOut,
    WorkshopOrderSummaryOut,
)

router = APIRouter(tags=["workshop"])


def _serialize_cutting_plan(plan: QuoteCuttingPlan) -> CuttingPlanOut:
    return CuttingPlanOut(
        quote_id=plan.quote_id,
        quote_number=plan.quote_number,
        revision_number=plan.revision_number,
        kerf_mm=plan.kerf_mm,
        allow_rotation=plan.allow_rotation,
        total_sheets=plan.total_sheets,
        total_pieces=plan.total_pieces,
        overall_utilization_bps=plan.overall_utilization_bps,
        overall_waste_bps=plan.overall_waste_bps,
        material_plans=[
            MaterialCuttingPlanOut(
                material_code=mp.material_code,
                material_name=mp.material_name,
                sheet_width_mm=mp.sheet_width_mm,
                sheet_height_mm=mp.sheet_height_mm,
                kerf_mm=mp.kerf_mm,
                allow_rotation=mp.allow_rotation,
                total_pieces=mp.total_pieces,
                total_sheets=mp.total_sheets,
                used_area_mm2=mp.used_area_mm2,
                total_sheet_area_mm2=mp.total_sheet_area_mm2,
                utilization_bps=mp.utilization_bps,
                waste_bps=mp.waste_bps,
                sheets=[
                    CuttingSheetOut(
                        sheet_index=sh.sheet_index,
                        sheet_width_mm=sh.sheet_width_mm,
                        sheet_height_mm=sh.sheet_height_mm,
                        used_area_mm2=sh.used_area_mm2,
                        utilization_bps=sh.utilization_bps,
                        placements=[
                            CuttingPlacementOut(
                                piece_id=p.piece_id,
                                label=p.label,
                                item_label=p.item_label,
                                x_mm=p.x_mm,
                                y_mm=p.y_mm,
                                w_mm=p.w_mm,
                                h_mm=p.h_mm,
                                rotated=p.rotated,
                                was_split=p.was_split,
                            )
                            for p in sh.placements
                        ],
                        offcuts=[
                            CuttingOffcutOut(
                                x_mm=o.x_mm,
                                y_mm=o.y_mm,
                                w_mm=o.w_mm,
                                h_mm=o.h_mm,
                                area_mm2=o.area_mm2,
                            )
                            for o in sh.offcuts
                        ],
                    )
                    for sh in mp.sheets
                ],
            )
            for mp in plan.material_plans
        ],
    )


@router.get("/api/quotes/{quote_id}/cutting-plan", response_model=CuttingPlanOut)
def get_quote_cutting_plan(
    quote_id: int,
    kerf_mm: int = Query(default=settings.DEFAULT_CUTTING_KERF_MM, ge=0, le=25),
    allow_rotation: bool = Query(default=True),
    current_user: User = Depends(require_roles("ADMIN", "OFICINA")),
    session: Session = Depends(get_session),
) -> CuttingPlanOut:
    """Calcula plano de corte 2D determinístico para chapas/vidros M2 do orçamento."""
    _, quote, bundled_items, _ = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    try:
        plan = build_quote_cutting_plan(
            session=session,
            quote=quote,
            items=bundled_items,
            kerf_mm=kerf_mm,
            allow_rotation=allow_rotation,
        )
    except CuttingPlanError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    return _serialize_cutting_plan(plan)


@router.get("/api/workshop/orders", response_model=list[WorkshopOrderSummaryOut])
def list_workshop_orders(
    current_user: User = Depends(require_roles("ADMIN", "OFICINA")),
    session: Session = Depends(get_session),
) -> list[WorkshopOrderSummaryOut]:
    """Lista ordens de produção do tenant atual sem preços, custos ou margens."""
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
        items = list(
            session.exec(
                select(QuoteItem).where(QuoteItem.quote_id.in_(quote_ids))  # type: ignore[attr-defined]
            ).all()
        )
        for item in items:
            item_counts[item.quote_id] = item_counts.get(item.quote_id, 0) + 1

    return [
        WorkshopOrderSummaryOut(
            id=q.id or 0,
            quote_number=q.quote_number,
            revision_number=q.revision_number,
            customer_name=q.customer_name,
            status=q.status,
            notes=q.notes,
            items_count=item_counts.get(q.id or 0, 0),
            created_at=q.created_at,
        )
        for q in quotes
    ]


@router.get("/api/workshop/orders/{quote_id}", response_model=WorkshopOrderDetailOut)
def get_workshop_order_detail(
    quote_id: int,
    kerf_mm: int = Query(default=settings.DEFAULT_CUTTING_KERF_MM, ge=0, le=25),
    allow_rotation: bool = Query(default=True),
    current_user: User = Depends(require_roles("ADMIN", "OFICINA")),
    session: Session = Depends(get_session),
) -> WorkshopOrderDetailOut:
    """Detalhe físico de fabricação, BOM sem custos e plano de corte 2D da oficina."""
    _, quote, bundled_items, bom_summary = load_quote_bundle(
        session, quote_id, current_user.tenant_id
    )
    assert quote.id is not None
    plan = build_quote_cutting_plan(
        session=session,
        quote=quote,
        items=bundled_items,
        kerf_mm=kerf_mm,
        allow_rotation=allow_rotation,
    )

    workshop_items = [
        WorkshopOrderItemOut(
            id=item.id or 0,
            template_id=item.template_id,
            template_name=tpl_name,
            item_label=item.item_label,
            width_mm=item.width_mm,
            height_mm=item.height_mm,
            depth_mm=item.depth_mm,
            quantity=item.quantity,
            materials=[
                WorkshopBomLineOut(
                    material_code=c.material_code,
                    material_name=c.material_name,
                    unit_type=c.unit_type,
                    net_qty_milli=c.net_qty_milli,
                    gross_qty_milli=c.gross_qty_milli,
                )
                for c in item_costs
            ],
        )
        for item, tpl_name, item_costs in bundled_items
    ]

    workshop_bom_summary = [
        WorkshopBomLineOut(
            material_code=line.material_code,
            material_name=line.material_name,
            unit_type=line.unit_type,
            net_qty_milli=line.net_qty_milli,
            gross_qty_milli=line.gross_qty_milli,
        )
        for line in bom_summary
    ]

    return WorkshopOrderDetailOut(
        id=quote.id,
        quote_number=quote.quote_number,
        revision_number=quote.revision_number,
        customer_name=quote.customer_name,
        status=quote.status,
        notes=quote.notes,
        created_at=quote.created_at,
        items=workshop_items,
        bom_summary=workshop_bom_summary,
        cutting_plan=_serialize_cutting_plan(plan),
    )
