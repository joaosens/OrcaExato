"""Testes unitários e de segurança do avaliador AST de fórmulas paramétricas."""

from decimal import Decimal
import pytest

from app.modules.formula_engine.ast_evaluator import (
    FormulaValidationError,
    evaluate_formula,
    validate_formula_syntax,
)

DEFAULT_CTX = {
    "largura_mm": 1200,
    "altura_mm": 2100,
    "profundidade_mm": 600,
    "quantidade": 1,
}


def test_valid_area_and_linear_formulas() -> None:
    area = evaluate_formula("(largura_mm * altura_mm) / 1000000", DEFAULT_CTX)
    assert area == Decimal("2.52")

    perimeter = evaluate_formula("((largura_mm * 2) + (altura_mm * 2)) / 1000", DEFAULT_CTX)
    assert perimeter == Decimal("6.6")


def test_valid_whitelisted_functions_and_unary_ops() -> None:
    hinges = evaluate_formula("ceil(altura_mm / 600) * 2", DEFAULT_CTX)
    assert hinges == Decimal("8")

    floored = evaluate_formula("floor(largura_mm / 500)", DEFAULT_CTX)
    assert floored == Decimal("2")

    bounded = evaluate_formula("max(2, min(largura_mm / 300, 3))", DEFAULT_CTX)
    assert bounded == Decimal("3")

    rounded = evaluate_formula("round((largura_mm + 125) / 1000, 2)", DEFAULT_CTX)
    assert rounded == Decimal("1.33")

    unary = evaluate_formula("+largura_mm / 1000 - (-0.3)", DEFAULT_CTX)
    assert unary == Decimal("1.5")


@pytest.mark.parametrize(
    "malicious_expr",
    [
        "__import__('os').system('ls')",
        "().__class__.__bases__[0].__subclasses__()",
        "eval('1 + 1')",
        "exec('import os')",
        "open('/etc/passwd').read()",
        "lambda x: x",
        "[x for x in range(10)]",
        "largura_mm ** 999999",
        "largura_mm // 10",
        "largura_mm % 10",
        "True + 1",
        "'123'",
        "desconhecida + 1",
        "largura_mm.bit_length()",
        "round(largura_mm, ndigits=1)",
        "min(*[1, 2])",
        "largura_mm if largura_mm > 0 else 1",
        "largura_mm > 100",
        "ceil(1, 2)",
        "min(1)",
        "",
        "   ",
    ],
)
def test_malicious_or_disallowed_expressions_fail_safely(malicious_expr: str) -> None:
    with pytest.raises(FormulaValidationError):
        validate_formula_syntax(malicious_expr)

    with pytest.raises(FormulaValidationError):
        evaluate_formula(malicious_expr, DEFAULT_CTX)


def test_formula_length_limit() -> None:
    too_long = "1 + " * 100 + "1"
    assert len(too_long) > 300
    with pytest.raises(FormulaValidationError):
        evaluate_formula(too_long, DEFAULT_CTX)


def test_division_by_zero_and_non_positive_result() -> None:
    with pytest.raises(FormulaValidationError):
        evaluate_formula("largura_mm / 0", DEFAULT_CTX)

    with pytest.raises(FormulaValidationError):
        evaluate_formula("largura_mm - 1200", DEFAULT_CTX, require_positive=True)

    with pytest.raises(FormulaValidationError):
        evaluate_formula("-largura_mm / 1000", DEFAULT_CTX, require_positive=True)

    zero_allowed = evaluate_formula(
        "largura_mm - 1200",
        DEFAULT_CTX,
        require_positive=False,
    )
    assert zero_allowed == Decimal("0")


def test_invalid_context_values_rejected() -> None:
    with pytest.raises(FormulaValidationError):
        evaluate_formula("largura_mm / 1000", {"largura_mm": True})  # type: ignore[dict-item]

    with pytest.raises(FormulaValidationError):
        evaluate_formula("largura_mm / 1000", {"outra_var": 1000})
