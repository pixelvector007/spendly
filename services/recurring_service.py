"""Recurring expense serialization and schedule evaluation service."""

from datetime import date
from decimal import Decimal
import sqlite3
from typing import Any, Dict, List, Optional

from database.db import get_recurring_expenses_by_user, process_due_recurring_expenses
from utils.formatting import format_display_date
from utils.money import ZERO, format_inr, quantize_money
from utils.validators import normalize_category_key, parse_iso_date


def format_recurring_row(row: sqlite3.Row, today: Optional[date] = None) -> Dict[str, Any]:
    """Serialize a recurring expense row with reminder timing metadata."""
    ref_day = today or date.today()
    next_d = parse_iso_date(row["next_run_date"])
    days_until = (next_d - ref_day).days if next_d else None
    is_paused = bool(row["is_paused"])
    is_upcoming = not is_paused and days_until is not None and 0 <= days_until <= 7

    if is_paused:
        due_hint = "Paused"
    elif days_until is None:
        due_hint = "Scheduled"
    elif days_until == 0:
        due_hint = "Due today"
    elif days_until == 1:
        due_hint = "Due tomorrow"
    elif 1 < days_until <= 7:
        due_hint = f"Due in {days_until} days"
    else:
        due_hint = f"Next: {format_display_date(row['next_run_date'])}"

    try:
        gen_count = int(row["generated_count"])
    except (KeyError, IndexError, TypeError, ValueError):
        gen_count = 0

    amt_dec = quantize_money(row["amount"])
    return {
        "id": int(row["id"]),
        "amount": float(amt_dec),
        "formatted_amount": format_inr(amt_dec),
        "category": row["category"],
        "category_key": normalize_category_key(row["category"]),
        "description": row["description"],
        "frequency": row["frequency"],
        "frequency_label": str(row["frequency"]).capitalize(),
        "start_date": row["start_date"],
        "formatted_start_date": format_display_date(row["start_date"]),
        "next_run_date": row["next_run_date"],
        "formatted_next_run_date": format_display_date(row["next_run_date"]),
        "last_generated_date": row["last_generated_date"],
        "is_paused": is_paused,
        "is_upcoming": is_upcoming,
        "days_until_due": days_until,
        "due_hint": due_hint,
        "generated_count": gen_count,
    }


def build_recurring_overview(user_id: int, *, auto_process: bool = False) -> Dict[str, Any]:
    """Process optional due recurring schedules and serialize all rules + upcoming reminders."""
    posted = process_due_recurring_expenses(user_id) if auto_process else []
    rows = get_recurring_expenses_by_user(user_id)
    today_d = date.today()
    items: List[Dict[str, Any]] = [format_recurring_row(row, today=today_d) for row in rows]
    upcoming = [item for item in items if item["is_upcoming"]]

    active_monthly_est_dec = ZERO
    for item in items:
        if item["is_paused"]:
            continue
        amt_dec = quantize_money(item["amount"])
        freq = item["frequency"]
        if freq == "daily":
            active_monthly_est_dec += amt_dec * Decimal("30")
        elif freq == "weekly":
            active_monthly_est_dec += amt_dec * Decimal("4.33")
        elif freq == "monthly":
            active_monthly_est_dec += amt_dec
        elif freq == "yearly":
            active_monthly_est_dec += amt_dec / Decimal("12")

    est_quantized = quantize_money(active_monthly_est_dec)
    return {
        "items": items,
        "upcoming": upcoming,
        "active_count": sum(1 for item in items if not item["is_paused"]),
        "estimated_monthly_total": float(est_quantized),
        "formatted_estimated_monthly_total": format_inr(est_quantized),
        "newly_posted_count": len(posted),
        "newly_posted": posted,
    }
