import calendar
from datetime import date, datetime, timedelta
from functools import wraps
import math
import os
import re
import sqlite3
import struct
import uuid

from flask import Flask, abort, jsonify, redirect, render_template, request, send_from_directory, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import (
    BASE_DIR,
    create_expense as db_create_expense,
    create_recurring_expense as db_create_recurring_expense,
    create_user,
    delete_budget as db_delete_budget,
    delete_expense as db_delete_expense,
    delete_recurring_expense as db_delete_recurring_expense,
    delete_user_by_id,
    generate_default_expense_title,
    get_budget_by_id as db_get_budget_by_id,
    get_budgets_by_user_month,
    get_db,
    get_expense_by_id as db_get_expense_by_id,
    get_recent_expenses_by_user,
    get_recurring_expense_by_id as db_get_recurring_expense_by_id,
    get_recurring_expense_history,
    get_recurring_expenses_by_user,
    get_user_auth_by_id,
    get_user_by_email,
    get_user_by_id,
    get_user_category_breakdown,
    get_user_expense_summary,
    get_user_income_summary,
    get_user_largest_expense,
    get_user_monthly_spending_timeline,
    get_user_receipt_filenames,
    get_user_spending_timeline,
    init_db,
    process_due_recurring_expenses,
    seed_db,
    update_budget_by_id as db_update_budget_by_id,
    update_expense as db_update_expense,
    update_expense_receipt as db_update_expense_receipt,
    update_recurring_expense as db_update_recurring_expense,
    update_user_password,
    update_user_profile,
    update_user_profile_picture,
    update_user_theme_preference,
    upsert_budget as db_upsert_budget,
)

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or os.urandom(24)

AVATAR_UPLOAD_DIR = os.path.join(BASE_DIR, "uploads", "avatars")
RECEIPT_UPLOAD_DIR = os.path.join(BASE_DIR, "uploads", "receipts")
MAX_AVATAR_BYTES = 5 * 1024 * 1024
MAX_RECEIPT_BYTES = MAX_AVATAR_BYTES
MAX_IMAGE_DIMENSION = 8192
AVATAR_FILENAME_RE = re.compile(r"^avatar_\d+_[a-f0-9]{32}\.(?:png|jpg|webp)$")
RECEIPT_FILENAME_RE = re.compile(r"^receipt_\d+_\d+_[a-f0-9]{32}\.(?:png|jpg|webp)$")
ALLOWED_AVATAR_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_AVATAR_MIMETYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp", "application/octet-stream", ""}

with app.app_context():
    init_db()
    seed_db()

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD_LENGTH = 8
MAX_NAME_LENGTH = 100
DUPLICATE_EMAIL_ERROR = "An account with this email already exists."
INVALID_LOGIN_ERROR = "Invalid email or password."
MISSING_LOGIN_FIELDS_ERROR = "Please enter your email and password."
INVALID_AVATAR_ERROR = "Please upload a valid JPEG, PNG, or WebP image (up to 5 MB)."
ALLOWED_THEME_PREFERENCES = {"light", "dark", "system"}


def _normalize_theme_preference(raw_value):
    """Normalize a requested theme preference into light, dark, or system."""
    cleaned = str(raw_value or "system").strip().lower()
    if cleaned in ALLOWED_THEME_PREFERENCES:
        return cleaned
    return "system"


def login_required(view):
    """Redirect unauthenticated requests to the sign-in page."""
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        return view(*args, **kwargs)

    return wrapped_view


def _validate_registration(name, email, password):
    """Return a validation error message for registration fields, or None."""
    if not name:
        return "Please enter your full name."
    if not email or not EMAIL_PATTERN.match(email):
        return "Please enter a valid email address."
    if len(password) < MIN_PASSWORD_LENGTH or not password.strip():
        return f"Password must be at least {MIN_PASSWORD_LENGTH} characters long."
    return None


def _render_register_error(message, name="", email=""):
    """Render the registration page with an error and preserved non-secret fields."""
    return render_template("register.html", error=message, name=name, email=email)


def _render_login_error(message, email=""):
    """Render the login page with an error and preserved email field."""
    return render_template("login.html", error=message, email=email)


def _get_user_initials(name):
    """Return up to two uppercase initials from a user's full name."""
    parts = [part for part in (name or "").strip().split() if part]
    if not parts:
        return "U"
    if len(parts) == 1:
        return parts[0][0].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def _format_member_since(created_at):
    """Format a SQLite timestamp string into a Month Year label."""
    if not created_at:
        return "Recently"
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(created_at, fmt).strftime("%B %Y")
        except ValueError:
            continue
    return str(created_at)


def _format_account_created_date(created_at):
    """Format a SQLite timestamp string into a full human-readable date."""
    if not created_at:
        return "Recently"
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(created_at, fmt).strftime("%b %d, %Y")
        except ValueError:
            continue
    return str(created_at)


def _avatar_url_for(filename):
    """Return the safe public URL for a stored profile picture, or None."""
    if not filename or not AVATAR_FILENAME_RE.match(str(filename)):
        return None
    return url_for("serve_avatar", filename=filename)


def _safe_remove_uploaded_file(directory, filename, filename_pattern):
    """Delete an obsolete uploaded file strictly inside directory when filename matches pattern."""
    if not filename or not filename_pattern.match(str(filename)):
        return
    base_dir = os.path.realpath(directory)
    candidate = os.path.realpath(os.path.join(base_dir, os.path.basename(filename)))
    if not candidate.startswith(base_dir + os.sep):
        return
    if os.path.isfile(candidate):
        try:
            os.remove(candidate)
        except OSError:
            pass


def _safe_remove_avatar_file(filename):
    """Delete an obsolete avatar file strictly inside AVATAR_UPLOAD_DIR."""
    _safe_remove_uploaded_file(AVATAR_UPLOAD_DIR, filename, AVATAR_FILENAME_RE)


def _receipt_url_for(expense_id, filename):
    """Return the authenticated receipt image URL for an expense, or None."""
    if not expense_id or not filename or not RECEIPT_FILENAME_RE.match(str(filename)):
        return None
    return url_for("manage_expense_receipt", expense_id=expense_id)


def _safe_remove_receipt_file(filename):
    """Delete an obsolete receipt file strictly inside RECEIPT_UPLOAD_DIR."""
    _safe_remove_uploaded_file(RECEIPT_UPLOAD_DIR, filename, RECEIPT_FILENAME_RE)


def _validate_avatar_image(raw_bytes, mimetype="", filename=""):
    """Validate uploaded bytes against real PNG, JPEG, or WebP headers and dimensions."""
    if not raw_bytes:
        raise ValueError("Please choose an image file to upload.")
    if len(raw_bytes) > MAX_AVATAR_BYTES:
        raise ValueError("Image size must be 5 MB or smaller.")

    clean_mime = (mimetype or "").split(";")[0].strip().lower()
    if clean_mime and clean_mime not in ALLOWED_AVATAR_MIMETYPES:
        raise ValueError(INVALID_AVATAR_ERROR)

    _, ext = os.path.splitext((filename or "").strip().lower())
    if ext and ext not in ALLOWED_AVATAR_EXTENSIONS:
        raise ValueError(INVALID_AVATAR_ERROR)

    # PNG validation
    if raw_bytes[:8] == b"\x89PNG\r\n\x1a\n" and len(raw_bytes) >= 33 and raw_bytes[12:16] == b"IHDR":
        w, h = struct.unpack(">II", raw_bytes[16:24])
        if 1 <= w <= MAX_IMAGE_DIMENSION and 1 <= h <= MAX_IMAGE_DIMENSION and b"IEND" in raw_bytes[24:]:
            return "png", "image/png"
        raise ValueError(INVALID_AVATAR_ERROR)

    # JPEG validation
    if raw_bytes[:3] == b"\xff\xd8\xff" and len(raw_bytes) >= 16:
        pos = 2
        sof_dims = None
        has_sos = False
        while pos < len(raw_bytes):
            if raw_bytes[pos] != 0xFF:
                break
            while pos < len(raw_bytes) and raw_bytes[pos] == 0xFF:
                pos += 1
            if pos >= len(raw_bytes):
                break
            marker = raw_bytes[pos]
            pos += 1
            if marker == 0x00 or (0xD0 <= marker <= 0xD8):
                continue
            if marker == 0xD9:
                break
            if marker == 0xDA:
                has_sos = True
                break
            if pos + 2 > len(raw_bytes):
                break
            seg_len = struct.unpack(">H", raw_bytes[pos : pos + 2])[0]
            if seg_len < 2 or pos + seg_len > len(raw_bytes):
                raise ValueError(INVALID_AVATAR_ERROR)
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF) and seg_len >= 7:
                h, w = struct.unpack(">HH", raw_bytes[pos + 3 : pos + 7])
                sof_dims = (w, h)
            pos += seg_len

        if sof_dims and 1 <= sof_dims[0] <= MAX_IMAGE_DIMENSION and 1 <= sof_dims[1] <= MAX_IMAGE_DIMENSION and has_sos:
            return "jpg", "image/jpeg"
        raise ValueError(INVALID_AVATAR_ERROR)

    # WebP validation (RIFF....WEBP + VP8 / VP8L / VP8X)
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP" and len(raw_bytes) >= 24:
        chunk_type = raw_bytes[12:16]
        w = h = 0
        if chunk_type == b"VP8 " and len(raw_bytes) >= 30 and raw_bytes[23:26] == b"\x9d\x01\x2a":
            w = struct.unpack("<H", raw_bytes[26:28])[0] & 0x3FFF
            h = struct.unpack("<H", raw_bytes[28:30])[0] & 0x3FFF
        elif chunk_type == b"VP8L" and len(raw_bytes) >= 25 and raw_bytes[20] == 0x2F:
            b0, b1, b2, b3 = raw_bytes[21:25]
            w = 1 + (((b1 & 0x3F) << 8) | b0)
            h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
        elif chunk_type == b"VP8X" and len(raw_bytes) >= 30:
            w = 1 + int.from_bytes(raw_bytes[24:27], "little")
            h = 1 + int.from_bytes(raw_bytes[27:30], "little")
        if 1 <= w <= MAX_IMAGE_DIMENSION and 1 <= h <= MAX_IMAGE_DIMENSION:
            return "webp", "image/webp"

    raise ValueError(INVALID_AVATAR_ERROR)


def _format_display_date(iso_date):
    """Format an ISO YYYY-MM-DD date string into a readable label."""
    try:
        return datetime.strptime(iso_date, "%Y-%m-%d").strftime("%b %d, %Y")
    except (TypeError, ValueError):
        return str(iso_date)


def _format_inr(amount):
    """Format a numeric amount in INR currency."""
    val = float(amount)
    if val < 0:
        return f"-₹{abs(val):,.2f}"
    return f"₹{val:,.2f}"


PREDEFINED_EXPENSE_CATEGORIES = [
    ("food", "Food & Dining"),
    ("transport", "Transportation"),
    ("shopping", "Shopping"),
    ("entertainment", "Entertainment"),
    ("education", "Education"),
    ("health", "Healthcare"),
    ("bills", "Bills & Utilities"),
    ("groceries", "Groceries"),
    ("travel", "Travel"),
    ("personal-care", "Personal Care"),
    ("other", "Other"),
]

