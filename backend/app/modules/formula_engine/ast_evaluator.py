"""Avaliador seguro de fórmulas paramétricas usando Python AST (sem eval())."""

from __future__ import annotations

import ast
import math
from collections.abc import Mapping
from decimal import (
    Decimal,
    DivisionByZero,
    InvalidOperation,
    Overflow,
    ROUND_CEILING,
    ROUND_FLOOR,
    ROUND_HALF_UP,
)

from app.config import settings

MAX_FORMULA_LENGTH = settings.MAX_FORMULA_LENGTH

ALLOWED_VARIABLES: frozenset[str] = frozenset(
    {
        "largura_mm",
        "altura_mm",
        "profundidade_mm",
        "quantidade",
    }
)

ALLOWED_FUNCTIONS: frozenset[str] = frozenset(
    {
        "ceil",
        "floor",
        "min",
        "max",
        "round",
    }
)


class FormulaValidationError(ValueError):
    """Erro lançado quando uma fórmula paramétrica é inválida ou insegura."""


def _validate_ast_node(node: ast.AST) -> None:
    """Valida recursivamente a árvore AST garantindo apenas operações seguras."""
    if isinstance(node, ast.Expression):
        _validate_ast_node(node.body)
        return

    if isinstance(node, ast.BinOp):
        if not isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
            raise FormulaValidationError(
                f"Operador aritmético não permitido: {type(node.op).__name__}."
            )
        _validate_ast_node(node.left)
        _validate_ast_node(node.right)
        return

    if isinstance(node, ast.UnaryOp):
        if not isinstance(node.op, (ast.UAdd, ast.USub)):
            raise FormulaValidationError(
                f"Operador unário não permitido: {type(node.op).__name__}."
            )
        _validate_ast_node(node.operand)
        return

    if isinstance(node, ast.Constant):
        # bool herda de int em Python; deve ser rejeitado explicitamente.
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise FormulaValidationError(
                "Apenas constantes numéricas (int/float) são permitidas."
            )
        if isinstance(node.value, float) and not math.isfinite(node.value):
            raise FormulaValidationError("Constantes numéricas devem ser finitas.")
        return

    if isinstance(node, ast.Name):
        if node.id not in ALLOWED_VARIABLES:
            allowed = ", ".join(sorted(ALLOWED_VARIABLES))
            raise FormulaValidationError(
                f"Variável '{node.id}' não permitida. Use apenas: {allowed}."
            )
        return

    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name):
            raise FormulaValidationError(
                "Chamadas de método ou acesso a atributos não são permitidos."
            )
        func_name = node.func.id
        if func_name not in ALLOWED_FUNCTIONS:
            allowed_funcs = ", ".join(sorted(ALLOWED_FUNCTIONS))
            raise FormulaValidationError(
                f"Função '{func_name}' não permitida. Permitidas: {allowed_funcs}."
            )
        if node.keywords:
            raise FormulaValidationError(
                "Argumentos nomeados não são permitidos em chamadas de função."
            )
        if any(isinstance(arg, ast.Starred) for arg in node.args):
            raise FormulaValidationError(
                "Expansão de argumentos (*args) não é permitida."
            )
        argc = len(node.args)
        if func_name in ("ceil", "floor") and argc != 1:
            raise FormulaValidationError(
                f"Função '{func_name}' exige exatamente 1 argumento."
            )
        if func_name == "round" and argc not in (1, 2):
            raise FormulaValidationError(
                "Função 'round' exige 1 ou 2 argumentos."
            )
        if func_name in ("min", "max") and argc < 2:
            raise FormulaValidationError(
                f"Função '{func_name}' exige pelo menos 2 argumentos."
            )
        for arg in node.args:
            _validate_ast_node(arg)
        return

    raise FormulaValidationError(
        f"Estrutura não permitida na fórmula: {type(node).__name__}."
    )


def _parse_and_validate(expression: str) -> ast.Expression:
    """Faz parsing seguro de uma expressão e valida toda a AST."""
    if not isinstance(expression, str):
        raise FormulaValidationError("A fórmula deve ser uma string.")
    stripped = expression.strip()
    if not stripped:
        raise FormulaValidationError("A fórmula não pode estar vazia.")
    max_len = settings.MAX_FORMULA_LENGTH
    if len(stripped) > max_len:
        raise FormulaValidationError(
            f"Fórmula excede o limite de {max_len} caracteres."
        )

    try:
        tree = ast.parse(stripped, mode="eval")
    except SyntaxError as exc:
        raise FormulaValidationError(f"Erro de sintaxe na fórmula: {exc.msg}") from exc
    except (RecursionError, MemoryError) as exc:
        raise FormulaValidationError("Fórmula excessivamente complexa.") from exc

    _validate_ast_node(tree)
    return tree


