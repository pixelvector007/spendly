"""Unified Decimal-backed analytics, spending card, insights, and recap service."""

from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_EVEN
from typing import Any, Dict, List, Optional, Tuple

from database.db import (
    generate_default_expense_title,
    get_recent_expenses_by_user,
    get_user_category_breakdown,
    get_user_daily_category_activity,
    get_user_largest_expense,
    get_user_monthly_spending_timeline,
    get_user_spending_timeline,
    get_user_weekly_spending_timeline,
)
from services.budget_service import build_budget_overview
from services.expense_service import format_transaction_row
from services.recurring_service import build_recurring_overview
from utils.formatting import format_display_date
from utils.money import ZERO, format_compact_inr, format_inr, pct_share, quantize_money, sum_decimals
from utils.validators import normalize_category_key, parse_iso_date, resolve_month_key

SPENDING_CARD_PALETTE = {
    "entertainment": ((175, 82, 222), (210, 142, 248)),
    "food": ((255, 149, 0), (255, 186, 74)),
    "shopping": ((255, 55, 118), (255, 114, 158)),
    "transport": ((10, 132, 255), (78, 168, 255)),
    "travel": ((94, 92, 230), (138, 136, 248)),
    "health": ((48, 209, 88), (94, 232, 132)),
    "education": ((50, 210, 235), (112, 228, 248)),
    "bills": ((255, 214, 10), (255, 232, 102)),
    "groceries": ((20, 184, 152), (82, 214, 182)),
    "personal-care": ((255, 107, 94), (255, 148, 138)),
    "other": ((142, 142, 147), (178, 178, 184)),
    "default": ((203, 213, 225), (226, 232, 240)),
}

SPENDING_CARD_ANCHORS = (
    (24, 28),
    (80, 24),
    (32, 82),
    (80, 78),
    (55, 52),
    (52, 16),
)


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _rgba(rgb: Tuple[int, int, int], alpha: float) -> str:
    r, g, b = rgb
    return f"rgba({int(r)}, {int(g)}, {int(b)}, {round(alpha, 3)})"


def _mix_over_pearl(rgb: Tuple[int, int, int], weight: float, pearl: Tuple[int, int, int] = (248, 250, 253)) -> Tuple[int, int, int]:
    return tuple(round(pearl[i] * (1.0 - weight) + rgb[i] * weight) for i in range(3))


def _make_card_slot(anchor_idx: int, rgb: Tuple[int, int, int], alpha: float, rx: float, category_key: str = "default") -> Dict[str, Any]:
    x, y = SPENDING_CARD_ANCHORS[anchor_idx]
    clamped_rx = round(_clamp(rx, 0, 96))
    clamped_ry = round(_clamp(clamped_rx * 1.16, 0, 110))
    return {
        "slot": anchor_idx + 1,
        "key": category_key,
        "x": x,
        "y": y,
        "rx": clamped_rx,
        "ry": clamped_ry,
        "color": _rgba(rgb, alpha),
        "mid": _rgba(rgb, alpha * 0.44),
        "alpha": round(alpha, 3),
    }


def format_category_breakdown(rows: List[Any]) -> Tuple[List[Dict[str, Any]], float]:
    """Build sorted category breakdown dicts with exact Decimal percentages from DB rows."""
    total_spent_dec = sum_decimals(row["total"] for row in rows)
    categories: List[Dict[str, Any]] = []
    for row in rows:
        amount_dec = quantize_money(row["total"])
        categories.append(
            {
                "category": row["category"],
                "key": normalize_category_key(row["category"]),
                "count": int(row["count"]),
                "total": float(amount_dec),
                "pct": pct_share(amount_dec, total_spent_dec),
                "formatted_total": format_inr(amount_dec),
            }
        )
    return categories, float(total_spent_dec)