PAYMENT_METHODS = [
    "UPI",
    "Credit Card",
    "Debit Card",
    "Cash",
    "Net Banking",
    "Wallet",
]

PAYMENT_METHOD_MAP = {
    "upi": "UPI",
    "card": "Card",
    "credit card": "Credit Card",
    "debit card": "Debit Card",
    "cash": "Cash",
    "net banking": "Net Banking",
    "netbanking": "Net Banking",
    "bank transfer": "Net Banking",
    "wallet": "Wallet",
    "other": "Other",
}

CATEGORY_KEY_MAP = {
    "food": "food",
    "food & dining": "food",
    "food and dining": "food",
    "dining": "food",
    "transport": "transport",
    "transportation": "transport",
    "bills": "bills",
    "bills & utilities": "bills",
    "bills and utilities": "bills",
    "utilities": "bills",
    "health": "health",
    "healthcare": "health",
    "entertainment": "entertainment",
    "shopping": "shopping",
    "education": "education",
    "groceries": "groceries",
    "grocery": "groceries",
    "travel": "travel",
    "personal care": "personal-care",
    "personal-care": "personal-care",
    "personal": "personal-care",
    "income": "income",
    "other": "other",
}

CATEGORY_SUGGESTION_KEYWORDS = {
    "Food & Dining": [
        (r"\b(?:dinner|lunch|breakfast|brunch|supper|cafe|coffee|latte|espresso|chai|tea|restaurant|dining|bistro|pizza|burger|biryani|sushi|pasta|zomato|swiggy|starbucks|mcdonald|kfc|dominos|bakery|dessert|ice\s*cream|snacks?|tiffin|canteen|mess|bar|pub)\b", 3),
        (r"\b(?:food|meal|eat|drinks?|beverage)\b", 2),
    ],
    "Transportation": [
        (r"\b(?:uber|ola|rapido|lyft|cab|taxi|auto|rickshaw|metro|subway|commute|petrol|diesel|fuel|parking|toll|fastag|bus|local\s*train|scooter|bike)\b", 4),
        (r"\b(?:ride|transit|transport|station)\b", 2),
    ],
    "Groceries": [
        (r"\b(?:grocer(?:y|ies)|supermarket|bigbasket|blinkit|zepto|instamart|dmart|vegetables?|fruits?|milk|dairy|bread|eggs?|rice|atta|pantry|kirana|market|produce)\b", 4),
        (r"\b(?:fresh|household\s+staples)\b", 2),
    ],
    "Shopping": [
        (r"\b(?:nike|adidas|puma|zara|h&m|uniqlo|amazon|flipkart|myntra|ajio|shoes?|sneakers?|clothes?|clothing|apparel|shirt|jeans|jacket|dress|watch|bag|backpack|electronics|headphones|laptop|phone|furniture|decor|mall)\b", 3),
        (r"\b(?:shop(?:ping)?|purchase|store|order|gift)\b", 2),
    ],
    "Entertainment": [
        (r"\b(?:netflix|spotify|prime\s*video|hotstar|disney|youtube|apple\s*music|cinema|movie|movies|theatre|imax|pvr|inox|concert|game|gaming|playstation|steam|bookmyshow|comedy|show|park)\b", 4),
        (r"\b(?:entertainment|party|weekend|streaming|club)\b", 2),
    ],
    "Education": [
        (r"\b(?:tuition|udemy|coursera|edx|textbooks?|stationery|notebook|exam|coaching|library|workshop|seminar|degree|scholarship|school|university)\b", 3),
        (r"\b(?:course|class|study|learn(?:ing)?|college|books?)\b", 1),
    ],
    "Healthcare": [
        (r"\b(?:pharmacy|medicine|medical|doctor|hospital|clinic|dental|dentist|checkup|lab\s*test|blood\s*test|vitamins?|health\s*care|healthcare|therapy|physio|prescription|1mg|pharmeasy|apollo|optician|glasses)\b", 4),
        (r"\b(?:health|tablet|painkiller|vaccine)\b", 2),
    ],
    "Bills & Utilities": [
        (r"\b(?:electricity|power\s*bill|water\s*bill|broadband|wifi|wi-fi|internet|fiber|jio|airtel|vodafone|mobile\s*recharge|recharge|postpaid|prepaid|gas\s*bill|lpg|cylinder|rent|maintenance|insurance|emi|tax|utility|utilities)\b", 3),
        (r"\b(?:bill|monthly|subscription|plan|plan\s*renewal)\b", 1),
    ],
    "Travel": [
        (r"\b(?:flight|airline|indigo|air\s*india|vistara|hotel|resort|airbnb|hostel|booking|luggage|visa|passport|vacation|holiday|trip|tour|makemytrip|goibibo|irctc|railway|intercity)\b", 4),
        (r"\b(?:travel|airport|getaway|stay)\b", 2),
    ],
    "Personal Care": [
        (r"\b(?:haircut|salon|barber|spa|massage|skincare|facial|manicure|pedicure|grooming|shampoo|cosmetics|makeup|perfume|nykaa|gym|fitness|yoga|pilates|wellness)\b", 4),
        (r"\b(?:personal\s*care|self\s*care|hygiene)\b", 2),
    ],
}

COMPILED_SUGGESTION_RULES = {
    category: [(re.compile(pattern, re.IGNORECASE), weight) for pattern, weight in rules]
    for category, rules in CATEGORY_SUGGESTION_KEYWORDS.items()
}


def suggest_expense_category(title="", description=""):
    """Suggest the most likely predefined expense category based on title and description text."""
    combined = f"{title or ''} {description or ''}".strip()
    if not combined:
        return None

    best_category = None
    best_score = 0
    for category, rules in COMPILED_SUGGESTION_RULES.items():
        score = 0
        for regex, weight in rules:
            matches = regex.findall(combined)
            if matches:
                score += weight * len(matches)
        if score > best_score:
            best_score = score
            best_category = category

    return best_category if best_score > 0 else None

PERIOD_LABELS = {
    "all": "All time",
    "today": "Today",
    "this-week": "This week",
    "this-month": "This month",
    "last-month": "Last month",
    "this-year": "This year",
    "custom": "Custom range",
}


def _normalize_category_key(category_name):
    """Map an expense category name to a canonical CSS theme key."""
    cleaned = (category_name or "").strip().lower()
    if not cleaned:
        return "default"
    return CATEGORY_KEY_MAP.get(cleaned, "other")


def _parse_iso_date(raw_date):
    """Parse an ISO YYYY-MM-DD date string into a date object, or None."""
    value = (raw_date or "").strip()
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        return None


OVERALL_BUDGET_KEY = "__total__"
MONTH_KEY_RE = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")


def _resolve_month_key(raw_month=None, today=None):
    """Resolve a YYYY-MM month parameter into (month_key, start_iso, end_iso, month_label)."""
    ref_day = today or date.today()
    cleaned = str(raw_month or "").strip()
    match = MONTH_KEY_RE.match(cleaned)
    if match:
        year = int(match.group(1))
        month = int(match.group(2))
    else:
        year = ref_day.year
        month = ref_day.month

    last_day = calendar.monthrange(year, month)[1]
    start_d = date(year, month, 1)
    end_d = date(year, month, last_day)
    month_key = f"{year:04d}-{month:02d}"
    return month_key, start_d.isoformat(), end_d.isoformat(), start_d.strftime("%B %Y")


def _build_budget_overview(user_id, month_key=None):
    """Calculate live monthly budget usage, warnings, and remaining limits from actual expenses."""
    resolved_month, start_iso, end_iso, month_label = _resolve_month_key(month_key)
    budget_rows = get_budgets_by_user_month(user_id, resolved_month)
    summary = get_user_expense_summary(user_id, start_date=start_iso, end_date=end_iso)
    cat_rows = get_user_category_breakdown(user_id, start_date=start_iso, end_date=end_iso)

    total_month_spent = float(summary["total_spent"])
    spend_by_key = {}
    spend_by_lower = {}
    for row in cat_rows:
        amt = float(row["total"])
        cat_name = str(row["category"] or "")
        cat_key = _normalize_category_key(cat_name)
        spend_by_key[cat_key] = spend_by_key.get(cat_key, 0.0) + amt
        spend_by_lower[cat_name.strip().lower()] = spend_by_lower.get(cat_name.strip().lower(), 0.0) + amt

    items = []
    overall_row = None
    allocated_limit = 0.0
    allocated_spent = 0.0
    warnings_count = 0
    exceeded_count = 0

    for row in budget_rows:
        cat_raw = str(row["category"] or "").strip()
        is_overall = cat_raw == OVERALL_BUDGET_KEY
        limit_val = float(row["amount_limit"])

        if is_overall:
            overall_row = row
            spent_val = total_month_spent
            cat_key = "default"
            display_label = "Overall Monthly Budget"
        else:
            cat_key = _normalize_category_key(cat_raw)
            display_label = cat_raw
            if cat_key != "other" and cat_raw.lower() in CATEGORY_KEY_MAP:
                spent_val = spend_by_key.get(cat_key, 0.0)
            elif cat_raw.lower() in spend_by_lower:
                spent_val = spend_by_lower[cat_raw.lower()]
            else:
                spent_val = spend_by_key.get(cat_key, 0.0)
            allocated_limit += limit_val
            allocated_spent += spent_val

        pct_used = round((spent_val / limit_val) * 100, 1) if limit_val > 0 else 0.0
        remaining = limit_val - spent_val
        is_over = limit_val > 0 and spent_val > limit_val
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
                "amount_limit": round(limit_val, 2),
                "formatted_limit": _format_inr(limit_val),
                "spent": round(spent_val, 2),
                "formatted_spent": _format_inr(spent_val),
                "remaining": round(remaining, 2),
                "formatted_remaining": _format_inr(abs(remaining)),
                "is_over": is_over,
                "pct_used": pct_used,
                "bar_pct": round(min(100.0, pct_used), 1) if limit_val > 0 else 0.0,
                "status": status,
            }
        )

    if overall_row is not None:
        eff_limit = float(overall_row["amount_limit"])
        eff_spent = total_month_spent
        overall_status = (
            "exceeded"
            if eff_limit > 0 and eff_spent > eff_limit
            else ("warn" if eff_limit > 0 and (eff_spent / eff_limit) * 100 >= 75.0 else "ok")
        )
    elif allocated_limit > 0:
        eff_limit = allocated_limit
        eff_spent = allocated_spent
        overall_status = (
            "exceeded"
            if eff_spent > eff_limit
            else ("warn" if (eff_spent / eff_limit) * 100 >= 75.0 else "ok")
        )
    else:
        eff_limit = 0.0
        eff_spent = total_month_spent
        overall_status = "unset"

    eff_pct = round((eff_spent / eff_limit) * 100, 1) if eff_limit > 0 else 0.0
    eff_remaining = eff_limit - eff_spent

    return {
        "month": resolved_month,
        "month_label": month_label,
        "overall": {
            "budget_id": int(overall_row["id"]) if overall_row is not None else None,
            "has_explicit_overall": overall_row is not None,
            "limit": round(eff_limit, 2),
            "formatted_limit": _format_inr(eff_limit),
            "spent": round(eff_spent, 2),
            "formatted_spent": _format_inr(eff_spent),
            "remaining": round(eff_remaining, 2),
            "formatted_remaining": _format_inr(abs(eff_remaining)),
            "is_over": eff_limit > 0 and eff_spent > eff_limit,
            "pct_used": eff_pct,
            "bar_pct": round(min(100.0, eff_pct), 1) if eff_limit > 0 else 0.0,
            "status": overall_status,
            "allocated_categories_total": round(allocated_limit, 2),
            "formatted_allocated_categories_total": _format_inr(allocated_limit),
            "total_month_spent": round(total_month_spent, 2),
            "formatted_total_month_spent": _format_inr(total_month_spent),
        },
        "items": items,
        "warnings_count": warnings_count,
        "exceeded_count": exceeded_count,
    }