def validate_formula_syntax(expression: str) -> None:
    """Valida apenas sintaxe e whitelist AST da fórmula."""
    _parse_and_validate(expression)


def _round_decimal(value: Decimal, ndigits: int) -> Decimal:
    """Arredonda um Decimal usando ROUND_HALF_UP suportando ndigits positivos, zero ou negativos."""
    if abs(ndigits) > 12:
        raise FormulaValidationError("Precisão de 'round' fora do intervalo [-12, 12].")
    if ndigits == 0:
        return value.to_integral_value(rounding=ROUND_HALF_UP)
    if ndigits > 0:
        quantum = Decimal(1) / (Decimal(10) ** ndigits)
        return value.quantize(quantum, rounding=ROUND_HALF_UP)
    scale = Decimal(10) ** (-ndigits)
    return (value / scale).to_integral_value(rounding=ROUND_HALF_UP) * scale


def _eval_node(node: ast.AST, context: Mapping[str, Decimal]) -> Decimal:
    """Avalia recursivamente uma AST já validada usando aritmética Decimal."""
    if isinstance(node, ast.Expression):
        return _eval_node(node.body, context)

    if isinstance(node, ast.Constant):
        return Decimal(str(node.value))

    if isinstance(node, ast.Name):
        if node.id not in context:
            raise FormulaValidationError(
                f"Variável '{node.id}' não informada no contexto de cálculo."
            )
        return context[node.id]

    if isinstance(node, ast.UnaryOp):
        operand = _eval_node(node.operand, context)
        if isinstance(node.op, ast.UAdd):
            return +operand
        if isinstance(node.op, ast.USub):
            return -operand

    if isinstance(node, ast.BinOp):
        left = _eval_node(node.left, context)
        right = _eval_node(node.right, context)
        try:
            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
            if isinstance(node.op, ast.Div):
                if right == Decimal(0):
                    raise FormulaValidationError("Divisão por zero na fórmula.")
                return left / right
        except (DivisionByZero, InvalidOperation, Overflow) as exc:
            raise FormulaValidationError(
                f"Operação aritmética inválida na fórmula: {exc}"
            ) from exc

    if isinstance(node, ast.Call):
        assert isinstance(node.func, ast.Name)
        func_name = node.func.id
        args = [_eval_node(arg, context) for arg in node.args]

        if func_name == "ceil":
            return args[0].to_integral_value(rounding=ROUND_CEILING)
        if func_name == "floor":
            return args[0].to_integral_value(rounding=ROUND_FLOOR)
        if func_name == "min":
            return min(args)
        if func_name == "max":
            return max(args)
        if func_name == "round":
            if len(args) == 1:
                return _round_decimal(args[0], 0)
            ndigits_dec = args[1]
            if ndigits_dec != ndigits_dec.to_integral_value():
                raise FormulaValidationError(
                    "O segundo argumento de 'round' deve ser um número inteiro."
                )
            return _round_decimal(args[0], int(ndigits_dec))

    raise FormulaValidationError("Nó AST inesperado durante avaliação.")


def evaluate_formula(
    expression: str,
    context: Mapping[str, int],
    *,
    require_positive: bool = True,
) -> Decimal:
    """
    Avalia deterministicamente uma fórmula paramétrica usando AST restrita e Decimal.

    Args:
        expression: Expressão matemática usando variáveis e funções permitidas.
        context: Mapa de variáveis inteiras em milímetros / quantidade.
        require_positive: Quando True, exige resultado estritamente positivo (> 0).
    """
    tree = _parse_and_validate(expression)

    decimal_context: dict[str, Decimal] = {}
    for key, value in context.items():
        if key not in ALLOWED_VARIABLES:
            raise FormulaValidationError(f"Variável de contexto inválida: '{key}'.")
        if isinstance(value, bool) or not isinstance(value, int):
            raise FormulaValidationError(
                f"Variável '{key}' deve ser um inteiro."
            )
        decimal_context[key] = Decimal(value)

    result = _eval_node(tree, decimal_context)
    if not result.is_finite():
        raise FormulaValidationError("Resultado numérico da fórmula não é finito.")
    if require_positive and result <= Decimal(0):
        raise FormulaValidationError(
            "O resultado da fórmula de consumo deve ser maior que zero."
        )
    return result