def build_spending_card_data(
    categories: List[Dict[str, Any]],
    total_spent: float,
    period: str = "all",
    period_label: str = "All time",
) -> Dict[str, Any]:
    """Compute proportional category weights and multi-radial gradient slots for the spending card."""
    aggregated: Dict[str, Dict[str, Any]] = {}
    for item in categories:
        amount_dec = quantize_money(item.get("total", 0.0) or 0.0)
        if amount_dec <= ZERO:
            continue
        key = item.get("key") or normalize_category_key(item.get("category"))
        if key not in SPENDING_CARD_PALETTE:
            key = "other"
        entry = aggregated.get(key)
        if entry is None:
            aggregated[key] = {
                "key": key,
                "category": item.get("category") or key.title(),
                "total_dec": amount_dec,
                "count": int(item.get("count", 0) or 0),
                "_top_amount": amount_dec,
            }
        else:
            entry["total_dec"] += amount_dec
            entry["count"] += int(item.get("count", 0) or 0)
            if amount_dec > entry["_top_amount"]:
                entry["category"] = item.get("category") or entry["category"]
                entry["_top_amount"] = amount_dec

    total_amount_dec = sum_decimals(entry["total_dec"] for entry in aggregated.values())
    total_spent_dec = quantize_money(total_spent)
    if total_amount_dec <= ZERO or total_spent_dec <= ZERO:
        empty_slots = [
            _make_card_slot(0, (203, 213, 225), 0.52, 76, "default"),
            _make_card_slot(1, (226, 232, 240), 0.62, 72, "default"),
            _make_card_slot(2, (186, 196, 212), 0.36, 62, "default"),
            _make_card_slot(3, (241, 245, 249), 0.58, 64, "default"),
            _make_card_slot(4, (255, 255, 255), 0.0, 0, "default"),
            _make_card_slot(5, (255, 255, 255), 0.0, 0, "default"),
        ]
        return {
            "is_empty": True,
            "period": period,
            "period_label": period_label,
            "total_spent": 0.0,
            "formatted_total_spent": format_inr(ZERO),
            "dominant_category_key": "default",
            "dominant_category_name": None,
            "dominant_category_share": 0.0,
            "base_start": "rgba(248, 249, 252, 0.98)",
            "base_end": "rgba(235, 239, 246, 0.96)",
            "glow_color": "rgba(148, 163, 184, 0.24)",
            "dominant_dot": "rgba(100, 116, 139, 0.85)",
            "categories": [],
            "slots": empty_slots,
        }

    ordered = sorted(aggregated.values(), key=lambda entry: (-entry["total_dec"], entry["category"]))
    groups = []
    for entry in ordered:
        share_float = float(entry["total_dec"] / total_amount_dec)
        groups.append(
            {
                "key": entry["key"],
                "category": entry["category"],
                "count": entry["count"],
                "total": float(entry["total_dec"]),
                "share": round(share_float, 4),
                "pct": pct_share(entry["total_dec"], total_amount_dec),
                "formatted_total": format_inr(entry["total_dec"]),
            }
        )

    dominant = groups[0]
    dom_key = dominant["key"]
    dom_primary, dom_tint = SPENDING_CARD_PALETTE.get(dom_key, SPENDING_CARD_PALETTE["other"])
    top_share = dominant["share"]

    slots_by_anchor: Dict[int, Dict[str, Any]] = {}
    if len(groups) == 1:
        slots_by_anchor[0] = _make_card_slot(0, dom_primary, 0.76, 88, dom_key)
        slots_by_anchor[1] = _make_card_slot(1, dom_tint, 0.62, 76, dom_key)
        slots_by_anchor[2] = _make_card_slot(2, dom_primary, 0.54, 72, dom_key)
        slots_by_anchor[3] = _make_card_slot(3, dom_tint, 0.42, 62, dom_key)
    else:
        dom_alpha = _clamp(0.42 + top_share * 0.42, 0.46, 0.80)
        dom_rx = _clamp(54 + top_share * 42, 56, 94)
        slots_by_anchor[0] = _make_card_slot(0, dom_primary, dom_alpha, dom_rx, dom_key)

        if top_share >= 0.40:
            echo_alpha = _clamp(0.26 + (top_share - 0.35) * 0.62, 0.28, 0.62)
            echo_rx = _clamp(46 + top_share * 34, 48, 78)
            slots_by_anchor[2] = _make_card_slot(2, dom_tint, echo_alpha, echo_rx, dom_key)

        if top_share >= 0.68:
            second_echo_alpha = _clamp(0.28 + (top_share - 0.60) * 0.72, 0.30, 0.60)
            echo_anchor = 1 if len(groups) == 2 else 4
            echo_size = 68 if len(groups) == 2 else 64
            slots_by_anchor[echo_anchor] = _make_card_slot(echo_anchor, dom_tint, second_echo_alpha, echo_size, dom_key)

        preferred_anchors = [1, 3, 2, 4, 5]
        remaining_anchors = [idx for idx in preferred_anchors if idx not in slots_by_anchor]
        for cat, anchor_idx in zip(groups[1:], remaining_anchors):
            primary_rgb, _ = SPENDING_CARD_PALETTE.get(cat["key"], SPENDING_CARD_PALETTE["other"])
            share = cat["share"]
            alpha = _clamp(0.16 + share * 1.35, 0.18, 0.74)
            rx = _clamp(28 + share * 102, 30, 86)
            slots_by_anchor[anchor_idx] = _make_card_slot(anchor_idx, primary_rgb, alpha, rx, cat["key"])

    final_slots = [
        slots_by_anchor.get(idx) or _make_card_slot(idx, (255, 255, 255), 0.0, 0, "default")
        for idx in range(len(SPENDING_CARD_ANCHORS))
    ]

    secondary_rgb = (
        SPENDING_CARD_PALETTE.get(groups[1]["key"], SPENDING_CARD_PALETTE["other"])[0]
        if len(groups) > 1
        else dom_tint
    )
    base_start_rgb = _mix_over_pearl(dom_primary, 0.08 + top_share * 0.06, pearl=(250, 251, 254))
    base_end_rgb = _mix_over_pearl(secondary_rgb, 0.07, pearl=(238, 241, 247))

    return {
        "is_empty": False,
        "period": period,
        "period_label": period_label,
        "total_spent": float(total_spent_dec),
        "formatted_total_spent": format_inr(total_spent_dec),
        "dominant_category_key": dom_key,
        "dominant_category_name": dominant["category"],
        "dominant_category_share": dominant["pct"],
        "base_start": _rgba(base_start_rgb, 0.98),
        "base_end": _rgba(base_end_rgb, 0.96),
        "glow_color": _rgba(dom_primary, _clamp(0.18 + top_share * 0.22, 0.20, 0.38)),
        "dominant_dot": _rgba(dom_primary, 0.95),
        "categories": groups,
        "slots": final_slots,
    }