def _format_compact_inr(amount):
    """Format an INR amount compactly for calendar day cells and micro-labels."""
    num = float(amount or 0)
    if num >= 100000:
        val = f"{num / 100000:.1f}".rstrip("0").rstrip(".")
        return f"₹{val}L"
    if num >= 1000:
        val = f"{num / 1000:.1f}".rstrip("0").rstrip(".")
        return f"₹{val}k"
    return f"₹{round(num):,}"


def _build_monthly_recap_and_calendar(user_id, month_key=None):
    """Build monthly financial recap metrics and a full interactive calendar matrix from actual expenses."""
    resolved_month, start_iso, end_iso, month_label = _resolve_month_key(month_key)
    start_d = datetime.strptime(start_iso, "%Y-%m-%d").date()
    end_d = datetime.strptime(end_iso, "%Y-%m-%d").date()
    today_d = date.today()
    today_iso = today_d.isoformat()

    prev_anchor = start_d - timedelta(days=1)
    prev_month_key, prev_start_iso, prev_end_iso, prev_month_label = _resolve_month_key(
        prev_anchor.strftime("%Y-%m")
    )

    summary = get_user_expense_summary(user_id, start_date=start_iso, end_date=end_iso)
    prev_summary = get_user_expense_summary(user_id, start_date=prev_start_iso, end_date=prev_end_iso)
    cat_rows = get_user_category_breakdown(user_id, start_date=start_iso, end_date=end_iso)
    timeline_rows = get_user_spending_timeline(user_id, start_date=start_iso, end_date=end_iso, limit=40)
    largest_row = get_user_largest_expense(user_id, start_date=start_iso, end_date=end_iso)

    total_spent = float(summary["total_spent"])
    expense_count = int(summary["expense_count"])
    prev_total = float(prev_summary["total_spent"])
    categories, _ = _format_category_breakdown(cat_rows)

    days_in_month = (end_d - start_d).days + 1
    if resolved_month == today_d.strftime("%Y-%m"):
        span_days = max(1, today_d.day)
    elif start_d > today_d:
        span_days = 1
    else:
        span_days = days_in_month
    avg_daily = round(total_spent / span_days, 2) if total_spent > 0 else 0.0

    day_map = {}
    max_day_total = 0.0
    most_expensive_day = None
    for row in timeline_rows:
        iso_d = row["date"]
        amt = float(row["total"])
        cnt = int(row["count"])
        day_map[iso_d] = {"total": amt, "count": cnt}
        if amt > max_day_total:
            max_day_total = amt
        if most_expensive_day is None or amt > most_expensive_day["total"]:
            most_expensive_day = {
                "date": iso_d,
                "formatted_date": _format_display_date(iso_d),
                "total": round(amt, 2),
                "formatted_total": _format_inr(amt),
                "count": cnt,
            }

    active_days = len(day_map)
    avg_active_day = (total_spent / active_days) if active_days > 0 else 0.0
    high_spend_threshold = round(avg_active_day * 1.65, 2) if active_days >= 3 else 0.0

    delta_amount = round(total_spent - prev_total, 2)
    if prev_total > 0:
        delta_pct = round(((total_spent - prev_total) / prev_total) * 100, 1)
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
        l_amt = float(largest_row["amount"])
        l_keys = largest_row.keys()
        l_desc = (largest_row["description"] or "").strip()
        l_title = (
            (largest_row["title"] or "").strip() if "title" in l_keys else ""
        ) or generate_default_expense_title(l_desc, largest_row["category"])
        largest_expense = {
            "id": int(largest_row["id"]),
            "title": l_title,
            "amount": round(l_amt, 2),
            "formatted_amount": _format_inr(l_amt),
            "category": largest_row["category"],
            "category_key": _normalize_category_key(largest_row["category"]),
            "date": largest_row["date"],
            "formatted_date": _format_display_date(largest_row["date"]),
            "description": l_title,
        }

    # Build Monday-first 7-column calendar cells for the target month
    cells = []
    leading_blanks = start_d.weekday()
    for _ in range(leading_blanks):
        cells.append({"in_month": False})

    for day_num in range(1, days_in_month + 1):
        cur_d = date(start_d.year, start_d.month, day_num)
        cur_iso = cur_d.isoformat()
        info = day_map.get(cur_iso)
        day_total = float(info["total"]) if info else 0.0
        day_count = int(info["count"]) if info else 0

        if day_total <= 0 or max_day_total <= 0:
            tier = 0
        else:
            ratio = day_total / max_day_total
            if ratio <= 0.25:
                tier = 1
            elif ratio <= 0.5:
                tier = 2
            elif ratio <= 0.75:
                tier = 3
            else:
                tier = 4

        is_high_spend = bool(
            high_spend_threshold > 0 and day_total >= high_spend_threshold and day_total > 0
        )

        cells.append(
            {
                "in_month": True,
                "date": cur_iso,
                "day": day_num,
                "formatted_date": _format_display_date(cur_iso),
                "total": round(day_total, 2),
                "compact_total": _format_compact_inr(day_total) if day_total > 0 else "",
                "formatted_total": _format_inr(day_total),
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
            "total_spent": round(total_spent, 2),
            "formatted_total_spent": _format_inr(total_spent),
            "expense_count": expense_count,
            "active_days": active_days,
            "avg_daily": avg_daily,
            "formatted_avg_daily": _format_inr(avg_daily),
            "top_category": top_category,
            "largest_expense": largest_expense,
            "most_expensive_day": most_expensive_day,
            "categories": categories[:5],
            "comparison": {
                "prev_month": prev_month_key,
                "prev_month_label": prev_month_label,
                "prev_total": round(prev_total, 2),
                "formatted_prev_total": _format_inr(prev_total),
                "delta_amount": delta_amount,
                "formatted_delta_amount": _format_inr(abs(delta_amount)),
                "delta_pct": delta_pct,
                "direction": direction,
            },
        },
        "calendar": {
            "month": resolved_month,
            "month_label": month_label,
            "days_in_month": days_in_month,
            "active_days": active_days,
            "high_spend_threshold": high_spend_threshold,
            "formatted_high_spend_threshold": _format_inr(high_spend_threshold) if high_spend_threshold > 0 else None,
            "cells": cells,
        },
    }


def _resolve_period_range(period, start_date_raw=None, end_date_raw=None, today=None):
    """Resolve a period selector into (normalized_period, start_iso, end_iso, label)."""
    ref_day = today or date.today()
    key = (period or "all").strip().lower()

    if key == "today":
        today_iso = ref_day.isoformat()
        return "today", today_iso, today_iso, PERIOD_LABELS["today"]

    if key == "this-week":
        week_start = ref_day - timedelta(days=ref_day.weekday())
        week_end = week_start + timedelta(days=6)
        return "this-week", week_start.isoformat(), week_end.isoformat(), PERIOD_LABELS["this-week"]

    if key == "this-month":
        last_day = calendar.monthrange(ref_day.year, ref_day.month)[1]
        month_start = ref_day.replace(day=1)
        month_end = ref_day.replace(day=last_day)
        return "this-month", month_start.isoformat(), month_end.isoformat(), PERIOD_LABELS["this-month"]

    if key == "last-month":
        first_this_month = ref_day.replace(day=1)
        last_prev_month = first_this_month - timedelta(days=1)
        first_prev_month = last_prev_month.replace(day=1)
        return "last-month", first_prev_month.isoformat(), last_prev_month.isoformat(), PERIOD_LABELS["last-month"]

    if key == "this-year":
        year_start = ref_day.replace(month=1, day=1)
        year_end = ref_day.replace(month=12, day=31)
        return "this-year", year_start.isoformat(), year_end.isoformat(), PERIOD_LABELS["this-year"]

    if key == "custom":
        start_d = _parse_iso_date(start_date_raw)
        end_d = _parse_iso_date(end_date_raw)
        if start_d and end_d and start_d > end_d:
            start_d, end_d = end_d, start_d
        start_iso = start_d.isoformat() if start_d else None
        end_iso = end_d.isoformat() if end_d else None
        return "custom", start_iso, end_iso, PERIOD_LABELS["custom"]

    return "all", None, None, PERIOD_LABELS["all"]


def _format_transaction_row(row):
    """Serialize a database expense row for profile rendering and JSON APIs."""
    amount = float(row["amount"])
    keys = row.keys()
    raw_desc = (row["description"] or "").strip() if "description" in keys else ""
    raw_title = (row["title"] or "").strip() if "title" in keys else ""
    effective_title = raw_title or generate_default_expense_title(raw_desc, row["category"])
    payment_method = (row["payment_method"] or "").strip() if "payment_method" in keys else ""
    receipt_filename = row["receipt_filename"] if "receipt_filename" in keys else None
    receipt_url = _receipt_url_for(row["id"], receipt_filename)
    updated_at = row["updated_at"] if "updated_at" in keys else None
    is_income = (row["category"] or "").strip().lower() == "income"
    return {
        "id": row["id"],
        "title": effective_title,
        "date": _format_display_date(row["date"]),
        "iso_date": row["date"],
        "description": raw_desc,
        "category": row["category"],
        "category_key": _normalize_category_key(row["category"]),
        "transaction_type": "income" if is_income else "expense",
        "amount": amount,
        "formatted_amount": _format_inr(amount),
        "payment_method": payment_method,
        "has_receipt": bool(receipt_url),
        "receipt_url": receipt_url,
        "updated_at": updated_at,
    }


def _format_category_breakdown(rows):
    """Build sorted category breakdown dicts with percentages from DB rows."""
    total_spent = sum(float(row["total"]) for row in rows)
    categories = []
    for row in rows:
        amount = float(row["total"])
        pct = round((amount / total_spent) * 100, 1) if total_spent > 0 else 0.0
        categories.append(
            {
                "category": row["category"],
                "key": _normalize_category_key(row["category"]),
                "count": int(row["count"]),
                "total": amount,
                "pct": pct,
                "formatted_total": _format_inr(amount),
            }
        )
    return categories, total_spent


