"""Monthly budget calculation service backed by Decimal precision."""

from decimal import Decimal
from typing import Any, Dict, List, Optional

from database.db import (
    get_budgets_by_user_month,
    get_user_category_breakdown,
)
from utils.money import ZERO, format_inr, pct_share, quantize_money, sum_decimals
from utils.validators import (
    CATEGORY_KEY_MAP,
    OVERALL_BUDGET_KEY,
    normalize_category_key,
    resolve_month_key,
)


def build_budget_overview(
    user_id: int,
    month_key: Optional[str] = None,
    *,
    prefetched_category_rows: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """Calculate live monthly budget usage, warnings, and remaining limits from actual expenses."""
    resolved_month, start_iso, end_iso, month_label = resolve_month_key(month_key)
    budget_rows = get_budgets_by_user_month(user_id, resolved_month)
    cat_rows = (
        prefetched_category_rows
        if prefetched_category_rows is not None
        else get_user_category_breakdown(user_id, start_date=start_iso, end_date=end_iso)
    )

    total_month_spent_dec = sum_decimals(row["total"] for row in cat_rows)
    spend_by_key: Dict[str, Decimal] = {}
    spend_by_lower: Dict[str, Decimal] = {}

    for row in cat_rows:
        amt_dec = quantize_money(row["total"])
        cat_name = str(row["category"] or "")
        cat_key = normalize_category_key(cat_name)
        spend_by_key[cat_key] = spend_by_key.get(cat_key, ZERO) + amt_dec
        lower_name = cat_name.strip().lower()
        spend_by_lower[lower_name] = spend_by_lower.get(lower_name, ZERO) + amt_dec

    items: List[Dict[str, Any]] = []
    overall_row = None
    allocated_limit_dec = ZERO
    allocated_spent_dec = ZERO
    warnings_count = 0
    exceeded_count = 0

    for row in budget_rows:
        cat_raw = str(row["category"] or "").strip()
        is_overall = cat_raw == OVERALL_BUDGET_KEY
        limit_dec = quantize_money(row["amount_limit"])

        if is_overall:
            overall_row = row
            spent_dec = total_month_spent_dec
            cat_key = "default"
            display_label = "Overall Monthly Budget"
        else:
            cat_key = normalize_category_key(cat_raw)
            display_label = cat_raw
            if cat_key != "other" and cat_raw.lower() in CATEGORY_KEY_MAP:
                spent_dec = spend_by_key.get(cat_key, ZERO)
            elif cat_raw.lower() in spend_by_lower:
                spent_dec = spend_by_lower[cat_raw.lower()]
            else:
                spent_dec = spend_by_key.get(cat_key, ZERO)
            allocated_limit_dec += limit_dec
            allocated_spent_dec += spent_dec

        pct_used = pct_share(spent_dec, limit_dec) if limit_dec > ZERO else 0.0

        remaining_dec = quantize_money(limit_dec - spent_dec)
        is_over = limit_dec > ZERO and spent_dec > limit_dec
        if is_over:
            status = "exceeded"
            exceeded_count += 1
        elif pct_used >= 75.0:
            status = "warn"
            warnings_count += 1
        else:
            status = "ok"

        items.append(
            {
                "id": int(row["id"]),
                "category": cat_raw,
                "label": display_label,
                "category_key": cat_key,
                "is_overall": is_overall,
                "month": resolved_month,
                "amount_limit": float(limit_dec),
                "formatted_limit": format_inr(limit_dec),
                "spent": float(spent_dec),
                "formatted_spent": format_inr(spent_dec),
                "remaining": float(remaining_dec),
                "formatted_remaining": format_inr(abs(remaining_dec)),
                "is_over": is_over,
                "pct_used": pct_used,
                "bar_pct": round(min(100.0, pct_used), 1) if limit_dec > ZERO else 0.0,
                "status": status,
            }
        )

    if overall_row is not None:
        eff_limit_dec = quantize_money(overall_row["amount_limit"])
        eff_spent_dec = total_month_spent_dec
        if eff_limit_dec > ZERO and eff_spent_dec > eff_limit_dec:
            overall_status = "exceeded"
        elif eff_limit_dec > ZERO and ((eff_spent_dec / eff_limit_dec) * Decimal("100")) >= Decimal("75"):
            overall_status = "warn"
        else:
            overall_status = "ok"
    elif allocated_limit_dec > ZERO:
        eff_limit_dec = allocated_limit_dec
        eff_spent_dec = allocated_spent_dec
        if eff_spent_dec > eff_limit_dec:
            overall_status = "exceeded"
        elif ((eff_spent_dec / eff_limit_dec) * Decimal("100")) >= Decimal("75"):
            overall_status = "warn"
        else:
            overall_status = "ok"
    else:
        eff_limit_dec = ZERO
        eff_spent_dec = total_month_spent_dec
        overall_status = "unset"

    eff_pct = pct_share(eff_spent_dec, eff_limit_dec) if eff_limit_dec > ZERO else 0.0
    eff_remaining_dec = quantize_money(eff_limit_dec - eff_spent_dec)

    return {
        "month": resolved_month,
        "month_label": month_label,
        "overall": {
            "budget_id": int(overall_row["id"]) if overall_row is not None else None,
            "has_explicit_overall": overall_row is not None,
            "limit": float(eff_limit_dec),
            "formatted_limit": format_inr(eff_limit_dec),
            "spent": float(eff_spent_dec),
            "formatted_spent": format_inr(eff_spent_dec),
            "remaining": float(eff_remaining_dec),
            "formatted_remaining": format_inr(abs(eff_remaining_dec)),
            "is_over": eff_limit_dec > ZERO and eff_spent_dec > eff_limit_dec,
            "pct_used": eff_pct,
            "bar_pct": round(min(100.0, eff_pct), 1) if eff_limit_dec > ZERO else 0.0,
            "status": overall_status,
            "allocated_categories_total": float(allocated_limit_dec),
            "formatted_allocated_categories_total": format_inr(allocated_limit_dec),
            "total_month_spent": float(total_month_spent_dec),
            "formatted_total_month_spent": format_inr(total_month_spent_dec),
        },
        "items": items,
        "warnings_count": warnings_count,
        "exceeded_count": exceeded_count,
    }
