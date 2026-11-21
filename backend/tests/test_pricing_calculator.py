"""Testes unitários do motor determinístico de precificação, BOM e Margin Guard."""

import pytest

from app.modules.pricing_engine.calculator import (
    BomRuleInput,
    CompanyPricingParams,
    MarginGuardViolationError,
    PricingValidationError,
    QuoteItemInput,
    TemplatePricingInput,
    enforce_margin_guard,
    simulate_quote_preview,
)


def _sample_company() -> CompanyPricingParams:
    return CompanyPricingParams(
        tax_bps=600,          # 6%
        commission_bps=500,   # 5%
        target_margin_bps=2500,  # 25% -> divisor = 10000 - 3600 = 6400
        min_margin_bps=1500,  # 15% -> divisor min = 10000 - 2600 = 7400
    )


def _sample_template() -> TemplatePricingInput:
    return TemplatePricingInput(
        template_id=1,
        template_name="Box Vidro Temperado 8mm",
        allow_depth=False,
        min_width_mm=700,
        max_width_mm=3000,
        min_height_mm=1500,
        max_height_mm=2400,
        bom_rules=(
            BomRuleInput(
                material_id=1,
                material_code="VID-TEMP-08",
                material_name="Vidro Temperado Incolor 8mm",
                unit_type="M2",
                unit_cost_cents=22000,  # R$ 220,00 / m2
                quantity_formula="(largura_mm * altura_mm) / 1000000",
                waste_bps=1000,  # 10%
                round_up_unit=False,
            ),
            BomRuleInput(
                material_id=2,
                material_code="KIT-ROLD-01",
                material_name="Kit Roldanas Inox",
                unit_type="UN",
                unit_cost_cents=8500,  # R$ 85,00 / un
                quantity_formula="ceil(largura_mm / 1500)",
                waste_bps=1000,  # 1.0 * 1.10 = 1.10 -> ceil = 2 unidades
                round_up_unit=True,
            ),
        ),
    )


def test_bom_consumption_waste_round_up_and_markup_divisor() -> None:
    company = _sample_company()
    template = _sample_template()

    # 1000 x 2000 mm -> Vidro: 2.00 m2 liq * 1.10 = 2.20 m2 -> 2.20 * 22000 = 48400 cents
    # Kit: ceil(1000/1500) = 1 un liq * 1.10 = 1.10 -> ceil = 2 un -> 2 * 8500 = 17000 cents
    # Custo direto unitário = 48400 + 17000 = 65400 cents
    # Preço sugerido = ceil(65400 * 10000 / 6400) = ceil(102187.5) = 102188 cents
    result = simulate_quote_preview(
        company=company,
        items=[
            QuoteItemInput(
                template=template,
                item_label="Banheiro Social",
                width_mm=1000,
                height_mm=2000,
                quantity=2,
            )
        ],
        discount_cents=0,
    )

    item = result.items[0]
    assert item.unit_direct_cost_cents == 65400
    assert item.unit_suggested_price_cents == 102188
    assert item.line_total_suggested_cents == 204376
    assert result.total_direct_cost_cents == 130800
    assert result.subtotal_suggested_cents == 204376
    assert result.total_final_cents == 204376
    assert result.is_margin_allowed is True
    assert result.effective_margin_bps >= company.target_margin_bps

    # Confere quantidades em mili-unidades na BOM da linha (qty=2)
    vidro_line = next(l for l in item.bom_lines if l.material_code == "VID-TEMP-08")
    kit_line = next(l for l in item.bom_lines if l.material_code == "KIT-ROLD-01")
    assert vidro_line.net_qty_milli == 4000
    assert vidro_line.gross_qty_milli == 4400
    assert kit_line.net_qty_milli == 2000
    assert kit_line.gross_qty_milli == 4000


def test_exact_margin_guard_boundary_on_max_discount() -> None:
    company = _sample_company()
    template = _sample_template()
    item = QuoteItemInput(
        template=template,
        item_label="Suíte",
        width_mm=1200,
        height_mm=2000,
        quantity=1,
    )

    base = simulate_quote_preview(company=company, items=[item], discount_cents=0)
    max_disc = base.max_discount_cents
    assert max_disc > 0

    # Exatamente no limite máximo: deve ser permitido e atingir >= min_margin_bps
    at_limit = simulate_quote_preview(
        company=company,
        items=[item],
        discount_cents=max_disc,
    )
    assert at_limit.is_margin_allowed is True
    assert at_limit.effective_margin_bps >= company.min_margin_bps
    enforce_margin_guard(at_limit)

    # 1 centavo acima do teto: deve violar a trava de margem
    over_limit = simulate_quote_preview(
        company=company,
        items=[item],
        discount_cents=max_disc + 1,
    )
    assert over_limit.is_margin_allowed is False
    assert over_limit.effective_margin_bps < company.min_margin_bps

    with pytest.raises(MarginGuardViolationError) as exc_info:
        enforce_margin_guard(over_limit)

    assert exc_info.value.max_discount_cents == max_disc
    assert exc_info.value.requested_discount_cents == max_disc + 1


def test_dimension_bounds_and_depth_validation() -> None:
    company = _sample_company()
    template = _sample_template()

    with pytest.raises(PricingValidationError):
        simulate_quote_preview(
            company=company,
            items=[
                QuoteItemInput(
                    template=template,
                    item_label="Fora da largura mínima",
                    width_mm=500,
                    height_mm=2000,
                    quantity=1,
                )
            ],
        )

    with pytest.raises(PricingValidationError):
        simulate_quote_preview(
            company=company,
            items=[
                QuoteItemInput(
                    template=template,
                    item_label="Fora da altura máxima",
                    width_mm=1000,
                    height_mm=2600,
                    quantity=1,
                )
            ],
        )

    depth_template = TemplatePricingInput(
        template_id=2,
        template_name="Armário MDF",
        allow_depth=True,
        min_width_mm=400,
        max_width_mm=3000,
        min_height_mm=400,
        max_height_mm=2700,
        bom_rules=(
            BomRuleInput(
                material_id=3,
                material_code="MDF-18",
                material_name="Chapa MDF 18mm",
                unit_type="M2",
                unit_cost_cents=12000,
                quantity_formula="((largura_mm * altura_mm) + (2 * altura_mm * profundidade_mm)) / 1000000",
                waste_bps=1500,
                round_up_unit=False,
            ),
        ),
    )

    with pytest.raises(PricingValidationError):
        simulate_quote_preview(
            company=company,
            items=[
                QuoteItemInput(
                    template=depth_template,
                    item_label="Sem profundidade",
                    width_mm=800,
                    height_mm=2000,
                    depth_mm=0,
                    quantity=1,
                )
            ],
        )


def test_company_params_deduction_limit() -> None:
    bad_company = CompanyPricingParams(
        tax_bps=3000,
        commission_bps=3000,
        target_margin_bps=3500,  # total = 9500 >= 9500
        min_margin_bps=1000,
    )
    with pytest.raises(PricingValidationError):
        simulate_quote_preview(
            company=bad_company,
            items=[
                QuoteItemInput(
                    template=_sample_template(),
                    item_label="Box",
                    width_mm=1000,
                    height_mm=2000,
                    quantity=1,
                )
            ],
        )
