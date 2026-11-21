"""Motor determinístico de explosão de BOM, perda de corte e precificação com trava de margem."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP

from app.config import settings
from app.modules.formula_engine.ast_evaluator import (
    FormulaValidationError,
    evaluate_formula,
)

BPS_BASE = 10000
MAX_TOTAL_DEDUCTION_BPS = settings.MAX_TOTAL_DEDUCTION_BPS
VALID_UNIT_TYPES = frozenset({"M2", "ML", "UN", "HOUR"})


class PricingValidationError(ValueError):
    """Erro de validação de parâmetros físicos, financeiros ou de desconto."""


def _format_bps_pt(bps: int) -> str:
    """Formata basis points em percentual usando apenas aritmética inteira."""
    sign = "-" if bps < 0 else ""
    abs_bps = abs(bps)
    return f"{sign}{abs_bps // 100},{abs_bps % 100:02d}%"


class MarginGuardViolationError(ValueError):
    """Erro lançado quando o desconto viola a margem mínima travada da empresa."""

    def __init__(
        self,
        *,
        effective_margin_bps: int,
        min_margin_bps: int,
        max_discount_cents: int,
        requested_discount_cents: int,
    ) -> None:
        self.effective_margin_bps = effective_margin_bps
        self.min_margin_bps = min_margin_bps
        self.max_discount_cents = max_discount_cents
        self.requested_discount_cents = requested_discount_cents
        reais = max_discount_cents // 100
        centavos = abs(max_discount_cents) % 100
        max_discount_brl = f"{reais},{centavos:02d}"
        super().__init__(
            "Desconto excede o limite permitido pela política de margem mínima. "
            f"Margem resultante: {_format_bps_pt(effective_margin_bps)} "
            f"(mínima exigida: {_format_bps_pt(min_margin_bps)}). "
            f"Desconto máximo permitido: R$ {max_discount_brl}."
        )


@dataclass(frozen=True)
class CompanyPricingParams:
    """Parâmetros financeiros globais da empresa em basis points."""

    tax_bps: int
    commission_bps: int
    target_margin_bps: int
    min_margin_bps: int


@dataclass(frozen=True)
class BomRuleInput:
    """Regra de consumo de insumo na lista de materiais (BOM)."""

    material_id: int
    material_code: str
    material_name: str
    unit_type: str
    unit_cost_cents: int
    quantity_formula: str
    waste_bps: int
    round_up_unit: bool


@dataclass(frozen=True)
class TemplatePricingInput:
    """Definição paramétrica do produto e suas regras de BOM."""

    template_id: int
    template_name: str
    allow_depth: bool
    min_width_mm: int
    max_width_mm: int
    min_height_mm: int
    max_height_mm: int
    bom_rules: tuple[BomRuleInput, ...]


@dataclass(frozen=True)
class QuoteItemInput:
    """Entrada de um item configurado pelo vendedor."""

    template: TemplatePricingInput
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int = 0
    quantity: int = 1


@dataclass(frozen=True)
class CalculatedBomLine:
    """Linha de consumo calculada e congelável de um insumo."""

    material_id: int
    material_code: str
    material_name: str
    unit_type: str
    net_qty_milli: int
    gross_qty_milli: int
    unit_cost_snapshot_cents: int
    total_cost_cents: int


@dataclass(frozen=True)
class CalculatedQuoteItem:
    """Resultado determinístico do cálculo de um item do orçamento."""

    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_direct_cost_cents: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int
    line_direct_cost_cents: int
    bom_lines: tuple[CalculatedBomLine, ...]


@dataclass(frozen=True)
class QuoteSimulationResult:
    """Resultado consolidado da simulação de um orçamento."""

    items: tuple[CalculatedQuoteItem, ...]
    bom_summary: tuple[CalculatedBomLine, ...]
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    total_direct_cost_cents: int
    tax_bps: int
    commission_bps: int
    target_margin_bps: int
    min_margin_bps: int
    effective_margin_bps: int
    tax_amount_cents: int
    commission_amount_cents: int
    net_profit_cents: int
    max_discount_cents: int
    min_allowed_price_cents: int
    is_margin_allowed: bool


def compute_margin_health(
    *,
    effective_margin_bps: int,
    min_margin_bps: int,
    is_margin_allowed: bool | None = None,
) -> str:
    """Classifica saúde da margem sem expor números internos para o vendedor."""
    allowed = (
        is_margin_allowed
        if is_margin_allowed is not None
        else effective_margin_bps >= min_margin_bps
    )
    if not allowed:
        return "BLOCKED"
    if effective_margin_bps < min_margin_bps + settings.MARGIN_WARNING_BUFFER_BPS:
        return "WARNING"
    return "HEALTHY"


def _validate_company_params(company: CompanyPricingParams) -> None:
    """Valida alíquotas financeiras em basis points."""
    for name, val in (
        ("tax_bps", company.tax_bps),
        ("commission_bps", company.commission_bps),
        ("target_margin_bps", company.target_margin_bps),
        ("min_margin_bps", company.min_margin_bps),
    ):
        if isinstance(val, bool) or not isinstance(val, int) or val < 0:
            raise PricingValidationError(
                f"Parâmetro '{name}' deve ser um inteiro maior ou igual a zero."
            )

    if company.min_margin_bps > company.target_margin_bps:
        raise PricingValidationError(
            "A margem mínima não pode ser maior que a margem alvo."
        )

    total_deduction = (
        company.tax_bps + company.commission_bps + company.target_margin_bps
    )
    if total_deduction >= settings.MAX_TOTAL_DEDUCTION_BPS:
        raise PricingValidationError(
            f"A soma de imposto + comissão + margem alvo deve ser menor que "
            f"{settings.MAX_TOTAL_DEDUCTION_BPS // 100}% ({settings.MAX_TOTAL_DEDUCTION_BPS} bps)."
        )


def _validate_item_dimensions(item: QuoteItemInput) -> int:
    """Valida medidas em milímetros e quantidade contra os limites do template."""
    tpl = item.template
    if isinstance(item.quantity, bool) or not isinstance(item.quantity, int) or item.quantity < 1:
        raise PricingValidationError(
            f"Quantidade inválida para '{item.item_label}': deve ser >= 1."
        )
    if not (tpl.min_width_mm <= item.width_mm <= tpl.max_width_mm):
        raise PricingValidationError(
            f"Largura de '{item.item_label}' ({item.width_mm} mm) fora dos limites "
            f"permitidos ({tpl.min_width_mm} a {tpl.max_width_mm} mm)."
        )
    if not (tpl.min_height_mm <= item.height_mm <= tpl.max_height_mm):
        raise PricingValidationError(
            f"Altura de '{item.item_label}' ({item.height_mm} mm) fora dos limites "
            f"permitidos ({tpl.min_height_mm} a {tpl.max_height_mm} mm)."
        )
    if tpl.allow_depth:
        if item.depth_mm <= 0:
            raise PricingValidationError(
                f"Profundidade de '{item.item_label}' deve ser maior que zero mm."
            )
        return item.depth_mm
    return 0


def _ceil_div(numerator: int, denominator: int) -> int:
    """Divisão inteira com arredondamento para cima (teto) para inteiros não negativos."""
    if denominator <= 0:
        raise PricingValidationError("Divisor de precificação inválido (<= 0).")
    if numerator <= 0:
        return 0
    return (numerator + denominator - 1) // denominator


def _round_half_up_to_int(value: Decimal) -> int:
    """Arredonda Decimal para inteiro usando ROUND_HALF_UP."""
    return int(value.to_integral_value(rounding=ROUND_HALF_UP))


def _calculate_item(
    item: QuoteItemInput,
    company: CompanyPricingParams,
) -> CalculatedQuoteItem:
    """Calcula custos unitários, BOM e preço sugerido de um item paramétrico."""
    tpl = item.template
    if not tpl.bom_rules:
        raise PricingValidationError(
            f"O template '{tpl.template_name}' não possui regras de insumos (BOM)."
        )

    normalized_depth = _validate_item_dimensions(item)

    formula_context = {
        "largura_mm": item.width_mm,
        "altura_mm": item.height_mm,
        "profundidade_mm": normalized_depth,
        "quantidade": 1,
    }

    bom_lines: list[CalculatedBomLine] = []
    unit_direct_cost_cents = 0

    for rule in tpl.bom_rules:
        if rule.unit_type not in VALID_UNIT_TYPES:
            raise PricingValidationError(
                f"Unidade inválida '{rule.unit_type}' para insumo '{rule.material_code}'."
            )
        if rule.unit_cost_cents < 0:
            raise PricingValidationError(
                f"Custo negativo não permitido para insumo '{rule.material_code}'."
            )
        if rule.waste_bps < 0:
            raise PricingValidationError(
                f"Perda (waste_bps) negativa não permitida para '{rule.material_code}'."
            )

        try:
            net_qty_unit = evaluate_formula(
                rule.quantity_formula,
                formula_context,
                require_positive=True,
            )
        except FormulaValidationError as exc:
            raise PricingValidationError(
                f"Erro na fórmula do insumo '{rule.material_code}': {exc}"
            ) from exc

        waste_multiplier = Decimal(1) + (Decimal(rule.waste_bps) / Decimal(BPS_BASE))
        gross_qty_unit = net_qty_unit * waste_multiplier

        if rule.unit_type == "UN" and rule.round_up_unit:
            gross_qty_unit = gross_qty_unit.to_integral_value(rounding=ROUND_CEILING)

        unit_material_cost_cents = _round_half_up_to_int(
            gross_qty_unit * Decimal(rule.unit_cost_cents)
        )
        unit_direct_cost_cents += unit_material_cost_cents

        net_qty_milli = _round_half_up_to_int(
            net_qty_unit * Decimal(item.quantity) * Decimal(1000)
        )
        gross_qty_milli = _round_half_up_to_int(
            gross_qty_unit * Decimal(item.quantity) * Decimal(1000)
        )
        line_material_cost_cents = unit_material_cost_cents * item.quantity

        bom_lines.append(
            CalculatedBomLine(
                material_id=rule.material_id,
                material_code=rule.material_code,
                material_name=rule.material_name,
                unit_type=rule.unit_type,
                net_qty_milli=net_qty_milli,
                gross_qty_milli=gross_qty_milli,
                unit_cost_snapshot_cents=rule.unit_cost_cents,
                total_cost_cents=line_material_cost_cents,
            )
        )

    target_divisor = BPS_BASE - (
        company.tax_bps + company.commission_bps + company.target_margin_bps
    )
    unit_suggested_price_cents = _ceil_div(
        unit_direct_cost_cents * BPS_BASE,
        target_divisor,
    )
    line_total_suggested_cents = unit_suggested_price_cents * item.quantity
    line_direct_cost_cents = unit_direct_cost_cents * item.quantity

    return CalculatedQuoteItem(
        template_id=tpl.template_id,
        template_name=tpl.template_name,
        item_label=item.item_label,
        width_mm=item.width_mm,
        height_mm=item.height_mm,
        depth_mm=normalized_depth,
        quantity=item.quantity,
        unit_direct_cost_cents=unit_direct_cost_cents,
        unit_suggested_price_cents=unit_suggested_price_cents,
        line_total_suggested_cents=line_total_suggested_cents,
        line_direct_cost_cents=line_direct_cost_cents,
        bom_lines=tuple(bom_lines),
    )


def _consolidate_bom(
    items: list[CalculatedQuoteItem],
) -> tuple[CalculatedBomLine, ...]:
    """Agrupa o consumo bruto e líquido de insumos por material_code para a oficina."""
    grouped: dict[str, CalculatedBomLine] = {}
    for item in items:
        for line in item.bom_lines:
            existing = grouped.get(line.material_code)
            if existing is None:
                grouped[line.material_code] = line
            else:
                grouped[line.material_code] = CalculatedBomLine(
                    material_id=existing.material_id,
                    material_code=existing.material_code,
                    material_name=existing.material_name,
                    unit_type=existing.unit_type,
                    net_qty_milli=existing.net_qty_milli + line.net_qty_milli,
                    gross_qty_milli=existing.gross_qty_milli + line.gross_qty_milli,
                    unit_cost_snapshot_cents=existing.unit_cost_snapshot_cents,
                    total_cost_cents=existing.total_cost_cents + line.total_cost_cents,
                )
    return tuple(sorted(grouped.values(), key=lambda line: line.material_code))


def simulate_quote_preview(
    *,
    company: CompanyPricingParams,
    items: list[QuoteItemInput],
    discount_cents: int = 0,
) -> QuoteSimulationResult:
    """Simula um orçamento completo sem persistência, retornando margem e teto de desconto."""
    _validate_company_params(company)

    if not items:
        raise PricingValidationError("O orçamento deve conter pelo menos 1 item.")
    if isinstance(discount_cents, bool) or not isinstance(discount_cents, int) or discount_cents < 0:
        raise PricingValidationError(
            "O desconto deve ser um valor inteiro em centavos >= 0."
        )

    calculated_items = [_calculate_item(item, company) for item in items]
    bom_summary = _consolidate_bom(calculated_items)

    subtotal_suggested_cents = sum(
        item.line_total_suggested_cents for item in calculated_items
    )
    total_direct_cost_cents = sum(
        item.line_direct_cost_cents for item in calculated_items
    )

    min_deduction_bps = (
        company.tax_bps + company.commission_bps + company.min_margin_bps
    )
    min_divisor = BPS_BASE - min_deduction_bps

    if subtotal_suggested_cents == 0:
        min_allowed_price_cents = 0
        max_discount_cents = 0
    else:
        raw_min_allowed = max(
            1,
            _ceil_div(total_direct_cost_cents * BPS_BASE, min_divisor),
        )
        max_discount_cents = max(0, subtotal_suggested_cents - raw_min_allowed)
        min_allowed_price_cents = subtotal_suggested_cents - max_discount_cents

    total_final_cents = subtotal_suggested_cents - discount_cents

    if total_final_cents <= 0:
        effective_margin_bps = -BPS_BASE
        is_margin_allowed = False
    else:
        gross_margin_bps = (
            (total_final_cents - total_direct_cost_cents) * BPS_BASE
        ) // total_final_cents
        effective_margin_bps = (
            gross_margin_bps - company.tax_bps - company.commission_bps
        )
        is_margin_allowed = effective_margin_bps >= company.min_margin_bps

    tax_amount_cents = (
        _round_half_up_to_int(
            Decimal(total_final_cents) * Decimal(company.tax_bps) / Decimal(BPS_BASE)
        )
        if total_final_cents > 0
        else 0
    )
    commission_amount_cents = (
        _round_half_up_to_int(
            Decimal(total_final_cents)
            * Decimal(company.commission_bps)
            / Decimal(BPS_BASE)
        )
        if total_final_cents > 0
        else 0
    )
    net_profit_cents = (
        total_final_cents
        - total_direct_cost_cents
        - tax_amount_cents
        - commission_amount_cents
    )

    return QuoteSimulationResult(
        items=tuple(calculated_items),
        bom_summary=bom_summary,
        subtotal_suggested_cents=subtotal_suggested_cents,
        discount_cents=discount_cents,
        total_final_cents=total_final_cents,
        total_direct_cost_cents=total_direct_cost_cents,
        tax_bps=company.tax_bps,
        commission_bps=company.commission_bps,
        target_margin_bps=company.target_margin_bps,
        min_margin_bps=company.min_margin_bps,
        effective_margin_bps=effective_margin_bps,
        tax_amount_cents=tax_amount_cents,
        commission_amount_cents=commission_amount_cents,
        net_profit_cents=net_profit_cents,
        max_discount_cents=max_discount_cents,
        min_allowed_price_cents=min_allowed_price_cents,
        is_margin_allowed=is_margin_allowed,
    )


def enforce_margin_guard(simulation: QuoteSimulationResult) -> None:
    """Lança MarginGuardViolationError se o desconto violar a margem mínima travada."""
    if not simulation.is_margin_allowed:
        raise MarginGuardViolationError(
            effective_margin_bps=simulation.effective_margin_bps,
            min_margin_bps=simulation.min_margin_bps,
            max_discount_cents=simulation.max_discount_cents,
            requested_discount_cents=simulation.discount_cents,
        )