SPENDING_CARD_PALETTE = {
    "entertainment": ((244, 63, 148), (232, 121, 200)),
    "food": ((251, 126, 36), (253, 174, 88)),
    "shopping": ((245, 178, 26), (253, 214, 78)),
    "transport": ((56, 134, 246), (112, 178, 252)),
    "travel": ((20, 184, 152), (82, 214, 172)),
    "health": ((239, 68, 68), (251, 124, 118)),
    "education": ((91, 82, 238), (138, 132, 248)),
    "bills": ((139, 92, 246), (180, 142, 252)),
    "groceries": ((22, 163, 74), (74, 222, 128)),
    "personal-care": ((14, 165, 233), (103, 232, 249)),
    "other": ((122, 130, 146), (168, 176, 190)),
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


def _clamp(value, low, high):
    """Clamp a numeric value into [low, high]."""
    return max(low, min(high, value))


def _rgba(rgb, alpha):
    """Format an (r, g, b) tuple and alpha into a CSS rgba() string."""
    r, g, b = rgb
    return f"rgba({int(r)}, {int(g)}, {int(b)}, {round(alpha, 3)})"


def _mix_over_pearl(rgb, weight, pearl=(248, 250, 253)):
    """Blend an RGB color softly into a luminous pearl base."""
    return tuple(round(pearl[i] * (1.0 - weight) + rgb[i] * weight) for i in range(3))


def _make_card_slot(anchor_idx, rgb, alpha, rx, category_key="default"):
    """Build a single radial gradient slot configuration dict."""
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


def _build_spending_card_data(categories, total_spent, period="all", period_label="All time"):
    """Compute proportional category weights and organic multi-radial gradient slots for the spending card."""
    aggregated = {}
    for item in categories:
        amount = float(item.get("total", 0.0) or 0.0)
        if amount <= 0:
            continue
        key = item.get("key") or _normalize_category_key(item.get("category"))
        if key not in SPENDING_CARD_PALETTE:
            key = "other"
        entry = aggregated.get(key)
        if entry is None:
            aggregated[key] = {
                "key": key,
                "category": item.get("category") or key.title(),
                "total": amount,
                "count": int(item.get("count", 0) or 0),
                "_top_amount": amount,
            }
        else:
            entry["total"] += amount
            entry["count"] += int(item.get("count", 0) or 0)
            if amount > entry["_top_amount"]:
                entry["category"] = item.get("category") or entry["category"]
                entry["_top_amount"] = amount

    total_amount = sum(entry["total"] for entry in aggregated.values())
    if total_amount <= 0 or total_spent <= 0:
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
            "formatted_total_spent": _format_inr(0.0),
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

    ordered = sorted(aggregated.values(), key=lambda entry: (-entry["total"], entry["category"]))
    groups = []
    for entry in ordered:
        share = entry["total"] / total_amount
        groups.append(
            {
                "key": entry["key"],
                "category": entry["category"],
                "count": entry["count"],
                "total": round(entry["total"], 2),
                "share": round(share, 4),
                "pct": round(share * 100, 1),
                "formatted_total": _format_inr(entry["total"]),
            }
        )

    dominant = groups[0]
    dom_key = dominant["key"]
    dom_primary, dom_tint = SPENDING_CARD_PALETTE.get(dom_key, SPENDING_CARD_PALETTE["other"])
    top_share = dominant["share"]

    slots_by_anchor = {}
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

    final_slots = []
    for anchor_idx in range(len(SPENDING_CARD_ANCHORS)):
        if anchor_idx in slots_by_anchor:
            final_slots.append(slots_by_anchor[anchor_idx])
        else:
            final_slots.append(_make_card_slot(anchor_idx, (255, 255, 255), 0.0, 0, "default"))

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
        "total_spent": float(total_spent),
        "formatted_total_spent": _format_inr(float(total_spent)),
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


def _format_spending_timeline(rows):
    """Build chronological daily spending points for interactive dashboard charts."""
    points = []
    for row in rows:
        amount = float(row["total"])
        iso_date = row["date"]
        try:
            short_label = datetime.strptime(iso_date, "%Y-%m-%d").strftime("%b %d")
        except (TypeError, ValueError):
            short_label = str(iso_date)
        points.append(
            {
                "date": iso_date,
                "label": short_label,
                "formatted_date": _format_display_date(iso_date),
                "total": round(amount, 2),
                "formatted_total": _format_inr(amount),
                "count": int(row["count"]),
            }
        )
    return points


def _format_monthly_spending_timeline(rows):
    """Build chronological monthly spending & income aggregates for dashboard trend charts."""
    points = []
    for row in rows:
        month_key = str(row["month"] or "")
        expense_total = float(row["expense_total"])
        income_total = float(row["income_total"])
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
                "expense_total": round(expense_total, 2),
                "formatted_expense_total": _format_inr(expense_total),
                "income_total": round(income_total, 2),
                "formatted_income_total": _format_inr(income_total),
                "expense_count": int(row["expense_count"]),
            }
        )
    return points


ALLOWED_RECURRING_FREQUENCIES = {"daily", "weekly", "monthly", "yearly"}


def _format_recurring_row(row, today=None):
    """Serialize a recurring expense row with reminder timing metadata."""
    ref_day = today or date.today()
    next_d = _parse_iso_date(row["next_run_date"])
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
        due_hint = f"Next: {_format_display_date(row['next_run_date'])}"

    gen_count = 0
    try:
        gen_count = int(row["generated_count"])
    except (KeyError, IndexError, TypeError, ValueError):
        gen_count = 0

    return {
        "id": int(row["id"]),
        "amount": float(row["amount"]),
        "formatted_amount": _format_inr(float(row["amount"])),
        "category": row["category"],
        "category_key": _normalize_category_key(row["category"]),
        "description": row["description"],
        "frequency": row["frequency"],
        "frequency_label": str(row["frequency"]).capitalize(),
        "start_date": row["start_date"],
        "formatted_start_date": _format_display_date(row["start_date"]),
        "next_run_date": row["next_run_date"],
        "formatted_next_run_date": _format_display_date(row["next_run_date"]),
        "last_generated_date": row["last_generated_date"],
        "is_paused": is_paused,
        "is_upcoming": is_upcoming,
        "days_until_due": days_until,
        "due_hint": due_hint,
        "generated_count": gen_count,
    }


def _build_recurring_overview(user_id, *, auto_process=False):
    """Process optional due recurring schedules and serialize all rules + upcoming reminders."""
    posted = process_due_recurring_expenses(user_id) if auto_process else []
    rows = get_recurring_expenses_by_user(user_id)
    today_d = date.today()
    items = [_format_recurring_row(row, today=today_d) for row in rows]
    upcoming = [item for item in items if item["is_upcoming"]]
    active_monthly_est = 0.0
    for item in items:
        if item["is_paused"]:
            continue
        amt = item["amount"]
        freq = item["frequency"]
        if freq == "daily":
            active_monthly_est += amt * 30.0
        elif freq == "weekly":
            active_monthly_est += amt * 4.33
        elif freq == "monthly":
            active_monthly_est += amt
        elif freq == "yearly":
            active_monthly_est += amt / 12.0

    return {
        "items": items,
        "upcoming": upcoming,
        "active_count": sum(1 for item in items if not item["is_paused"]),
        "estimated_monthly_total": round(active_monthly_est, 2),
        "formatted_estimated_monthly_total": _format_inr(active_monthly_est),
        "newly_posted_count": len(posted),
        "newly_posted": posted,
    }


