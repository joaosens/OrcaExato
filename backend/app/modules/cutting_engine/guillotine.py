"""Motor determinístico de otimização de corte 2D em chapas (Guillotine Packing em mm inteiros)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from sqlmodel import Session, select

from app.config import settings
from app.models.entities import (
    BomRule,
    Material,
    ProductTemplate,
    Quote,
    QuoteItem,
    QuoteItemCost,
)

DEFAULT_SHEET_WIDTH_MM = settings.DEFAULT_SHEET_WIDTH_MM
DEFAULT_SHEET_HEIGHT_MM = settings.DEFAULT_SHEET_HEIGHT_MM
BPS_BASE = 10000


class CuttingPlanError(ValueError):
    """Erro de validação nos parâmetros do plano de corte 2D."""


@dataclass(frozen=True)
class CuttingPiece:
    """Peça física retangular a ser posicionada em chapa."""

    piece_id: str
    label: str
    item_label: str
    width_mm: int
    height_mm: int
    was_split: bool = False


@dataclass(frozen=True)
class FreeRect:
    """Retângulo livre disponível dentro de uma chapa."""

    x_mm: int
    y_mm: int
    w_mm: int
    h_mm: int


@dataclass(frozen=True)
class SheetPlacement:
    """Posicionamento final de uma peça dentro de uma chapa."""

    piece_id: str
    label: str
    item_label: str
    x_mm: int
    y_mm: int
    w_mm: int
    h_mm: int
    rotated: bool
    was_split: bool


@dataclass(frozen=True)
class SheetOffcut:
    """Retalho aproveitável restante após cortes guilhotinados."""

    x_mm: int
    y_mm: int
    w_mm: int
    h_mm: int
    area_mm2: int


@dataclass(frozen=True)
class PackedSheet:
    """Chapa individual com suas peças alocadas e retalhos."""

    sheet_index: int
    sheet_width_mm: int
    sheet_height_mm: int
    used_area_mm2: int
    utilization_bps: int
    placements: tuple[SheetPlacement, ...]
    offcuts: tuple[SheetOffcut, ...]


@dataclass(frozen=True)
class MaterialCuttingPlan:
    """Plano de corte 2D consolidado para um material M2."""

    material_code: str
    material_name: str
    sheet_width_mm: int
    sheet_height_mm: int
    kerf_mm: int
    allow_rotation: bool
    total_pieces: int
    total_sheets: int
    used_area_mm2: int
    total_sheet_area_mm2: int
    utilization_bps: int
    waste_bps: int
    sheets: tuple[PackedSheet, ...]


@dataclass(frozen=True)
class QuoteCuttingPlan:
    """Plano de corte 2D completo de um orçamento."""

    quote_id: int
    quote_number: str
    revision_number: int
    kerf_mm: int
    allow_rotation: bool
    total_sheets: int
    total_pieces: int
    overall_utilization_bps: int
    overall_waste_bps: int
    material_plans: tuple[MaterialCuttingPlan, ...]


@dataclass(frozen=True)
class MaterialSheetSpec:
    """Metadados físicos de chapa de um material M2."""

    material_code: str
    material_name: str
    sheet_width_mm: int
    sheet_height_mm: int


def _ceil_div(numerator: int, denominator: int) -> int:
    return (numerator + denominator - 1) // denominator


def _split_dimension(total: int, parts: int) -> list[int]:
    """Divide um comprimento inteiro em `parts` segmentos inteiros somando `total`."""
    base = total // parts
    rem = total % parts
    return [base + (1 if idx < rem else 0) for idx in range(parts)]


def _split_oversized_piece(
    *,
    piece_id: str,
    label: str,
    item_label: str,
    width_mm: int,
    height_mm: int,
    sheet_width_mm: int,
    sheet_height_mm: int,
    allow_rotation: bool,
) -> list[CuttingPiece]:
    """Subdivide deterministicamente peças maiores que a chapa em sub-painéis válidos."""
    fits_normal = width_mm <= sheet_width_mm and height_mm <= sheet_height_mm
    fits_rotated = (
        allow_rotation
        and height_mm <= sheet_width_mm
        and width_mm <= sheet_height_mm
    )
    if fits_normal or fits_rotated:
        return [
            CuttingPiece(
                piece_id=piece_id,
                label=label,
                item_label=item_label,
                width_mm=width_mm,
                height_mm=height_mm,
                was_split=False,
            )
        ]

    nx_a = _ceil_div(width_mm, sheet_width_mm)
    ny_a = _ceil_div(height_mm, sheet_height_mm)
    best_nx, best_ny = nx_a, ny_a

    if allow_rotation:
        nx_b = _ceil_div(width_mm, sheet_height_mm)
        ny_b = _ceil_div(height_mm, sheet_width_mm)
        if (nx_b * ny_b) < (best_nx * best_ny):
            best_nx, best_ny = nx_b, ny_b

    w_parts = _split_dimension(width_mm, best_nx)
    h_parts = _split_dimension(height_mm, best_ny)
    total_parts = best_nx * best_ny

    sub_pieces: list[CuttingPiece] = []
    part_num = 1
    for sw in w_parts:
        for sh in h_parts:
            sub_pieces.append(
                CuttingPiece(
                    piece_id=f"{piece_id}-p{part_num}",
                    label=f"{label} (Parte {part_num}/{total_parts})",
                    item_label=item_label,
                    width_mm=sw,
                    height_mm=sh,
                    was_split=True,
                )
            )
            part_num += 1
    return sub_pieces


def extract_sheet_pieces_for_quote(
    *,
    items: Sequence[tuple[QuoteItem, str, Sequence[QuoteItemCost]]],
    materials_by_code: dict[str, MaterialSheetSpec],
    cabinet_material_codes_by_template: dict[int, set[str]],
    allow_rotation: bool = True,
) -> dict[str, tuple[MaterialSheetSpec, list[CuttingPiece]]]:
    """
    Extrai todas as peças retangulares em mm para cada material M2 usado no orçamento.

    Para templates de armário (`allow_depth=True` com `profundidade_mm` na fórmula),
    decompõe por unidade em:
      - 2× Porta (width_mm // 2 × height_mm)
      - 2× Lateral (depth_mm × height_mm)
      - 3× Base/Topo/Prat. (width_mm × depth_mm)
    Para chapas/vidros planos, emite `quantity` painéis (width_mm × height_mm).
    """
    grouped: dict[str, tuple[MaterialSheetSpec, list[CuttingPiece]]] = {}

    for item_idx, (item, _tpl_name, costs) in enumerate(items, start=1):
        cabinet_codes = cabinet_material_codes_by_template.get(
            item.template_id, set()
        )
        seen_codes_for_item: set[str] = set()

        for cost in costs:
            if cost.unit_type != "M2":
                continue
            code = cost.material_code
            if code in seen_codes_for_item:
                continue
            seen_codes_for_item.add(code)

            spec = materials_by_code.get(code) or MaterialSheetSpec(
                material_code=code,
                material_name=cost.material_name,
                sheet_width_mm=DEFAULT_SHEET_WIDTH_MM,
                sheet_height_mm=DEFAULT_SHEET_HEIGHT_MM,
            )

            if code not in grouped:
                grouped[code] = (spec, [])
            pieces_bucket = grouped[code][1]

            is_cabinet = code in cabinet_codes and item.depth_mm > 0
            for qty_idx in range(1, item.quantity + 1):
                unit_prefix = f"i{item_idx}-q{qty_idx}-{code}"
                raw_parts: list[tuple[str, str, int, int]] = []

                if is_cabinet:
                    door_w = max(1, item.width_mm // 2)
                    raw_parts.extend(
                        [
                            (f"{unit_prefix}-porta1", "Porta 1", door_w, item.height_mm),
                            (f"{unit_prefix}-porta2", "Porta 2", door_w, item.height_mm),
                            (
                                f"{unit_prefix}-lat1",
                                "Lateral Esq.",
                                item.depth_mm,
                                item.height_mm,
                            ),
                            (
                                f"{unit_prefix}-lat2",
                                "Lateral Dir.",
                                item.depth_mm,
                                item.height_mm,
                            ),
                            (
                                f"{unit_prefix}-base",
                                "Base",
                                item.width_mm,
                                item.depth_mm,
                            ),
                            (
                                f"{unit_prefix}-topo",
                                "Topo",
                                item.width_mm,
                                item.depth_mm,
                            ),
                            (
                                f"{unit_prefix}-prat",
                                "Prateleira",
                                item.width_mm,
                                item.depth_mm,
                            ),
                        ]
                    )
                else:
                    suffix = f" #{qty_idx}" if item.quantity > 1 else ""
                    raw_parts.append(
                        (
                            f"{unit_prefix}-painel",
                            f"Painel{suffix}",
                            item.width_mm,
                            item.height_mm,
                        )
                    )

                for pid, part_label, pw, ph in raw_parts:
                    pieces_bucket.extend(
                        _split_oversized_piece(
                            piece_id=pid,
                            label=part_label,
                            item_label=item.item_label,
                            width_mm=pw,
                            height_mm=ph,
                            sheet_width_mm=spec.sheet_width_mm,
                            sheet_height_mm=spec.sheet_height_mm,
                            allow_rotation=allow_rotation,
                        )
                    )

    return grouped


def pack_guillotine_2d(
    *,
    material_code: str,
    material_name: str,
    pieces: Sequence[CuttingPiece],
    sheet_width_mm: int = DEFAULT_SHEET_WIDTH_MM,
    sheet_height_mm: int = DEFAULT_SHEET_HEIGHT_MM,
    kerf_mm: int = settings.DEFAULT_CUTTING_KERF_MM,
    allow_rotation: bool = True,
) -> MaterialCuttingPlan:
    """
    Empacota peças em chapas usando heurística Guillotine Best Area Fit / Best Short Side Fit
    com divisão pelo eixo de menor sobra (Shorter Leftover Axis) e desconto de serra (kerf).
    """
    if sheet_width_mm <= 0 or sheet_height_mm <= 0:
        raise CuttingPlanError("Dimensões da chapa devem ser positivas.")
    if kerf_mm < 0:
        raise CuttingPlanError("Espessura do corte (kerf_mm) deve ser >= 0.")

    normalized_pieces: list[CuttingPiece] = []
    for piece in pieces:
        if piece.width_mm <= 0 or piece.height_mm <= 0:
            raise CuttingPlanError(
                f"Dimensões inválidas para peça '{piece.piece_id}'."
            )
        fits_normal = piece.width_mm <= sheet_width_mm and piece.height_mm <= sheet_height_mm
        fits_rotated = (
            allow_rotation
            and piece.height_mm <= sheet_width_mm
            and piece.width_mm <= sheet_height_mm
        )
        if fits_normal or fits_rotated:
            normalized_pieces.append(piece)
        else:
            normalized_pieces.extend(
                _split_oversized_piece(
                    piece_id=piece.piece_id,
                    label=piece.label,
                    item_label=piece.item_label,
                    width_mm=piece.width_mm,
                    height_mm=piece.height_mm,
                    sheet_width_mm=sheet_width_mm,
                    sheet_height_mm=sheet_height_mm,
                    allow_rotation=allow_rotation,
                )
            )

    sorted_pieces = sorted(
        normalized_pieces,
        key=lambda p: (
            -(p.width_mm * p.height_mm),
            -max(p.width_mm, p.height_mm),
            -min(p.width_mm, p.height_mm),
            p.piece_id,
        ),
    )

    sheet_states: list[tuple[list[FreeRect], list[SheetPlacement]]] = []

    def _find_best_rect(
        free_rects: list[FreeRect],
        pw: int,
        ph: int,
    ) -> tuple[int, int, int, bool, tuple[int, int, int, int, int]] | None:
        best_choice: tuple[int, int, int, bool, tuple[int, int, int, int, int]] | None = None
        for r_idx, rect in enumerate(free_rects):
            # Sem rotação
            if pw <= rect.w_mm and ph <= rect.h_mm:
                area_fit = (rect.w_mm * rect.h_mm) - (pw * ph)
                short_side = min(rect.w_mm - pw, rect.h_mm - ph)
                score = (area_fit, short_side, rect.y_mm, rect.x_mm, 0)
                if best_choice is None or score < best_choice[4]:
                    best_choice = (r_idx, pw, ph, False, score)

            # Rotacionado 90°
            if allow_rotation and pw != ph and ph <= rect.w_mm and pw <= rect.h_mm:
                area_fit = (rect.w_mm * rect.h_mm) - (ph * pw)
                short_side = min(rect.w_mm - ph, rect.h_mm - pw)
                score = (area_fit, short_side, rect.y_mm, rect.x_mm, 1)
                if best_choice is None or score < best_choice[4]:
                    best_choice = (r_idx, ph, pw, True, score)

        return best_choice

    def _split_guillotine_sla(
        rect: FreeRect,
        placed_w: int,
        placed_h: int,
    ) -> list[FreeRect]:
        rem_w = rect.w_mm - placed_w
        rem_h = rect.h_mm - placed_h
        new_rects: list[FreeRect] = []

        if rem_w <= rem_h:
            # Horizontal cut across full rect width (Shorter Leftover Axis)
            right_w = rem_w - kerf_mm
            if right_w > 0 and placed_h > 0:
                new_rects.append(
                    FreeRect(
                        x_mm=rect.x_mm + placed_w + kerf_mm,
                        y_mm=rect.y_mm,
                        w_mm=right_w,
                        h_mm=placed_h,
                    )
                )
            bottom_h = rem_h - kerf_mm
            if rect.w_mm > 0 and bottom_h > 0:
                new_rects.append(
                    FreeRect(
                        x_mm=rect.x_mm,
                        y_mm=rect.y_mm + placed_h + kerf_mm,
                        w_mm=rect.w_mm,
                        h_mm=bottom_h,
                    )
                )
        else:
            # Vertical cut across full rect height
            right_w = rem_w - kerf_mm
            if right_w > 0 and rect.h_mm > 0:
                new_rects.append(
                    FreeRect(
                        x_mm=rect.x_mm + placed_w + kerf_mm,
                        y_mm=rect.y_mm,
                        w_mm=right_w,
                        h_mm=rect.h_mm,
                    )
                )
            bottom_h = rem_h - kerf_mm
            if placed_w > 0 and bottom_h > 0:
                new_rects.append(
                    FreeRect(
                        x_mm=rect.x_mm,
                        y_mm=rect.y_mm + placed_h + kerf_mm,
                        w_mm=placed_w,
                        h_mm=bottom_h,
                    )
                )
        return new_rects

    for piece in sorted_pieces:
        chosen_sheet_idx: int | None = None
        chosen_fit: tuple[int, int, int, bool, tuple[int, int, int, int, int]] | None = None

        for s_idx, (free_rects, _placements) in enumerate(sheet_states):
            fit = _find_best_rect(free_rects, piece.width_mm, piece.height_mm)
            if fit is not None:
                chosen_sheet_idx = s_idx
                chosen_fit = fit
                break

        if chosen_sheet_idx is None or chosen_fit is None:
            sheet_states.append(
                ([FreeRect(0, 0, sheet_width_mm, sheet_height_mm)], [])
            )
            chosen_sheet_idx = len(sheet_states) - 1
            chosen_fit = _find_best_rect(
                sheet_states[chosen_sheet_idx][0],
                piece.width_mm,
                piece.height_mm,
            )
            assert chosen_fit is not None

        rect_idx, placed_w, placed_h, rotated, _ = chosen_fit
        free_rects, placements = sheet_states[chosen_sheet_idx]
        target_rect = free_rects.pop(rect_idx)

        placements.append(
            SheetPlacement(
                piece_id=piece.piece_id,
                label=piece.label,
                item_label=piece.item_label,
                x_mm=target_rect.x_mm,
                y_mm=target_rect.y_mm,
                w_mm=placed_w,
                h_mm=placed_h,
                rotated=rotated,
                was_split=piece.was_split,
            )
        )
        free_rects.extend(_split_guillotine_sla(target_rect, placed_w, placed_h))

    sheet_area_mm2 = sheet_width_mm * sheet_height_mm
    packed_sheets: list[PackedSheet] = []
    total_used_area_mm2 = 0

    for idx, (free_rects, placements) in enumerate(sheet_states, start=1):
        used_mm2 = sum(p.w_mm * p.h_mm for p in placements)
        total_used_area_mm2 += used_mm2
        util_bps = (used_mm2 * BPS_BASE) // sheet_area_mm2 if sheet_area_mm2 > 0 else 0
        offcuts = tuple(
            SheetOffcut(
                x_mm=r.x_mm,
                y_mm=r.y_mm,
                w_mm=r.w_mm,
                h_mm=r.h_mm,
                area_mm2=r.w_mm * r.h_mm,
            )
            for r in sorted(
                free_rects,
                key=lambda r: (-(r.w_mm * r.h_mm), r.y_mm, r.x_mm),
            )
        )
        packed_sheets.append(
            PackedSheet(
                sheet_index=idx,
                sheet_width_mm=sheet_width_mm,
                sheet_height_mm=sheet_height_mm,
                used_area_mm2=used_mm2,
                utilization_bps=util_bps,
                placements=tuple(placements),
                offcuts=offcuts,
            )
        )

    total_sheets = len(packed_sheets)
    total_sheet_area_mm2 = total_sheets * sheet_area_mm2
    overall_util_bps = (
        (total_used_area_mm2 * BPS_BASE) // total_sheet_area_mm2
        if total_sheet_area_mm2 > 0
        else 0
    )
    waste_bps = (BPS_BASE - overall_util_bps) if total_sheet_area_mm2 > 0 else 0

    return MaterialCuttingPlan(
        material_code=material_code,
        material_name=material_name,
        sheet_width_mm=sheet_width_mm,
        sheet_height_mm=sheet_height_mm,
        kerf_mm=kerf_mm,
        allow_rotation=allow_rotation,
        total_pieces=len(sorted_pieces),
        total_sheets=total_sheets,
        used_area_mm2=total_used_area_mm2,
        total_sheet_area_mm2=total_sheet_area_mm2,
        utilization_bps=overall_util_bps,
        waste_bps=waste_bps,
        sheets=tuple(packed_sheets),
    )


def build_quote_cutting_plan(
    *,
    session: Session,
    quote: Quote,
    items: Sequence[tuple[QuoteItem, str, Sequence[QuoteItemCost]]],
    kerf_mm: int = settings.DEFAULT_CUTTING_KERF_MM,
    allow_rotation: bool = True,
) -> QuoteCuttingPlan:
    """Constrói o plano de corte 2D para todos os insumos M2 de um orçamento."""
    assert quote.id is not None

    materials = list(
        session.exec(
            select(Material).where(Material.tenant_id == quote.tenant_id)
        ).all()
    )
    materials_by_id = {m.id: m for m in materials if m.id is not None}
    materials_by_code: dict[str, MaterialSheetSpec] = {
        m.code: MaterialSheetSpec(
            material_code=m.code,
            material_name=m.name,
            sheet_width_mm=m.sheet_width_mm or DEFAULT_SHEET_WIDTH_MM,
            sheet_height_mm=m.sheet_height_mm or DEFAULT_SHEET_HEIGHT_MM,
        )
        for m in materials
    }

    tpl_ids = {item.template_id for item, _, _ in items}
    cabinet_material_codes_by_template: dict[int, set[str]] = {}
    if tpl_ids:
        tpls = list(
            session.exec(
                select(ProductTemplate).where(
                    ProductTemplate.id.in_(tpl_ids),  # type: ignore[attr-defined]
                    ProductTemplate.tenant_id == quote.tenant_id,
                )
            ).all()
        )
        depth_tpl_ids = {
            tpl.id for tpl in tpls if tpl.id is not None and tpl.allow_depth
        }
        if depth_tpl_ids:
            rules = list(
                session.exec(
                    select(BomRule).where(
                        BomRule.template_id.in_(depth_tpl_ids)  # type: ignore[attr-defined]
                    )
                ).all()
            )
            for rule in rules:
                if "profundidade_mm" not in rule.quantity_formula:
                    continue
                mat = materials_by_id.get(rule.material_id)
                if mat is not None and mat.unit_type == "M2":
                    cabinet_material_codes_by_template.setdefault(
                        rule.template_id, set()
                    ).add(mat.code)

    grouped_pieces = extract_sheet_pieces_for_quote(
        items=items,
        materials_by_code=materials_by_code,
        cabinet_material_codes_by_template=cabinet_material_codes_by_template,
        allow_rotation=allow_rotation,
    )

    material_plans: list[MaterialCuttingPlan] = []
    for code in sorted(grouped_pieces.keys()):
        spec, pieces = grouped_pieces[code]
        if not pieces:
            continue
        material_plans.append(
            pack_guillotine_2d(
                material_code=spec.material_code,
                material_name=spec.material_name,
                pieces=pieces,
                sheet_width_mm=spec.sheet_width_mm,
                sheet_height_mm=spec.sheet_height_mm,
                kerf_mm=kerf_mm,
                allow_rotation=allow_rotation,
            )
        )

    total_sheets = sum(p.total_sheets for p in material_plans)
    total_pieces = sum(p.total_pieces for p in material_plans)
    total_used_mm2 = sum(p.used_area_mm2 for p in material_plans)
    total_area_mm2 = sum(p.total_sheet_area_mm2 for p in material_plans)
    overall_util_bps = (
        (total_used_mm2 * BPS_BASE) // total_area_mm2 if total_area_mm2 > 0 else 0
    )
    overall_waste_bps = (BPS_BASE - overall_util_bps) if total_area_mm2 > 0 else 0

    return QuoteCuttingPlan(
        quote_id=quote.id,
        quote_number=quote.quote_number,
        revision_number=quote.revision_number,
        kerf_mm=kerf_mm,
        allow_rotation=allow_rotation,
        total_sheets=total_sheets,
        total_pieces=total_pieces,
        overall_utilization_bps=overall_util_bps,
        overall_waste_bps=overall_waste_bps,
        material_plans=tuple(material_plans),
    )
