"""Expense serialization and paginated query helpers."""

import sqlite3
from typing import Any, Dict, List, Optional

from database.db import (
    count_expenses_by_user,
    generate_default_expense_title,
    get_recent_expenses_by_user,
)
from utils.formatting import format_display_date, format_relative_date, receipt_url_for
from utils.money import format_inr, quantize_money
from utils.validators import normalize_category_key


def format_transaction_row(row: sqlite3.Row) -> Dict[str, Any]:
    """Serialize a database expense row for template rendering and JSON APIs."""
    amount_dec = quantize_money(row["amount"])
    amount = float(amount_dec)
    keys = row.keys()
    raw_desc = (row["description"] or "").strip() if "description" in keys else ""
    raw_title = (row["title"] or "").strip() if "title" in keys else ""
    effective_title = raw_title or generate_default_expense_title(raw_desc, row["category"])
    payment_method = (row["payment_method"] or "").strip() if "payment_method" in keys else ""
    receipt_filename = row["receipt_filename"] if "receipt_filename" in keys else None
    receipt_url = receipt_url_for(row["id"], receipt_filename)
    updated_at = row["updated_at"] if "updated_at" in keys else None
    return {
        "id": int(row["id"]),
        "title": effective_title,
        "date": format_display_date(row["date"]),
        "relative_date": format_relative_date(row["date"]),
        "iso_date": row["date"],
        "description": raw_desc,
        "category": row["category"],
        "category_key": normalize_category_key(row["category"]),
        "amount": amount,
        "formatted_amount": format_inr(amount_dec),
        "payment_method": payment_method,
        "has_receipt": bool(receipt_url),
        "receipt_url": receipt_url,
        "updated_at": updated_at,
    }


def list_paginated_expenses(
    user_id: int,
    *,
    limit: int = 50,
    page: int = 1,
    category: Optional[str] = None,
    sort: str = "newest",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
    exact_date: Optional[str] = None,
) -> Dict[str, Any]:
    """Fetch a paginated list of serialized expenses plus pagination metadata."""
    safe_limit = max(1, min(int(limit), 100))
    safe_page = max(1, int(page))
    offset = (safe_page - 1) * safe_limit

    total_count = count_expenses_by_user(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
    )
    rows = get_recent_expenses_by_user(
        user_id,
        limit=safe_limit,
        offset=offset,
        category=category,
        sort=sort,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
    )
    items: List[Dict[str, Any]] = [format_transaction_row(r) for r in rows]
    total_pages = max(1, (total_count + safe_limit - 1) // safe_limit) if total_count > 0 else 1

    return {
        "items": items,
        "total_count": total_count,
        "page": safe_page,
        "per_page": safe_limit,
        "total_pages": total_pages,
        "has_next": safe_page < total_pages and total_count > offset + len(items),
        "has_prev": safe_page > 1,
    }