def format_spending_timeline(rows: List[Any]) -> List[Dict[str, Any]]:
    """Build chronological daily spending points for interactive dashboard charts."""
    points = []
    for row in rows:
        amount_dec = quantize_money(row["total"])
        iso_date = row["date"]
        try:
            short_label = datetime.strptime(iso_date, "%Y-%m-%d").strftime("%b %d")
        except (TypeError, ValueError):
            short_label = str(iso_date)
        points.append(
            {
                "date": iso_date,
                "label": short_label,
                "formatted_date": format_display_date(iso_date),
                "total": float(amount_dec),
                "formatted_total": format_inr(amount_dec),
                "count": int(row["count"]),
            }
        )
    return points


def format_weekly_spending_timeline(rows: List[Any]) -> List[Dict[str, Any]]:
    """Build chronological Monday-anchored weekly spending aggregates for trend charts."""
    points = []
    for row in rows:
        week_start = str(row["week_start"] or "")
        expense_dec = quantize_money(row["expense_total"])
        start_obj = parse_iso_date(week_start)
        if start_obj is not None:
            end_obj = start_obj + timedelta(days=6)
            short_label = start_obj.strftime("%b %d")
            range_label = f"{start_obj.strftime('%b %d')} – {end_obj.strftime('%b %d')}"
        else:
            short_label = week_start
            range_label = week_start
        points.append(
            {
                "week_start": week_start,
                "label": short_label,
                "range_label": range_label,
                "expense_total": float(expense_dec),
                "formatted_expense_total": format_inr(expense_dec),
                "expense_count": int(row["expense_count"]),
            }
        )
    return points


def format_monthly_spending_timeline(rows: List[Any]) -> List[Dict[str, Any]]:
    """Build chronological monthly spending aggregates for trend charts."""
    points = []
    for row in rows:
        month_key = str(row["month"] or "")
        expense_dec = quantize_money(row["expense_total"])
        try:
            label = datetime.strptime(f"{month_key}-01", "%Y-%m-%d").strftime("%b %Y")
            short_label = datetime.strptime(f"{month_key}-01", "%Y-%m-%d").strftime("%b")
        except (TypeError, ValueError):
            label = month_key
            short_label = month_key
        points.append(
            {
                "month": month_key,
                "label": short_label,
                "full_label": label,
                "expense_total": float(expense_dec),
                "formatted_expense_total": format_inr(expense_dec),
                "expense_count": int(row["expense_count"]),
            }
        )
    return points