def _build_spending_insights(
    user_id,
    *,
    period,
    start_date,
    end_date,
    total_spent,
    expense_count,
    categories,
    timeline,
    largest_row,
    budgets_overview=None,
    recurring_overview=None,
):
    """Build intelligent, data-backed spending insights from real user transactions, budgets, and recurring schedules."""
    insights = []

    if expense_count <= 0 or total_spent <= 0:
        return insights

    # 1. Daily pace insight across the active date span
    today_date = date.today()
    start_d = _parse_iso_date(start_date) if start_date else None
    end_d = _parse_iso_date(end_date) if end_date else None
    if not start_d and timeline:
        start_d = _parse_iso_date(timeline[0].get("date"))
    if not end_d and timeline:
        end_d = _parse_iso_date(timeline[-1].get("date"))

    if start_d and end_d:
        effective_end = min(end_d, today_date) if start_d <= today_date else end_d
        span_days = max(1, (effective_end - start_d).days + 1)
    else:
        span_days = max(1, len(timeline))

    daily_avg = total_spent / span_days
    active_days = len(timeline)
    insights.append(
        {
            "id": "daily_pace",
            "label": "Daily pace",
            "value": f"{_format_inr(daily_avg)} / day",
            "detail": f"Across {span_days} day{'s' if span_days != 1 else ''} · {active_days} active",
            "tone": "neutral",
            "action": "focus_trend",
        }
    )

    # 2. Largest single expense in the selected period
    if largest_row is not None:
        largest_amount = float(largest_row["amount"])
        l_keys = largest_row.keys()
        largest_desc = (
            (largest_row["title"] or "").strip() if "title" in l_keys else ""
        ) or (largest_row["description"] or "").strip() or largest_row["category"]
        insights.append(
            {
                "id": "largest_expense",
                "label": "Largest expense",
                "value": _format_inr(largest_amount),
                "detail": f"{largest_desc} · {_format_display_date(largest_row['date'])}",
                "tone": "accent",
                "action": "filter_day",
                "iso_date": largest_row["date"],
                "category": largest_row["category"],
                "category_key": _normalize_category_key(largest_row["category"]),
                "expense_id": largest_row["id"],
            }
        )

    # 3. Budget usage alert or progress insight (from actual spend vs set budget)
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

    # 4. Real category month-over-month spending change
    _, this_m_start, this_m_end, _ = _resolve_month_key()
    prev_m_anchor = datetime.strptime(this_m_start, "%Y-%m-%d").date() - timedelta(days=1)
    _, prev_m_start, prev_m_end, _ = _resolve_month_key(prev_m_anchor.strftime("%Y-%m"))
    cur_m_cats, _ = _format_category_breakdown(
        get_user_category_breakdown(user_id, start_date=this_m_start, end_date=this_m_end)
    )
    prev_m_cats, _ = _format_category_breakdown(
        get_user_category_breakdown(user_id, start_date=prev_m_start, end_date=prev_m_end)
    )
    prev_map = {c["key"]: c["total"] for c in prev_m_cats}
    best_shift = None
    for cat in cur_m_cats:
        prev_val = prev_map.get(cat["key"], 0.0)
        if prev_val >= 50.0 and cat["total"] > 0:
            pct_diff = round(((cat["total"] - prev_val) / prev_val) * 100, 1)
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

    # 5. Highest spending day in view (e.g. "Your highest spending day was November 15.")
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

    # 6. Upcoming recurring reminder within next 7 days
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

    # 7. Graceful insufficient-history guidance OR period comparison / top concentration
    if len(insights) < 3:
        if period == "this-month":
            _, prev_start, prev_end, _ = _resolve_period_range("last-month")
            prev_summary = get_user_expense_summary(user_id, start_date=prev_start, end_date=prev_end)
            prev_total = float(prev_summary["total_spent"])
            if prev_total > 0:
                delta_pct = round(((total_spent - prev_total) / prev_total) * 100, 1)
                sign = "+" if delta_pct > 0 else ""
                tone = "warn" if delta_pct > 10 else ("good" if delta_pct < -5 else "neutral")
                insights.append(
                    {
                        "id": "period_delta",
                        "label": "Vs last month",
                        "value": f"{sign}{delta_pct}%",
                        "detail": f"Compared to {_format_inr(prev_total)} last month",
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


def _build_profile_data(
    user_id,
    start_date=None,
    end_date=None,
    limit=5,
    category=None,
    sort="newest",
    period="all",
    period_label="All time",
    search=None,
    exact_date=None,
    month_key=None,
    tx_type=None,
):
    """Build summary metrics, income/balance totals, dominant theme, spending card data, category breakdown, timeline, insights, budgets, recurring, and recent rows from SQLite."""
    recurring_overview = _build_recurring_overview(user_id, auto_process=True)
    budgets = _build_budget_overview(user_id, month_key=month_key)
    summary = get_user_expense_summary(user_id, start_date=start_date, end_date=end_date)
    income_summary = get_user_income_summary(user_id, start_date=start_date, end_date=end_date)
    category_rows = get_user_category_breakdown(user_id, start_date=start_date, end_date=end_date)
    timeline_rows = get_user_spending_timeline(user_id, start_date=start_date, end_date=end_date)
    monthly_rows = get_user_monthly_spending_timeline(user_id, months=6, end_date=end_date)
    largest_row = get_user_largest_expense(user_id, start_date=start_date, end_date=end_date)
    recent_rows = get_recent_expenses_by_user(
        user_id,
        limit=limit,
        category=category,
        sort=sort,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
        tx_type=tx_type,
    )

    categories, total_category_spent = _format_category_breakdown(category_rows)
    recent_expenses = [_format_transaction_row(row) for row in recent_rows]
    timeline = _format_spending_timeline(timeline_rows)
    monthly_timeline = _format_monthly_spending_timeline(monthly_rows)
    insights = _build_spending_insights(
        user_id,
        period=period,
        start_date=start_date,
        end_date=end_date,
        total_spent=float(summary["total_spent"]),
        expense_count=summary["expense_count"],
        categories=categories,
        timeline=timeline,
        largest_row=largest_row,
        budgets_overview=budgets,
        recurring_overview=recurring_overview,
    )

    dominant_name = summary["top_category_name"]
    dominant_key = _normalize_category_key(dominant_name)
    dominant_amount = float(summary["top_category_amount"])
    dominant_share = (
        round((dominant_amount / total_category_spent) * 100, 1)
        if total_category_spent > 0 and dominant_name
        else 0.0
    )

    spending_card = _build_spending_card_data(
        categories,
        total_spent=float(summary["total_spent"]),
        period=period,
        period_label=period_label,
    )

    total_spent = float(summary["total_spent"])
    total_income = float(income_summary["total_income"])
    net_balance = total_income - total_spent

    return {
        "expense_count": summary["expense_count"],
        "total_spent": total_spent,
        "formatted_total_spent": _format_inr(total_spent),
        "income_count": income_summary["income_count"],
        "total_income": total_income,
        "formatted_total_income": _format_inr(total_income),
        "balance": net_balance,
        "formatted_balance": _format_inr(net_balance),
        "is_balance_positive": net_balance >= 0,
        "top_category_name": dominant_name or "No expenses yet",
        "top_category_amount": float(summary["top_category_amount"]),
        "formatted_top_category_amount": _format_inr(float(summary["top_category_amount"])),
        "dominant_category_name": dominant_name,
        "dominant_category_key": dominant_key,
        "dominant_category_share": dominant_share,
        "categories": categories,
        "timeline": timeline,
        "monthly_timeline": monthly_timeline,
        "insights": insights,
        "budgets": budgets,
        "recurring": recurring_overview,
        "recent_expenses": recent_expenses,
        "spending_card": spending_card,
    }


@app.context_processor
def inject_dominant_theme():
    """Expose the signed-in user's dominant spending category key, theme preference, and avatar metadata to all templates."""
    user_id = session.get("user_id")
    if not user_id:
        return {
            "dominant_category_key": "default",
            "current_user_avatar_url": None,
            "current_user_initials": "U",
            "current_user_name": "",
            "current_user_email": "",
            "user_theme_preference": "dark",
        }
    summary = get_user_expense_summary(user_id)
    user = get_user_by_id(user_id)
    avatar_url = _avatar_url_for(user["profile_picture"]) if user else None
    initials = _get_user_initials(user["name"] if user else session.get("user_name", "U"))
    theme_pref = _normalize_theme_preference(user["theme_preference"] if user else "system")
    return {
        "dominant_category_key": _normalize_category_key(summary["top_category_name"]),
        "current_user_avatar_url": avatar_url,
        "current_user_initials": initials,
        "current_user_name": user["name"] if user else session.get("user_name", ""),
        "current_user_email": user["email"] if user else "",
        "user_theme_preference": theme_pref,
    }


# ------------------------------------------------------------------ #
# Routes                                                              #
# ------------------------------------------------------------------ #

@app.route("/")
def landing():
    if "user_id" in session:
        return redirect(url_for("dashboard"))
    return render_template("landing.html")


@app.route("/welcome")
def welcome():
    return render_template("landing.html")


@app.route("/register", methods=["GET", "POST"])
def register():
    if "user_id" in session:
        return redirect(url_for("dashboard"))

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        error = _validate_registration(name, email, password)
        if error:
            return _render_register_error(error, name, email)

        if get_user_by_email(email) is not None:
            return _render_register_error(DUPLICATE_EMAIL_ERROR, name, email)

        password_hash = generate_password_hash(password)
        try:
            new_user_id = create_user(name, email, password_hash)
            update_user_theme_preference(new_user_id, "dark")
        except sqlite3.IntegrityError:
            return _render_register_error(DUPLICATE_EMAIL_ERROR, name, email)

        return redirect(url_for("login"))

    return render_template("register.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if not email or not password:
            return _render_login_error(MISSING_LOGIN_FIELDS_ERROR, email)

        user = get_user_by_email(email)
        if user is None or not check_password_hash(user["password_hash"], password):
            return _render_login_error(INVALID_LOGIN_ERROR, email)

        session.clear()
        session["user_id"] = user["id"]
        session["user_name"] = user["name"]
        return redirect(url_for("dashboard"))

    if "user_id" in session:
        return redirect(url_for("dashboard"))

    return render_template("login.html")


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


def _get_authenticated_user():
    """Return the active user row for session['user_id'], clearing stale sessions."""
    user = get_user_by_id(session["user_id"])
    if user is None:
        session.clear()
        return None
    return user


def _render_financial_page(template_name, user, *, default_limit=5, active_page="dashboard"):
    """Build real SQLite financial state for the authenticated user and render a workspace page."""
    period, start_date, end_date, period_label = _resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    tx_type = (request.args.get("type", "all") or "all").strip().lower()
    if tx_type not in {"all", "expense", "income"}:
        tx_type = "all"

    profile_data = _build_profile_data(
        user["id"],
        start_date=start_date,
        end_date=end_date,
        limit=default_limit,
        period=period,
        period_label=period_label,
        tx_type=None if tx_type == "all" else tx_type,
    )
    return render_template(
        template_name,
        active_page=active_page,
        user=user,
        initials=_get_user_initials(user["name"]),
        avatar_url=_avatar_url_for(user["profile_picture"]),
        member_since=_format_member_since(user["created_at"]),
        account_created_date=_format_account_created_date(user["created_at"]),
        expense_count=profile_data["expense_count"],
        formatted_total_spent=profile_data["formatted_total_spent"],
        income_count=profile_data["income_count"],
        total_income=profile_data["total_income"],
        formatted_total_income=profile_data["formatted_total_income"],
        net_balance=profile_data["balance"],
        formatted_net_balance=profile_data["formatted_balance"],
        is_balance_positive=profile_data["is_balance_positive"],
        top_category_name=profile_data["top_category_name"],
        top_category_amount=profile_data["formatted_top_category_amount"],
        dominant_category_name=profile_data["dominant_category_name"],
        dominant_category_key=profile_data["dominant_category_key"],
        dominant_category_share=profile_data["dominant_category_share"],
        selected_period=period,
        selected_period_label=period_label,
        selected_start_date=start_date or "",
        selected_end_date=end_date or "",
        selected_tx_type=tx_type,
        categories=profile_data["categories"],
        spending_timeline=profile_data["timeline"],
        monthly_timeline=profile_data["monthly_timeline"],
        spending_insights=profile_data["insights"],
        budgets_overview=profile_data["budgets"],
        recurring_overview=profile_data["recurring"],
        recap_calendar=_build_monthly_recap_and_calendar(user["id"], date.today().strftime("%Y-%m")),
        recent_expenses=profile_data["recent_expenses"],
        spending_card=profile_data["spending_card"],
        expense_categories=PREDEFINED_EXPENSE_CATEGORIES,
        payment_methods=PAYMENT_METHODS,
        default_expense_date=date.today().isoformat(),
        current_month_key=date.today().strftime("%Y-%m"),
    )


@app.route("/dashboard")
@login_required
def dashboard():
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))
    return _render_financial_page("dashboard.html", user, default_limit=5, active_page="dashboard")


@app.route("/transactions")
@login_required
def transactions():
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))
    return _render_financial_page("transactions.html", user, default_limit=50, active_page="transactions")


@app.route("/budgets")
@login_required
def budgets():
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))
    return _render_financial_page("budgets.html", user, default_limit=5, active_page="budgets")


@app.route("/analytics")
@login_required
def analytics():
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))
    return _render_financial_page("analytics.html", user, default_limit=5, active_page="analytics")


@app.route("/profile")
@login_required
def profile():
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    return render_template(
        "profile.html",
        active_page="profile",
        user=user,
        initials=_get_user_initials(user["name"]),
        avatar_url=_avatar_url_for(user["profile_picture"]),
        member_since=_format_member_since(user["created_at"]),
        account_created_date=_format_account_created_date(user["created_at"]),
    )


# ------------------------------------------------------------------ #
# Profile Editing & Avatar Storage Routes                             #
# ------------------------------------------------------------------ #


