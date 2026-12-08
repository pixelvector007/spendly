"""Exact Decimal financial arithmetic and INR formatting utilities."""

from decimal import Decimal, InvalidOperation, ROUND_HALF_EVEN
from typing import Any, Iterable

ZERO = Decimal("0.00")
CENT = Decimal("0.01")


def to_decimal(value: Any, *, allow_none: bool = False) -> Decimal:
    """Safely convert numeric or string input to a finite Decimal, rejecting booleans."""
    if value is None:
        if allow_none:
            return ZERO
        raise ValueError("Amount is required.")
    if isinstance(value, bool):
        raise ValueError("Invalid boolean numeric value.")

    if isinstance(value, Decimal):
        dec = value
    elif isinstance(value, int):
        dec = Decimal(value)
    elif isinstance(value, float):
        if str(value).lower() in {"nan", "inf", "-inf"}:
            raise ValueError("Amount must be a finite number.")
        dec = Decimal(str(value))
    else:
        raw = str(value).strip()
        if not raw:
            raise ValueError("Amount is required.")
        try:
            dec = Decimal(raw)
        except InvalidOperation as exc:
            raise ValueError("Invalid numeric format.") from exc

    if not dec.is_finite():
        raise ValueError("Amount must be a finite number.")
    return dec


def quantize_money(value: Any) -> Decimal:
    """Round any valid numeric amount to exact paise (2 decimal places, half-up)."""
    return to_decimal(value, allow_none=True).quantize(CENT, rounding=ROUND_HALF_EVEN)


def sum_decimals(values: Iterable[Any]) -> Decimal:
    """Compute an exact quantized Decimal sum over an iterable of amounts."""
    total = ZERO
    for val in values:
        total += to_decimal(val, allow_none=True)
    return total.quantize(CENT, rounding=ROUND_HALF_EVEN)


def pct_share(part: Any, total: Any) -> float:
    """Return a percentage rounded cleanly to 1 decimal place using Decimal math."""
    total_d = to_decimal(total, allow_none=True)
    if total_d <= Decimal("0"):
        return 0.0
    part_d = to_decimal(part, allow_none=True)
    pct = ((part_d / total_d) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_EVEN)
    return float(pct)


def format_inr(amount: Any) -> str:
    """Format a numeric or Decimal amount in INR currency (e.g. ₹1,250.00)."""
    dec = quantize_money(amount)
    if dec < Decimal("0"):
        return f"-₹{abs(dec):,.2f}"
    return f"₹{dec:,.2f}"


def format_compact_inr(amount: Any) -> str:
    """Format an INR amount compactly for calendar day cells and micro-labels."""
    num = float(quantize_money(amount))
    if num >= 100000:
        val = f"{num / 100000:.1f}".rstrip("0").rstrip(".")
        return f"₹{val}L"
    if num >= 1000:
        val = f"{num / 1000:.1f}".rstrip("0").rstrip(".")
        return f"₹{val}k"
    return f"₹{round(num):,}"
