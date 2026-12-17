"""Presentation formatting helpers for user metadata and dates."""

from datetime import date, datetime, timedelta
from typing import Optional

from flask import url_for

from utils.media import AVATAR_FILENAME_RE, RECEIPT_FILENAME_RE


def get_user_initials(name: Optional[str]) -> str:
    """Return up to two uppercase initials from a user's full name."""
    parts = [part for part in (name or "").strip().split() if part]
    if not parts:
        return "U"
    if len(parts) == 1:
        return parts[0][0].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def format_display_date(iso_date: Optional[str]) -> str:
    """Format an ISO YYYY-MM-DD date string into a readable label."""
    try:
        return datetime.strptime(str(iso_date), "%Y-%m-%d").strftime("%b %d, %Y")
    except (TypeError, ValueError):
        return str(iso_date)


def format_relative_date(iso_date: Optional[str]) -> str:
    """Return 'Today', 'Yesterday', or concise display date for recent transaction lists."""
    try:
        parsed = datetime.strptime(str(iso_date), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return str(iso_date or "")
    today = date.today()
    if parsed == today:
        return "Today"
    if parsed == today - timedelta(days=1):
        return "Yesterday"
    return parsed.strftime("%b %d, %Y")


def format_member_since(created_at: Optional[str]) -> str:
    """Format a SQLite timestamp string into a Month Year label."""
    if not created_at:
        return "Recently"
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(created_at, fmt).strftime("%B %Y")
        except ValueError:
            continue
    return str(created_at)


def format_account_created_date(created_at: Optional[str]) -> str:
    """Format a SQLite timestamp string into a full human-readable date."""
    if not created_at:
        return "Recently"
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(created_at, fmt).strftime("%b %d, %Y")
        except ValueError:
            continue
    return str(created_at)


def avatar_url_for(filename: Optional[str]) -> Optional[str]:
    """Return the safe public URL for a stored profile picture, or None."""
    if not filename or not AVATAR_FILENAME_RE.match(str(filename)):
        return None
    return url_for("serve_avatar", filename=filename)


def receipt_url_for(expense_id: Optional[int], filename: Optional[str]) -> Optional[str]:
    """Return the authenticated receipt image URL for an expense, or None."""
    if not expense_id or not filename or not RECEIPT_FILENAME_RE.match(str(filename)):
        return None
    return url_for("manage_expense_receipt", expense_id=expense_id)
