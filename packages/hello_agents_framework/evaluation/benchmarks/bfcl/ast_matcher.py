"""Safe AST equivalence for BFCL function calls."""

from __future__ import annotations

import ast
import math
import operator
from collections.abc import Mapping, Sequence
from typing import Any

BINARY_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
UNARY_OPERATORS = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _function_name(node: ast.expr) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return f"{_function_name(node.value)}.{node.attr}"
    raise ValueError("function target must be a name or dotted name.")


def _canonicalize_value(node: ast.expr) -> Any:
    if isinstance(node, ast.Constant) and type(node.value) in {
        str,
        int,
        float,
        bool,
        type(None),
    }:
        return node.value
    if isinstance(node, ast.List):
        return [_canonicalize_value(item) for item in node.elts]
    if isinstance(node, ast.Tuple):
        return tuple(_canonicalize_value(item) for item in node.elts)
    if isinstance(node, ast.Dict):
        if any(key is None for key in node.keys):
            raise ValueError("expanded dictionaries are not supported.")
        return {
            _canonicalize_value(key): _canonicalize_value(value)
            for key, value in zip(node.keys, node.values, strict=True)
            if key is not None
        }
    if isinstance(node, ast.UnaryOp) and type(node.op) in UNARY_OPERATORS:
        value = _canonicalize_value(node.operand)
        if type(value) not in {int, float}:
            raise ValueError("unary arithmetic requires a number.")
        return UNARY_OPERATORS[type(node.op)](value)
    if isinstance(node, ast.BinOp) and type(node.op) in BINARY_OPERATORS:
        left = _canonicalize_value(node.left)
        right = _canonicalize_value(node.right)
        if type(left) not in {int, float} or type(right) not in {int, float}:
            raise ValueError("binary arithmetic requires numbers.")
        if isinstance(node.op, ast.Pow) and abs(right) > 10:
            raise ValueError("arithmetic exponent is too large.")
        result = BINARY_OPERATORS[type(node.op)](left, right)
        if not math.isfinite(result) or abs(result) > 1e100:
            raise ValueError("arithmetic result is outside the supported range.")
        return result
    raise ValueError("arguments must contain literals or bounded arithmetic.")


def canonicalize_call(expression: str | Mapping[str, Any]) -> dict[str, Any]:
    """Return one comparable call without executing generated code."""
    if isinstance(expression, Mapping):
        if set(expression) != {"name", "arguments"}:
            raise ValueError("function-call objects require name and arguments.")
        name = expression["name"]
        arguments = expression["arguments"]
        if not isinstance(name, str) or not name.strip():
            raise ValueError("function name must be a non-empty string.")
        if not isinstance(arguments, Mapping):
            raise TypeError("function arguments must be an object.")
        return {"name": name, "arguments": dict(arguments)}

    if not isinstance(expression, str) or not expression.strip():
        raise ValueError("function call must be a non-empty string or object.")
    if len(expression) > 500:
        raise ValueError("function call is too long.")
    try:
        tree = ast.parse(expression.strip(), mode="eval")
    except SyntaxError as exc:
        raise ValueError("invalid function-call syntax.") from exc
    if sum(1 for _ in ast.walk(tree)) > 100:
        raise ValueError("function call is too complex.")
    parsed = tree.body
    if not isinstance(parsed, ast.Call):
        raise TypeError("expression must contain exactly one function call.")
    if parsed.args:
        raise ValueError("BFCL calls require named arguments.")
    if any(keyword.arg is None for keyword in parsed.keywords):
        raise ValueError("expanded keyword arguments are not supported.")
    return {
        "name": _function_name(parsed.func),
        "arguments": {
            keyword.arg: _canonicalize_value(keyword.value)
            for keyword in parsed.keywords
            if keyword.arg is not None
        },
    }


def match_call_lists(
    predicted: Sequence[str | Mapping[str, Any]],
    expected: Sequence[str | Mapping[str, Any]],
) -> bool:
    """Match equal-size call collections without considering call order."""
    try:
        unmatched = [canonicalize_call(call) for call in predicted]
        expected_calls = [canonicalize_call(call) for call in expected]
    except (ArithmeticError, TypeError, ValueError):
        return False
    for expected_call in expected_calls:
        try:
            unmatched.remove(expected_call)
        except ValueError:
            return False
    return not unmatched


__all__ = ["canonicalize_call", "match_call_lists"]