@app.route("/avatars/<path:filename>")
def serve_avatar(filename):
    """Serve validated user profile pictures safely from AVATAR_UPLOAD_DIR."""
    clean_name = os.path.basename(filename or "")
    if clean_name != filename or not AVATAR_FILENAME_RE.match(clean_name):
        abort(404)
    upload_dir = os.path.realpath(AVATAR_UPLOAD_DIR)
    target_path = os.path.realpath(os.path.join(upload_dir, clean_name))
    if not target_path.startswith(upload_dir + os.sep) or not os.path.isfile(target_path):
        abort(404)
    response = send_from_directory(upload_dir, clean_name, max_age=86400)
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.route("/api/profile", methods=["POST", "PATCH", "PUT"])
@login_required
def update_profile_details():
    """Update authenticated user's editable profile fields (name, email)."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    name = str(payload.get("name", "")).strip()
    email = str(payload.get("email", "")).strip().lower()

    if not name:
        return jsonify({"error": "Please enter your full name."}), 400
    if len(name) > MAX_NAME_LENGTH:
        return jsonify({"error": f"Full name must be {MAX_NAME_LENGTH} characters or fewer."}), 400
    if not email or not EMAIL_PATTERN.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400

    existing = get_user_by_email(email)
    if existing is not None and int(existing["id"]) != int(user["id"]):
        return jsonify({"error": DUPLICATE_EMAIL_ERROR}), 400

    try:
        update_user_profile(user["id"], name, email)
    except sqlite3.IntegrityError:
        return jsonify({"error": DUPLICATE_EMAIL_ERROR}), 400

    session["user_name"] = name
    if "theme_preference" in payload:
        raw_theme = str(payload.get("theme_preference") or "").strip().lower()
        if raw_theme not in ALLOWED_THEME_PREFERENCES:
            return jsonify({"error": "Invalid theme preference. Choose light, dark, or system."}), 400
        update_user_theme_preference(user["id"], raw_theme)

    updated = get_user_by_id(user["id"])
    return jsonify(
        {
            "message": "Profile updated successfully.",
            "user": {
                "name": updated["name"],
                "email": updated["email"],
                "initials": _get_user_initials(updated["name"]),
                "avatar_url": _avatar_url_for(updated["profile_picture"]),
                "theme_preference": _normalize_theme_preference(updated["theme_preference"]),
                "member_since": _format_member_since(updated["created_at"]),
                "account_created_date": _format_account_created_date(updated["created_at"]),
            },
        }
    )


@app.route("/api/profile/theme", methods=["POST", "PUT", "PATCH"])
@login_required
def update_theme_preference_route():
    """Persist the authenticated user's Light / Dark / System theme preference."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    raw_pref = str(payload.get("theme_preference") or payload.get("theme") or "").strip().lower()
    if raw_pref not in ALLOWED_THEME_PREFERENCES:
        return jsonify({"error": "Invalid theme preference. Choose light, dark, or system."}), 400

    update_user_theme_preference(user["id"], raw_pref)
    return jsonify(
        {
            "message": "Theme updated to " + raw_pref + ".",
            "theme_preference": raw_pref,
        }
    )


@app.route("/api/profile/password", methods=["POST", "PUT", "PATCH"])
@login_required
def update_profile_password():
    """Update the authenticated user's password after verifying the current password."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    user_auth = get_user_auth_by_id(user["id"])
    if user_auth is None:
        session.clear()
        return redirect(url_for("login"))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    current_password = str(payload.get("current_password") or "")
    new_password = str(payload.get("new_password") or "")
    confirm_password = payload.get("confirm_password")

    if not current_password:
        return jsonify({"error": "Please enter your current password."}), 400
    if not check_password_hash(user_auth["password_hash"], current_password):
        return jsonify({"error": "Current password is incorrect."}), 400
    if len(new_password) < MIN_PASSWORD_LENGTH or not new_password.strip():
        return jsonify({"error": f"New password must be at least {MIN_PASSWORD_LENGTH} characters long."}), 400
    if confirm_password is not None and new_password != str(confirm_password):
        return jsonify({"error": "New passwords do not match."}), 400
    if new_password == current_password:
        return jsonify({"error": "Choose a new password different from your current password."}), 400

    update_user_password(user["id"], generate_password_hash(new_password))
    return jsonify({"message": "Password updated successfully."})


@app.route("/api/profile/delete", methods=["POST"])
@app.route("/api/profile/account", methods=["DELETE", "POST"])
@login_required
def delete_profile_account():
    """Permanently delete the authenticated user's account after password confirmation."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    user_auth = get_user_auth_by_id(user["id"])
    if user_auth is None:
        session.clear()
        return redirect(url_for("login"))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    password = str(payload.get("password") or "")
    if not password:
        return jsonify({"error": "Please enter your password to confirm account deletion."}), 400
    if not check_password_hash(user_auth["password_hash"], password):
        return jsonify({"error": "Incorrect password. Account was not deleted."}), 400

    avatar_filename = user_auth["profile_picture"]
    receipt_filenames = get_user_receipt_filenames(user["id"])
    deleted = delete_user_by_id(user["id"])
    if not deleted:
        return jsonify({"error": "Account could not be deleted."}), 500

    _safe_remove_avatar_file(avatar_filename)
    for receipt_name in receipt_filenames:
        _safe_remove_receipt_file(receipt_name)

    session.clear()
    return jsonify({"message": "Account deleted successfully.", "redirect": url_for("login")})


@app.route("/api/profile/avatar", methods=["POST", "DELETE"])
@login_required
def manage_profile_avatar():
    """Upload or remove the authenticated user's profile picture."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    if request.method == "DELETE":
        old_filename = user["profile_picture"]
        update_user_profile_picture(user["id"], None)
        _safe_remove_avatar_file(old_filename)
        return jsonify(
            {
                "message": "Profile picture removed.",
                "profile_picture": None,
                "avatar_url": None,
                "initials": _get_user_initials(user["name"]),
            }
        )

    if request.content_length and request.content_length > MAX_AVATAR_BYTES + 131072:
        return jsonify({"error": "Image size must be 5 MB or smaller."}), 400

    upload = request.files.get("avatar") or request.files.get("file")
    if upload is None:
        return jsonify({"error": "Please choose an image file to upload."}), 400

    raw_bytes = upload.stream.read(MAX_AVATAR_BYTES + 1)
    try:
        ext, _content_type = _validate_avatar_image(
            raw_bytes,
            mimetype=upload.mimetype or "",
            filename=upload.filename or "",
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    upload_dir = os.path.realpath(AVATAR_UPLOAD_DIR)
    os.makedirs(upload_dir, exist_ok=True)

    new_filename = f"avatar_{user['id']}_{uuid.uuid4().hex}.{ext}"
    dest_path = os.path.realpath(os.path.join(upload_dir, new_filename))
    if not dest_path.startswith(upload_dir + os.sep):
        return jsonify({"error": "Invalid upload destination."}), 400

    with open(dest_path, "wb") as handle:
        handle.write(raw_bytes)

    old_filename = user["profile_picture"]
    update_user_profile_picture(user["id"], new_filename)
    if old_filename and old_filename != new_filename:
        _safe_remove_avatar_file(old_filename)

    return jsonify(
        {
            "message": "Profile picture updated.",
            "profile_picture": new_filename,
            "avatar_url": _avatar_url_for(new_filename),
            "initials": _get_user_initials(user["name"]),
        }
    )


# ------------------------------------------------------------------ #
# Profile Transaction History Routes                                  #
# ------------------------------------------------------------------ #


@app.route("/api/profile/transactions")
@login_required
def profile_transactions():
    """Return recent transactions for the authenticated user as JSON."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    limit = request.args.get("limit", default=5, type=int)
    limit = max(1, min(limit if limit is not None else 5, 100))
    category = request.args.get("category", default="", type=str).strip() or None
    sort = request.args.get("sort", default="newest", type=str).strip().lower()
    search = request.args.get("q", default="", type=str).strip() or None
    tx_type = (request.args.get("type", default="all", type=str) or "all").strip().lower()
    if tx_type not in {"all", "expense", "income"}:
        tx_type = "all"
    exact_date_obj = _parse_iso_date(request.args.get("date"))
    exact_date = exact_date_obj.isoformat() if exact_date_obj else None
    _, start_date, end_date, _ = _resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )

    rows = get_recent_expenses_by_user(
        user["id"],
        limit=limit,
        category=category,
        sort=sort,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
        tx_type=None if tx_type == "all" else tx_type,
    )
    transactions = []
    for row in rows:
        serialized = _format_transaction_row(row)
        transactions.append(
            {
                "id": serialized["id"],
                "title": serialized["title"],
                "date": serialized["iso_date"],
                "formatted_date": serialized["date"],
                "description": serialized["description"],
                "category": serialized["category"],
                "category_key": serialized["category_key"],
                "transaction_type": serialized["transaction_type"],
                "amount": serialized["amount"],
                "formatted_amount": serialized["formatted_amount"],
                "payment_method": serialized["payment_method"],
                "has_receipt": serialized["has_receipt"],
                "receipt_url": serialized["receipt_url"],
            }
        )

    return jsonify({"transactions": transactions, "count": len(transactions)})


# ------------------------------------------------------------------ #
# Profile Summary Stats Routes                                        #
# ------------------------------------------------------------------ #


@app.route("/api/profile/summary")
@login_required
def profile_summary():
    """Return spending summary metrics for the authenticated user as JSON."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    _, start_date, end_date, _ = _resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    summary = get_user_expense_summary(user["id"], start_date=start_date, end_date=end_date)
    income_summary = get_user_income_summary(user["id"], start_date=start_date, end_date=end_date)
    total_spent = float(summary["total_spent"])
    total_income = float(income_summary["total_income"])
    balance = total_income - total_spent
    top_amount = float(summary["top_category_amount"])

    return jsonify(
        {
            "expense_count": summary["expense_count"],
            "total_spent": total_spent,
            "formatted_total_spent": _format_inr(total_spent),
            "income_count": income_summary["income_count"],
            "total_income": total_income,
            "formatted_total_income": _format_inr(total_income),
            "balance": balance,
            "formatted_balance": _format_inr(balance),
            "is_balance_positive": balance >= 0,
            "top_category_name": summary["top_category_name"] or "No expenses yet",
            "top_category_amount": top_amount,
            "formatted_top_category_amount": _format_inr(top_amount),
        }
    )


# ------------------------------------------------------------------ #
# Profile Category Breakdown Routes                                   #
# ------------------------------------------------------------------ #


@app.route("/api/profile/categories")
@login_required
def profile_categories():
    """Return per-category spending breakdown for the authenticated user as JSON."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    _, start_date, end_date, _ = _resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    rows = get_user_category_breakdown(user["id"], start_date=start_date, end_date=end_date)
    categories, total_spent = _format_category_breakdown(rows)

    return jsonify(
        {
            "categories": categories,
            "total_spent": total_spent,
            "formatted_total_spent": _format_inr(total_spent),
        }
    )


# ------------------------------------------------------------------ #
# Profile Dynamic Theme & Period Overview Route                       #
# ------------------------------------------------------------------ #