def build_monthly_recap_and_calendar(
    user_id: int,
    month_key: Optional[str] = None,
    *,
    prefetched_month_cats: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """Build monthly financial recap metrics and a full calendar matrix from actual expenses."""
    resolved_month, start_iso, end_iso, month_label = resolve_month_key(month_key)
    start_d = datetime.strptime(start_iso, "%Y-%m-%d").date()
    end_d = datetime.strptime(end_iso, "%Y-%m-%d").date()
    today_d = date.today()
    today_iso = today_d.isoformat()

    prev_anchor = start_d - timedelta(days=1)
    prev_month_key, prev_start_iso, prev_end_iso, prev_month_label = resolve_month_key(
        prev_anchor.strftime("%Y-%m")
    )

    cat_rows = (
        prefetched_month_cats
        if prefetched_month_cats is not None
        else get_user_category_breakdown(user_id, start_date=start_iso, end_date=end_iso)
    )
    prev_cat_rows = get_user_category_breakdown(user_id, start_date=prev_start_iso, end_date=prev_end_iso)
    timeline_rows = get_user_spending_timeline(user_id, start_date=start_iso, end_date=end_iso, limit=40)
    largest_row = get_user_largest_expense(user_id, start_date=start_iso, end_date=end_iso)

    total_spent_dec = sum_decimals(r["total"] for r in cat_rows)
    expense_count = sum(int(r["count"]) for r in cat_rows)
    prev_total_dec = sum_decimals(r["total"] for r in prev_cat_rows)
    categories, _ = format_category_breakdown(cat_rows)

    days_in_month = (end_d - start_d).days + 1
    if resolved_month == today_d.strftime("%Y-%m"):
        span_days = max(1, today_d.day)
    elif start_d > today_d:
        span_days = 1
    else:
        span_days = days_in_month
    avg_daily_dec = (
        quantize_money(total_spent_dec / Decimal(span_days))
        if total_spent_dec > ZERO
        else ZERO
    )

    day_map: Dict[str, Dict[str, Any]] = {}
    max_day_total_dec = ZERO
    most_expensive_day = None
    for row in timeline_rows:
        iso_d = row["date"]
        amt_dec = quantize_money(row["total"])
        cnt = int(row["count"])
        day_map[iso_d] = {"total": amt_dec, "count": cnt}
        if amt_dec > max_day_total_dec:
            max_day_total_dec = amt_dec
        if most_expensive_day is None or float(amt_dec) > most_expensive_day["total"]:
            most_expensive_day = {
                "date": iso_d,
                "formatted_date": format_display_date(iso_d),
                "total": float(amt_dec),
                "formatted_total": format_inr(amt_dec),
                "count": cnt,
            }

    active_days = len(day_map)
    if active_days >= 3:
        avg_active_day = total_spent_dec / Decimal(active_days)
        high_spend_threshold_dec = quantize_money(avg_active_day * Decimal("1.65"))
    else:
        high_spend_threshold_dec = ZERO

    delta_amount_dec = quantize_money(total_spent_dec - prev_total_dec)
    if prev_total_dec > ZERO:
        delta_pct = float((((total_spent_dec - prev_total_dec) / prev_total_dec) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_EVEN))
        if delta_pct > 2.0:
            direction = "up"
        elif delta_pct < -2.0:
            direction = "down"
        else:
            direction = "flat"
    else:
        delta_pct = None
        direction = "no_baseline"

    top_category = None
    if categories:
        top_cat = categories[0]
        top_category = {
            "category": top_cat["category"],
            "key": top_cat["key"],
            "total": top_cat["total"],
            "formatted_total": top_cat["formatted_total"],
            "pct": top_cat["pct"],
        }

    largest_expense = None
    if largest_row is not None:
        l_amt_dec = quantize_money(largest_row["amount"])
        l_keys = largest_row.keys()
        l_desc = (largest_row["description"] or "").strip()
        l_title = (
            (largest_row["title"] or "").strip() if "title" in l_keys else ""
        ) or generate_default_expense_title(l_desc, largest_row["category"])
        largest_expense = {
            "id": int(largest_row["id"]),
            "title": l_title,
            "amount": float(l_amt_dec),
            "formatted_amount": format_inr(l_amt_dec),
            "category": largest_row["category"],
            "category_key": normalize_category_key(largest_row["category"]),
            "date": largest_row["date"],
            "formatted_date": format_display_date(largest_row["date"]),
            "description": l_title,
        }

    cells = []
    leading_blanks = start_d.weekday()
    for _ in range(leading_blanks):
        cells.append({"in_month": False})

    for day_num in range(1, days_in_month + 1):
        cur_d = date(start_d.year, start_d.month, day_num)
        cur_iso = cur_d.isoformat()
        info = day_map.get(cur_iso)
        day_total_dec = info["total"] if info else ZERO
        day_count = int(info["count"]) if info else 0

        if day_total_dec <= ZERO or max_day_total_dec <= ZERO:
            tier = 0
        else:
            ratio = float(day_total_dec / max_day_total_dec)
            if ratio <= 0.25:
                tier = 1
            elif ratio <= 0.5:
                tier = 2
            elif ratio <= 0.75:
                tier = 3
            else:
                tier = 4

        is_high_spend = bool(
            high_spend_threshold_dec > ZERO and day_total_dec >= high_spend_threshold_dec and day_total_dec > ZERO
        )

        cells.append(
            {
                "in_month": True,
                "date": cur_iso,
                "day": day_num,
                "formatted_date": format_display_date(cur_iso),
                "total": float(day_total_dec),
                "formatted_total": format_inr(day_total_dec),
                "compact_total": format_compact_inr(day_total_dec) if day_total_dec > ZERO else "",
                "count": day_count,
                "tier": tier,
                "is_high_spend": is_high_spend,
                "is_today": cur_iso == today_iso,
            }
        )

    trailing_blanks = (7 - (len(cells) % 7)) % 7
    for _ in range(trailing_blanks):
        cells.append({"in_month": False})

    return {
        "month": resolved_month,
        "month_label": month_label,
        "recap": {
            "total_spent": float(total_spent_dec),
            "formatted_total_spent": format_inr(total_spent_dec),
            "expense_count": expense_count,
            "active_days": active_days,
            "avg_daily": float(avg_daily_dec),
            "formatted_avg_daily": format_inr(avg_daily_dec),
            "top_category": top_category,
            "largest_expense": largest_expense,
            "most_expensive_day": most_expensive_day,
            "categories": categories[:5],
            "comparison": {
                "prev_month": prev_month_key,
                "prev_month_label": prev_month_label,
                "prev_total": float(prev_total_dec),
                "formatted_prev_total": format_inr(prev_total_dec),
                "delta_amount": float(delta_amount_dec),
                "formatted_delta_amount": format_inr(abs(delta_amount_dec)),
                "delta_pct": delta_pct,
                "direction": direction,
            },
        },
        "calendar": {
            "month": resolved_month,
            "month_label": month_label,
            "days_in_month": days_in_month,
            "active_days": active_days,
            "high_spend_threshold": float(high_spend_threshold_dec),
            "formatted_high_spend_threshold": format_inr(high_spend_threshold_dec) if high_spend_threshold_dec > ZERO else None,
            "cells": cells,
        },
    }


def build_spending_insights(
    user_id: int,
    *,
    period: str,
    start_date: Optional[str],
    end_date: Optional[str],
    total_spent: Decimal,
    expense_count: int,
    categories: List[Dict[str, Any]],
    timeline: List[Dict[str, Any]],
    largest_row: Any,
    budgets_overview: Optional[Dict[str, Any]] = None,
    recurring_overview: Optional[Dict[str, Any]] = None,
    this_month_categories_override: Optional[List[Dict[str, Any]]] = None,
    category: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Build actionable data-backed spending insights using consistent Decimal calculations."""
    insights: List[Dict[str, Any]] = []
    total_spent_dec = quantize_money(total_spent)
    if expense_count <= 0 or total_spent_dec <= ZERO:
        return insights

    today_date = date.today()
    start_d = parse_iso_date(start_date) if start_date else None
    end_d = parse_iso_date(end_date) if end_date else None
    if not start_d and timeline:
        start_d = parse_iso_date(timeline[0].get("date"))
    if not end_d and timeline:
        end_d = parse_iso_date(timeline[-1].get("date"))

    if start_d and end_d:
        effective_end = min(end_d, today_date) if start_d <= today_date else end_d
        span_days = max(1, (effective_end - start_d).days + 1)
    else:
        span_days = max(1, len(timeline))

    daily_avg_dec = quantize_money(total_spent_dec / Decimal(span_days))
    active_days = len(timeline)
    insights.append(
        {
            "id": "daily_pace",
            "label": "Daily pace",
            "value": f"{format_inr(daily_avg_dec)} / day",
            "detail": f"Across {span_days} day{'s' if span_days != 1 else ''} · {active_days} active",
            "tone": "neutral",
            "action": "focus_trend",
        }
    )

    if largest_row is not None:
        largest_dec = quantize_money(largest_row["amount"])
        l_keys = largest_row.keys()
        largest_desc = (
            (largest_row["title"] or "").strip() if "title" in l_keys else ""
        ) or (largest_row["description"] or "").strip() or largest_row["category"]
        insights.append(
            {
                "id": "largest_expense",
                "label": "Largest expense",
                "value": format_inr(largest_dec),
                "detail": f"{largest_desc} · {format_display_date(largest_row['date'])}",
                "tone": "accent",
                "action": "filter_day",
                "iso_date": largest_row["date"],
                "category": largest_row["category"],
                "category_key": normalize_category_key(largest_row["category"]),
                "expense_id": largest_row["id"],
            }
        )

    if budgets_overview and budgets_overview.get("items"):
        sorted_budgets = sorted(
            budgets_overview["items"],
            key=lambda b: (0 if b["status"] == "exceeded" else (1 if b["status"] == "warn" else 2), -b["pct_used"]),
        )
        top_budget = sorted_budgets[0]
        b_label = top_budget["label"] if not top_budget["is_overall"] else "monthly"
        if top_budget["status"] == "exceeded":
            insights.append(
                {
                    "id": "budget_alert",
                    "label": "Budget exceeded",
                    "value": f"{top_budget['pct_used']}% used",
                    "detail": f"Exceeded your {b_label} budget by {top_budget['formatted_remaining']}.",
                    "tone": "warn",
                    "action": "focus_budgets",
                }
            )
        elif top_budget["pct_used"] >= 70.0:
            insights.append(
                {
                    "id": "budget_alert",
                    "label": "Budget watch",
                    "value": f"{top_budget['pct_used']}% used",
                    "detail": f"You have spent {top_budget['pct_used']}% of your monthly {b_label} budget.",
                    "tone": "warn" if top_budget["status"] == "warn" else "accent",
                    "action": "focus_budgets",
                }
            )

    _, this_m_start, this_m_end, _ = resolve_month_key()
    prev_m_anchor = datetime.strptime(this_m_start, "%Y-%m-%d").date() - timedelta(days=1)
    _, prev_m_start, prev_m_end, _ = resolve_month_key(prev_m_anchor.strftime("%Y-%m"))
    if this_month_categories_override is not None:
        cur_m_cats = this_month_categories_override
    else:
        cur_m_cats, _ = format_category_breakdown(
            get_user_category_breakdown(user_id, start_date=this_m_start, end_date=this_m_end)
        )
    prev_m_cats, _ = format_category_breakdown(
        get_user_category_breakdown(user_id, start_date=prev_m_start, end_date=prev_m_end)
    )
    prev_map = {c["key"]: quantize_money(c["total"]) for c in prev_m_cats}
    best_shift = None
    for cat in cur_m_cats:
        cur_val = quantize_money(cat["total"])
        prev_val = prev_map.get(cat["key"], ZERO)
        if prev_val >= Decimal("50.00") and cur_val > ZERO:
            pct_diff = float((((cur_val - prev_val) / prev_val) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_EVEN))
            if abs(pct_diff) >= 5.0 and (best_shift is None or abs(pct_diff) > abs(best_shift["pct_diff"])):
                best_shift = {
                    "category": cat["category"],
                    "key": cat["key"],
                    "pct_diff": pct_diff,
                }

    if best_shift is not None:
        diff_val = best_shift["pct_diff"]
        abs_diff = abs(diff_val)
        pct_text = f"{abs_diff:.0f}%" if abs_diff >= 10 else f"{abs_diff:.1f}%"
        if diff_val > 0:
            msg = f"You spent {pct_text} more on {best_shift['category']} this month."
            val_text = f"+{pct_text} MoM"
            tone = "warn" if diff_val >= 15 else "neutral"
        else:
            msg = f"Your {best_shift['category']} expenses decreased {pct_text} compared to last month."
            val_text = f"-{pct_text} MoM"
            tone = "good"
        insights.append(
            {
                "id": "category_mom",
                "label": f"{best_shift['category']} trend",
                "value": val_text,
                "detail": msg,
                "tone": tone,
                "action": "filter_category",
                "category": best_shift["category"],
                "category_key": best_shift["key"],
            }
        )

    if timeline:
        peak_pt = max(timeline, key=lambda pt: float(pt.get("total") or 0.0))
        if peak_pt and float(peak_pt.get("total") or 0.0) > 0:
            try:
                long_day = datetime.strptime(peak_pt["date"], "%Y-%m-%d").strftime("%B %d")
            except (TypeError, ValueError):
                long_day = peak_pt.get("formatted_date") or peak_pt["date"]
            insights.append(
                {
                    "id": "highest_day",
                    "label": "Peak spending day",
                    "value": peak_pt["formatted_total"],
                    "detail": f"Your highest spending day was {long_day}.",
                    "tone": "neutral",
                    "action": "filter_day",
                    "iso_date": peak_pt["date"],
                }
            )

    if recurring_overview and recurring_overview.get("upcoming"):
        next_rule = recurring_overview["upcoming"][0]
        insights.append(
            {
                "id": "recurring_reminder",
                "label": "Upcoming recurring",
                "value": next_rule["formatted_amount"],
                "detail": f"{next_rule['description']} · {next_rule['due_hint']}",
                "tone": "accent",
                "action": "focus_recurring",
            }
        )

    if len(insights) < 3:
        if period == "this-month":
            if prev_m_cats:
                prev_total_dec = sum_decimals(c["total"] for c in prev_m_cats)
                if prev_total_dec > ZERO:
                    delta_pct = float((((total_spent_dec - prev_total_dec) / prev_total_dec) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_EVEN))
                    sign = "+" if delta_pct > 0 else ""
                    tone = "warn" if delta_pct > 10 else ("good" if delta_pct < -5 else "neutral")
                    insights.append(
                        {
                            "id": "period_delta",
                            "label": "Vs last month",
                            "value": f"{sign}{delta_pct}%",
                            "detail": f"Compared to {format_inr(prev_total_dec)} last month",
                            "tone": tone,
                            "action": "switch_period",
                            "target_period": "last-month",
                        }
                    )
        elif expense_count < 3:
            insights.append(
                {
                    "id": "history_hint",
                    "label": "Unlock more insights",
                    "value": f"{expense_count} {'entry' if expense_count == 1 else 'entries'} logged",
                    "detail": "Add expenses across multiple days or months to unlock category comparisons.",
                    "tone": "neutral",
                    "action": "focus_trend",
                }
            )
        elif len(categories) >= 2:
            top2_pct = round(categories[0]["pct"] + categories[1]["pct"], 1)
            insights.append(
                {
                    "id": "top_concentration",
                    "label": "Top 2 share",
                    "value": f"{top2_pct}%",
                    "detail": f"{categories[0]['category']} + {categories[1]['category']}",
                    "tone": "neutral",
                    "action": "filter_category",
                    "category": categories[0]["category"],
                    "category_key": categories[0]["key"],
                }
            )

    return insights[:6]


def build_weekly_activity_data(
    user_id: int,
    end_day: Optional[date] = None,
) -> Dict[str, Any]:
    """Build trailing 7-day daily activity summary + category color keys from real SQLite expenses."""
    today = date.today()
    anchor_end = end_day if (end_day and end_day <= today) else today
    anchor_start = anchor_end - timedelta(days=6)

    rows = get_user_daily_category_activity(
        user_id,
        start_date=anchor_start.isoformat(),
        end_date=anchor_end.isoformat(),
    )

    by_day: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        day_iso = str(row["date"] or "")
        amt_dec = quantize_money(row["total"])
        if amt_dec <= ZERO or not day_iso:
            continue
        cat_key = normalize_category_key(row["category"])
        entry = by_day.setdefault(
            day_iso,
            {"total_dec": ZERO, "dominant_dec": ZERO, "category_key": cat_key},
        )
        entry["total_dec"] += amt_dec
        if amt_dec >= entry["dominant_dec"]:
            entry["dominant_dec"] = amt_dec
            entry["category_key"] = cat_key

    day_totals_dec = [
        by_day.get((anchor_start + timedelta(days=offset)).isoformat(), {}).get("total_dec", ZERO)
        for offset in range(7)
    ]
    max_dec = max(day_totals_dec, default=ZERO)
    week_total_dec = sum_decimals(day_totals_dec)

    days: List[Dict[str, Any]] = []
    for offset in range(7):
        day_obj = anchor_start + timedelta(days=offset)
        day_iso = day_obj.isoformat()
        info = by_day.get(day_iso)
        day_dec = info["total_dec"] if info else ZERO
        if day_dec > ZERO and max_dec > ZERO:
            raw_pct = int(round(float(day_dec / max_dec) * 100))
            bar_pct = max(18, min(100, raw_pct))
            cat_key = info["category_key"]
        else:
            bar_pct = 0
            cat_key = "default"

        days.append(
            {
                "iso_date": day_iso,
                "day_letter": day_obj.strftime("%a")[:1],
                "day_short": day_obj.strftime("%a"),
                "short_date": day_obj.strftime("%d %b"),
                "total": float(day_dec),
                "formatted_total": format_inr(day_dec),
                "pct": bar_pct,
                "category_key": cat_key,
                "is_today": day_obj == today,
            }
        )

    return {
        "start_date": anchor_start.isoformat(),
        "end_date": anchor_end.isoformat(),
        "total": float(week_total_dec),
        "formatted_total": format_inr(week_total_dec),
        "range_label": f"{anchor_start.strftime('%d %b')} – {anchor_end.strftime('%d %b')}",
        "days": days,
    }


def build_financial_overview(
    user_id: int,
    *,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    limit: int = 5,
    category: Optional[str] = None,
    sort: str = "newest",
    period: str = "all",
    period_label: str = "All time",
    search: Optional[str] = None,
    exact_date: Optional[str] = None,
    month_key: Optional[str] = None,
    include_timelines: bool = True,
    include_insights: bool = True,
    include_budgets: bool = True,
    include_recurring: bool = True,
) -> Dict[str, Any]:
    """Compute unified period-filtered expense overview ensuring Dashboard & Analytics always agree."""
    recurring_overview = (
        build_recurring_overview(user_id, auto_process=True)
        if include_recurring
        else {"items": [], "upcoming": [], "active_count": 0, "estimated_monthly_total": 0.0, "formatted_estimated_monthly_total": format_inr(ZERO), "newly_posted_count": 0, "newly_posted": []}
    )

    category_rows = get_user_category_breakdown(user_id, start_date=start_date, end_date=end_date, category=category)
    categories, _ = format_category_breakdown(category_rows)

    expense_count = sum(int(r["count"]) for r in category_rows)
    total_spent_dec = sum_decimals(r["total"] for r in category_rows)
    total_spent = float(total_spent_dec)
    avg_expense_dec = (
        quantize_money(total_spent_dec / Decimal(expense_count))
        if expense_count > 0
        else ZERO
    )

    dominant_name: Optional[str] = category_rows[0]["category"] if category_rows else None
    dominant_key = normalize_category_key(dominant_name)
    dominant_amount_dec = quantize_money(category_rows[0]["total"]) if category_rows else ZERO
    dominant_share = pct_share(dominant_amount_dec, total_spent_dec) if dominant_name else 0.0

    # Reuse this-month category breakdown cleanly when applicable to avoid duplicate SQL queries
    resolved_month, _, _, _ = resolve_month_key(month_key)
    current_month_key = date.today().strftime("%Y-%m")
    prefetched_month_cats = category_rows if (period == "this-month" and resolved_month == current_month_key) else None

    budgets = (
        build_budget_overview(user_id, month_key=month_key, prefetched_category_rows=prefetched_month_cats)
        if include_budgets
        else {"month": resolved_month, "month_label": "", "overall": {"status": "unset", "remaining": 0.0, "formatted_remaining": format_inr(ZERO)}, "items": [], "warnings_count": 0, "exceeded_count": 0}
    )

    if include_timelines:
        timeline_rows = get_user_spending_timeline(user_id, start_date=start_date, end_date=end_date, category=category)
        weekly_rows = get_user_weekly_spending_timeline(user_id, weeks=8, start_date=start_date, end_date=end_date, category=category)
        monthly_rows = get_user_monthly_spending_timeline(user_id, months=6, start_date=start_date, end_date=end_date, category=category)
        timeline = format_spending_timeline(timeline_rows)
        weekly_timeline = format_weekly_spending_timeline(weekly_rows)
        monthly_timeline = format_monthly_spending_timeline(monthly_rows)
    else:
        timeline = []
        weekly_timeline = []
        monthly_timeline = []

    if include_insights:
        largest_row = get_user_largest_expense(user_id, start_date=start_date, end_date=end_date, category=category)
        insights = build_spending_insights(
            user_id,
            period=period,
            start_date=start_date,
            end_date=end_date,
            total_spent=total_spent_dec,
            expense_count=expense_count,
            categories=categories,
            timeline=timeline,
            largest_row=largest_row,
            budgets_overview=budgets,
            recurring_overview=recurring_overview,
            this_month_categories_override=(categories if period == "this-month" else None),
        )
    else:
        insights = []

    recent_rows = get_recent_expenses_by_user(
        user_id,
        limit=limit,
        category=category,
        sort=sort,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
    )
    recent_expenses = [format_transaction_row(row) for row in recent_rows]

    parsed_end = parse_iso_date(end_date) if end_date else None
    weekly_activity = build_weekly_activity_data(user_id, end_day=parsed_end)

    spending_card = build_spending_card_data(
        categories,
        total_spent=total_spent,
        period=period,
        period_label=period_label,
    )

    return {
        "expense_count": expense_count,
        "total_spent": total_spent,
        "formatted_total_spent": format_inr(total_spent_dec),
        "avg_expense": float(avg_expense_dec),
        "formatted_avg_expense": format_inr(avg_expense_dec),
        "top_category_name": dominant_name or "No expenses yet",
        "top_category_amount": float(dominant_amount_dec),
        "formatted_top_category_amount": format_inr(dominant_amount_dec),
        "dominant_category_name": dominant_name,
        "dominant_category_key": dominant_key,
        "dominant_category_share": dominant_share,
        "categories": categories,
        "timeline": timeline,
        "weekly_timeline": weekly_timeline,
        "monthly_timeline": monthly_timeline,
        "weekly_activity": weekly_activity,
        "insights": insights,
        "budgets": budgets,
        "recurring": recurring_overview,
        "recent_expenses": recent_expenses,
        "spending_card": spending_card,
    }