@app.route("/api/profile/overview")
@login_required
def profile_overview():
    """Return period-filtered summary, category breakdown, transactions, and dominant theme."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    period, start_date, end_date, period_label = _resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    limit = request.args.get("limit", default=5, type=int)
    limit = max(1, min(limit if limit is not None else 5, 100))
    sort = request.args.get("sort", default="newest", type=str).strip().lower()
    search = request.args.get("q", default="", type=str).strip() or None
    tx_type = (request.args.get("type", default="all", type=str) or "all").strip().lower()
    if tx_type not in {"all", "expense", "income"}:
        tx_type = "all"
    exact_date_obj = _parse_iso_date(request.args.get("date"))
    exact_date = exact_date_obj.isoformat() if exact_date_obj else None
    month_key = request.args.get("month", default="", type=str).strip() or None

    data = _build_profile_data(
        user["id"],
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        sort=sort,
        period=period,
        period_label=period_label,
        search=search,
        exact_date=exact_date,
        month_key=month_key,
        tx_type=None if tx_type == "all" else tx_type,
    )

    overall_budget = (data["budgets"] or {}).get("overall") or {}

    return jsonify(
        {
            "period": period,
            "period_label": period_label,
            "start_date": start_date,
            "end_date": end_date,
            "exact_date": exact_date,
            "dominant_category_name": data["dominant_category_name"],
            "dominant_category_key": data["dominant_category_key"],
            "dominant_category_share": data["dominant_category_share"],
            "summary": {
                "expense_count": data["expense_count"],
                "total_spent": data["total_spent"],
                "formatted_total_spent": data["formatted_total_spent"],
                "income_count": data["income_count"],
                "total_income": data["total_income"],
                "formatted_total_income": data["formatted_total_income"],
                "balance": data["balance"],
                "formatted_balance": data["formatted_balance"],
                "is_balance_positive": data["is_balance_positive"],
                "remaining_budget": float(overall_budget.get("remaining") or 0.0),
                "formatted_remaining_budget": overall_budget.get("formatted_remaining") or "₹0.00",
                "budget_status": overall_budget.get("status") or "unset",
                "top_category_name": data["top_category_name"],
                "top_category_amount": data["top_category_amount"],
                "formatted_top_category_amount": data["formatted_top_category_amount"],
            },
            "categories": data["categories"],
            "timeline": data["timeline"],
            "monthly_timeline": data["monthly_timeline"],
            "insights": data["insights"],
            "budgets": data["budgets"],
            "recurring": data["recurring"],
            "transactions": data["recent_expenses"],
            "spending_card": data["spending_card"],
        }
    )


# ------------------------------------------------------------------ #
# Monthly Budgets CRUD API Routes                                     #
# ------------------------------------------------------------------ #


def _validate_budget_payload(payload):
    """Validate and normalize a monthly budget payload, or raise ValueError."""
    raw_cat = str(payload.get("category", "")).strip()
    if not raw_cat:
        raise ValueError("Please select a category or choose Overall Monthly Budget.")
    if raw_cat.lower() in ("overall", "total", "all", "__total__"):
        category = OVERALL_BUDGET_KEY
    else:
        category = raw_cat
    if len(category) > MAX_EXPENSE_CATEGORY_LENGTH:
        raise ValueError(f"Category must be {MAX_EXPENSE_CATEGORY_LENGTH} characters or fewer.")

    raw_month = str(payload.get("month", "")).strip()
    if raw_month:
        if not MONTH_KEY_RE.match(raw_month):
            raise ValueError("Please choose a valid month (YYYY-MM).")
        month_key = raw_month
    else:
        month_key = date.today().strftime("%Y-%m")

    try:
        limit_val = float(payload.get("amount_limit"))
    except (TypeError, ValueError) as exc:
        raise ValueError("Please enter a valid budget limit.") from exc

    if not math.isfinite(limit_val) or limit_val <= 0:
        raise ValueError("Budget limit must be greater than ₹0.")
    if limit_val > MAX_EXPENSE_AMOUNT:
        raise ValueError("Budget limit is too large.")

    return category, month_key, round(limit_val, 2)


@app.route("/api/budgets", methods=["GET", "POST"])
@login_required
def api_budgets():
    """Fetch monthly budget tracking overview or create/update a category/overall budget."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    if request.method == "GET":
        month_key = request.args.get("month", default="", type=str).strip() or None
        return jsonify(_build_budget_overview(user["id"], month_key=month_key))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    try:
        category, month_key, limit_val = _validate_budget_payload(payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    saved_row = db_upsert_budget(user["id"], category, month_key, limit_val)
    overview = _build_budget_overview(user["id"], month_key=month_key)
    saved_item = next((item for item in overview["items"] if item["id"] == int(saved_row["id"])), None)
    return jsonify(
        {
            "message": "Budget saved.",
            "budget": saved_item,
            "overview": overview,
        }
    ), 201


@app.route("/api/budgets/<int:budget_id>", methods=["PUT", "PATCH", "DELETE"])
@login_required
def api_manage_budget(budget_id):
    """Update or delete an existing budget owned by the authenticated user."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_budget_by_id(budget_id, user["id"])
    if existing is None:
        return jsonify({"error": "Budget not found."}), 404

    if request.method == "DELETE":
        month_key = existing["month"]
        db_delete_budget(budget_id, user["id"])
        overview = _build_budget_overview(user["id"], month_key=month_key)
        return jsonify(
            {
                "message": "Budget removed.",
                "deleted_id": budget_id,
                "overview": overview,
            }
        )

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    merged = {
        "category": payload.get("category", existing["category"]),
        "month": payload.get("month", existing["month"]),
        "amount_limit": payload.get("amount_limit", existing["amount_limit"]),
    }
    try:
        category, month_key, limit_val = _validate_budget_payload(merged)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    updated = db_update_budget_by_id(budget_id, user["id"], category, month_key, limit_val)
    if updated is None:
        return jsonify({"error": "Budget not found."}), 404

    overview = _build_budget_overview(user["id"], month_key=month_key)
    saved_item = next((item for item in overview["items"] if item["id"] == int(updated["id"])), None)
    return jsonify(
        {
            "message": "Budget updated.",
            "budget": saved_item,
            "overview": overview,
        }
    )


# ------------------------------------------------------------------ #
# Monthly Financial Recap & Calendar API Route                        #
# ------------------------------------------------------------------ #


@app.route("/api/recap")
@login_required
def api_monthly_recap():
    """Return monthly recap analytics and interactive calendar matrix for a target month."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    month_key = request.args.get("month", default="", type=str).strip() or None
    return jsonify(_build_monthly_recap_and_calendar(user["id"], month_key=month_key))


# ------------------------------------------------------------------ #
# Recurring Expenses API Routes                                       #
# ------------------------------------------------------------------ #


def _validate_recurring_payload(payload, *, existing=None):
    """Validate recurring expense fields and normalize amount, category, description, frequency, and next date."""
    try:
        amount = float(payload.get("amount", existing["amount"] if existing else None))
    except (TypeError, ValueError) as exc:
        raise ValueError("Please enter a valid recurring amount.") from exc

    if not math.isfinite(amount) or amount <= 0:
        raise ValueError("Amount must be greater than ₹0.")
    if amount > MAX_EXPENSE_AMOUNT:
        raise ValueError("Amount is too large.")

    category = str(payload.get("category", existing["category"] if existing else "")).strip()
    if not category:
        raise ValueError("Please select a category.")
    if len(category) > MAX_EXPENSE_CATEGORY_LENGTH:
        raise ValueError(f"Category must be {MAX_EXPENSE_CATEGORY_LENGTH} characters or fewer.")

    description = str(payload.get("description", existing["description"] if existing else "")).strip()
    if not description:
        description = category
    if len(description) > MAX_EXPENSE_DESCRIPTION_LENGTH:
        raise ValueError(f"Description must be {MAX_EXPENSE_DESCRIPTION_LENGTH} characters or fewer.")

    frequency = str(payload.get("frequency", existing["frequency"] if existing else "monthly")).strip().lower()
    if frequency not in ALLOWED_RECURRING_FREQUENCIES:
        raise ValueError("Frequency must be daily, weekly, monthly, or yearly.")

    date_field = "next_run_date" if existing is not None else "start_date"
    raw_date = payload.get(date_field) or payload.get("start_date") or payload.get("next_run_date")
    if raw_date is None and existing is not None:
        iso_date_obj = _parse_iso_date(existing["next_run_date"])
    else:
        iso_date_obj = _parse_iso_date(str(raw_date or ""))
    if iso_date_obj is None:
        raise ValueError("Please select a valid date.")

    return round(amount, 2), category, description, frequency, iso_date_obj.isoformat()


@app.route("/api/recurring", methods=["GET", "POST"])
@login_required
def api_recurring():
    """List recurring expense schedules (materializing due runs) or create a new schedule."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    if request.method == "GET":
        return jsonify(_build_recurring_overview(user["id"], auto_process=True))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    try:
        amount, category, description, frequency, start_iso = _validate_recurring_payload(payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    rule = db_create_recurring_expense(user["id"], amount, category, description, frequency, start_iso)
    overview = _build_recurring_overview(user["id"], auto_process=True)
    created_item = next((it for it in overview["items"] if it["id"] == int(rule["id"])), None)
    return jsonify(
        {
            "message": "Recurring expense scheduled.",
            "rule": created_item,
            "overview": overview,
        }
    ), 201


@app.route("/api/recurring/<int:rule_id>", methods=["PUT", "PATCH", "DELETE"])
@login_required
def api_manage_recurring(rule_id):
    """Update or delete a recurring expense rule owned by the authenticated user."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_recurring_expense_by_id(rule_id, user["id"])
    if existing is None:
        return jsonify({"error": "Recurring rule not found."}), 404

    if request.method == "DELETE":
        db_delete_recurring_expense(rule_id, user["id"])
        overview = _build_recurring_overview(user["id"], auto_process=False)
        return jsonify(
            {
                "message": "Recurring schedule removed.",
                "deleted_id": rule_id,
                "overview": overview,
            }
        )

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    try:
        amount, category, description, frequency, next_iso = _validate_recurring_payload(payload, existing=existing)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    is_paused = bool(payload.get("is_paused", existing["is_paused"]))
    updated = db_update_recurring_expense(
        rule_id, user["id"], amount, category, description, frequency, next_iso, is_paused
    )
    if updated is None:
        return jsonify({"error": "Recurring rule not found."}), 404

    overview = _build_recurring_overview(user["id"], auto_process=not is_paused)
    saved_item = next((it for it in overview["items"] if it["id"] == int(updated["id"])), None)
    return jsonify(
        {
            "message": "Recurring schedule updated.",
            "rule": saved_item,
            "overview": overview,
        }
    )


@app.route("/api/recurring/<int:rule_id>/toggle", methods=["POST"])
@login_required
def api_toggle_recurring(rule_id):
    """Pause or resume an existing recurring expense rule."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_recurring_expense_by_id(rule_id, user["id"])
    if existing is None:
        return jsonify({"error": "Recurring rule not found."}), 404

    next_paused = not bool(existing["is_paused"])
    next_run = existing["next_run_date"]
    today_iso = date.today().isoformat()
    if not next_paused and next_run < today_iso:
        next_run = today_iso

    db_update_recurring_expense(
        rule_id,
        user["id"],
        float(existing["amount"]),
        existing["category"],
        existing["description"],
        existing["frequency"],
        next_run,
        next_paused,
    )
    overview = _build_recurring_overview(user["id"], auto_process=not next_paused)
    saved_item = next((it for it in overview["items"] if it["id"] == rule_id), None)
    return jsonify(
        {
            "message": "Recurring schedule paused." if next_paused else "Recurring schedule resumed.",
            "rule": saved_item,
            "overview": overview,
        }
    )


@app.route("/api/recurring/<int:rule_id>/history")
@login_required
def api_recurring_history(rule_id):
    """Return generated expenses history for a recurring expense rule owned by user_id."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_recurring_expense_by_id(rule_id, user["id"])
    if existing is None:
        return jsonify({"error": "Recurring rule not found."}), 404

    rows = get_recurring_expense_history(rule_id, user["id"], limit=50)
    history = [_format_transaction_row(r) for r in rows]
    return jsonify(
        {
            "rule": _format_recurring_row(existing),
            "history": history,
            "count": len(history),
        }
    )


# ------------------------------------------------------------------ #
# Interactive Expense CRUD JSON API Routes                            #
# ------------------------------------------------------------------ #

MAX_EXPENSE_TITLE_LENGTH = 100
MAX_EXPENSE_AMOUNT = 100_000_000.0
MAX_EXPENSE_CATEGORY_LENGTH = 40
MAX_EXPENSE_DESCRIPTION_LENGTH = 160
MAX_PAYMENT_METHOD_LENGTH = 40


def _validate_expense_payload(payload, *, existing=None, partial=False):
    """Validate and normalize expense creation/update payload, or raise ValueError."""
    use_existing = partial and existing is not None
    existing_keys = existing.keys() if existing is not None else ()

    raw_amount = payload.get("amount") if (not use_existing or "amount" in payload) else existing["amount"]
    try:
        amount = float(raw_amount)
    except (TypeError, ValueError) as exc:
        raise ValueError("Please enter a valid expense amount.") from exc

    if not math.isfinite(amount) or amount <= 0:
        raise ValueError("Amount must be greater than ₹0.")
    if amount > MAX_EXPENSE_AMOUNT:
        raise ValueError("Amount is too large.")

    raw_category = (
        payload.get("category", "")
        if (not use_existing or "category" in payload)
        else existing["category"]
    )
    category = str(raw_category or "").strip()
    if not category:
        raise ValueError("Please select a category.")
    if len(category) > MAX_EXPENSE_CATEGORY_LENGTH:
        raise ValueError(f"Category must be {MAX_EXPENSE_CATEGORY_LENGTH} characters or fewer.")

    raw_date = payload.get("date", "") if (not use_existing or "date" in payload) else existing["date"]
    iso_date_obj = _parse_iso_date(str(raw_date or ""))
    if iso_date_obj is None:
        raise ValueError("Please choose a valid date.")

    raw_description = (
        payload.get("description", "")
        if (not use_existing or "description" in payload)
        else (existing["description"] or "")
    )
    description = str(raw_description or "").strip()
    if len(description) > MAX_EXPENSE_DESCRIPTION_LENGTH:
        raise ValueError(f"Description must be {MAX_EXPENSE_DESCRIPTION_LENGTH} characters or fewer.")

    if not use_existing or "title" in payload:
        raw_title = str(payload.get("title") or "").strip()
    else:
        raw_title = str((existing["title"] if "title" in existing_keys else "") or "").strip()

    if len(raw_title) > MAX_EXPENSE_TITLE_LENGTH:
        raise ValueError(f"Title must be {MAX_EXPENSE_TITLE_LENGTH} characters or fewer.")

    title = raw_title or generate_default_expense_title(description, category, max_length=MAX_EXPENSE_TITLE_LENGTH)

    if not use_existing or "payment_method" in payload:
        raw_payment = str(payload.get("payment_method") or "").strip()
    else:
        raw_payment = str((existing["payment_method"] if "payment_method" in existing_keys else "") or "").strip()

    if len(raw_payment) > MAX_PAYMENT_METHOD_LENGTH:
        raise ValueError(f"Payment method must be {MAX_PAYMENT_METHOD_LENGTH} characters or fewer.")

    if raw_payment:
        normalized_pm = PAYMENT_METHOD_MAP.get(raw_payment.lower())
        if normalized_pm is None:
            raise ValueError("Please select a valid payment method.")
        payment_method = normalized_pm
    else:
        payment_method = None

    return round(amount, 2), category, iso_date_obj.isoformat(), description, title, payment_method


@app.route("/api/expenses/suggest-category", methods=["GET", "POST"])
@login_required
def api_suggest_expense_category():
    """Suggest a matching expense category from title and description text."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    if request.method == "POST":
        payload = request.get_json(silent=True) if request.is_json else request.form
        payload = payload or {}
        title = str(payload.get("title", "")).strip()
        description = str(payload.get("description", "")).strip()
    else:
        title = request.args.get("title", default="", type=str).strip()
        description = request.args.get("description", default="", type=str).strip()

    suggested = suggest_expense_category(title, description)
    return jsonify(
        {
            "suggested_category": suggested,
            "category_key": _normalize_category_key(suggested) if suggested else None,
        }
    )


@app.route("/api/expenses", methods=["POST"])
@login_required
def api_create_expense():
    """Create a new expense for the authenticated user."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    try:
        amount, category, iso_date, description, title, payment_method = _validate_expense_payload(payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    row = db_create_expense(
        user["id"],
        amount,
        category,
        iso_date,
        description,
        title=title,
        payment_method=payment_method,
    )
    is_income = category.strip().lower() == "income"
    return jsonify(
        {
            "message": "Income added." if is_income else "Expense added.",
            "expense": _format_transaction_row(row),
        }
    ), 201


@app.route("/api/expenses/<int:expense_id>", methods=["GET", "PUT", "PATCH", "DELETE"])
@login_required
def api_manage_expense(expense_id):
    """Fetch, update, or delete an existing expense owned by the authenticated user."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_expense_by_id(expense_id, user["id"])
    if existing is None:
        return jsonify({"error": "Expense not found."}), 404

    if request.method == "GET":
        return jsonify({"expense": _format_transaction_row(existing)})

    if request.method == "DELETE":
        deleted_snapshot = _format_transaction_row(existing)
        old_receipt = existing["receipt_filename"] if "receipt_filename" in existing.keys() else None
        db_delete_expense(expense_id, user["id"])
        _safe_remove_receipt_file(old_receipt)
        return jsonify(
            {
                "message": "Expense deleted.",
                "deleted_id": expense_id,
                "deleted_expense": deleted_snapshot,
            }
        )

    payload = request.get_json(silent=True) if request.is_json else request.form
    payload = payload or {}
    try:
        amount, category, iso_date, description, title, payment_method = _validate_expense_payload(
            payload,
            existing=existing,
            partial=(request.method == "PATCH"),
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    updated = db_update_expense(
        expense_id,
        user["id"],
        amount,
        category,
        iso_date,
        description,
        title=title,
        payment_method=payment_method,
    )
    if updated is None:
        return jsonify({"error": "Expense not found."}), 404

    return jsonify(
        {
            "message": "Expense updated.",
            "expense": _format_transaction_row(updated),
        }
    )


@app.route("/api/expenses/<int:expense_id>/receipt", methods=["GET", "POST", "DELETE"])
@login_required
def manage_expense_receipt(expense_id):
    """Serve, upload/replace, or remove a receipt image for an expense owned by user_id."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_expense_by_id(expense_id, user["id"])
    if existing is None:
        return jsonify({"error": "Expense not found."}), 404

    old_filename = existing["receipt_filename"] if "receipt_filename" in existing.keys() else None

    if request.method == "GET":
        clean_name = os.path.basename(old_filename or "")
        if not old_filename or clean_name != old_filename or not RECEIPT_FILENAME_RE.match(clean_name):
            return jsonify({"error": "Receipt not found."}), 404
        upload_dir = os.path.realpath(RECEIPT_UPLOAD_DIR)
        target_path = os.path.realpath(os.path.join(upload_dir, clean_name))
        if not target_path.startswith(upload_dir + os.sep) or not os.path.isfile(target_path):
            return jsonify({"error": "Receipt not found."}), 404
        response = send_from_directory(upload_dir, clean_name, max_age=3600)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "private, max-age=3600"
        return response

    if request.method == "DELETE":
        updated = db_update_expense_receipt(expense_id, user["id"], None)
        _safe_remove_receipt_file(old_filename)
        return jsonify(
            {
                "message": "Receipt removed.",
                "expense": _format_transaction_row(updated) if updated is not None else _format_transaction_row(existing),
                "has_receipt": False,
                "receipt_url": None,
            }
        )

    if request.content_length and request.content_length > MAX_RECEIPT_BYTES + 131072:
        return jsonify({"error": "Image size must be 5 MB or smaller."}), 400

    upload = request.files.get("receipt") or request.files.get("file")
    if upload is None:
        return jsonify({"error": "Please choose a receipt image to upload."}), 400

    raw_bytes = upload.stream.read(MAX_RECEIPT_BYTES + 1)
    try:
        ext, _content_type = _validate_avatar_image(
            raw_bytes,
            mimetype=upload.mimetype or "",
            filename=upload.filename or "",
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    upload_dir = os.path.realpath(RECEIPT_UPLOAD_DIR)
    os.makedirs(upload_dir, exist_ok=True)

    new_filename = f"receipt_{user['id']}_{expense_id}_{uuid.uuid4().hex}.{ext}"
    dest_path = os.path.realpath(os.path.join(upload_dir, new_filename))
    if not dest_path.startswith(upload_dir + os.sep):
        return jsonify({"error": "Invalid upload destination."}), 400

    with open(dest_path, "wb") as handle:
        handle.write(raw_bytes)

    updated = db_update_expense_receipt(expense_id, user["id"], new_filename)
    if updated is None:
        _safe_remove_receipt_file(new_filename)
        return jsonify({"error": "Expense not found."}), 404

    if old_filename and old_filename != new_filename:
        _safe_remove_receipt_file(old_filename)

    formatted = _format_transaction_row(updated)
    return jsonify(
        {
            "message": "Receipt uploaded.",
            "expense": formatted,
            "has_receipt": formatted["has_receipt"],
            "receipt_url": formatted["receipt_url"],
        }
    )


@app.route("/terms")
def terms():
    return render_template("terms.html")


@app.route("/privacy")
def privacy():
    return render_template("privacy.html")


# ------------------------------------------------------------------ #
# Placeholder routes — students will implement these                  #
# ------------------------------------------------------------------ #


@app.route("/expenses/add")
def add_expense():
    return "Add expense — coming in Step 7"


@app.route("/expenses/<int:id>/edit", methods=["GET", "POST"])
@login_required
def edit_expense(id):
    """Verify expense ownership and support deep-linking or form-based expense updates."""
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    existing = db_get_expense_by_id(id, user["id"])
    if existing is None:
        abort(404)

    if request.method == "GET":
        return redirect(url_for("transactions", edit_expense=id))

    try:
        amount, category, iso_date, description, title, payment_method = _validate_expense_payload(request.form)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    db_update_expense(
        id,
        user["id"],
        amount,
        category,
        iso_date,
        description,
        title=title,
        payment_method=payment_method,
    )
    return redirect(url_for("dashboard"))


@app.route("/expenses/<int:id>/delete")
def delete_expense(id):
    return "Delete expense — coming in Step 9"


if __name__ == "__main__":
    app.run(debug=True, port=5001)
