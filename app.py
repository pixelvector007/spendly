import calendar
from datetime import date, datetime, timedelta
from functools import wraps
import os
import re
import sqlite3

from flask import Flask, jsonify, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import (
    create_user,
    get_db,
    get_recent_expenses_by_user,
    get_user_by_email,
    get_user_by_id,
    get_user_category_breakdown,
    get_user_expense_summary,
    init_db,
    seed_db,
)

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or os.urandom(24)

with app.app_context():
    init_db()
    seed_db()

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD_LENGTH = 8
DUPLICATE_EMAIL_ERROR = "An account with this email already exists."
INVALID_LOGIN_ERROR = "Invalid email or password."
MISSING_LOGIN_FIELDS_ERROR = "Please enter your email and password."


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


def _format_display_date(iso_date):
    """Format an ISO YYYY-MM-DD date string into a readable label."""
    try:
        return datetime.strptime(iso_date, "%Y-%m-%d").strftime("%b %d, %Y")
    except (TypeError, ValueError):
        return str(iso_date)


def _format_inr(amount):
    """Format a numeric amount in INR currency."""
    return f"₹{amount:,.2f}"


CATEGORY_KEY_MAP = {
    "food": "food",
    "food & dining": "food",
    "transport": "transport",
    "transportation": "transport",
    "bills": "bills",
    "bills & utilities": "bills",
    "health": "health",
    "entertainment": "entertainment",
    "shopping": "shopping",
    "education": "education",
    "travel": "travel",
    "other": "other",
}

PERIOD_LABELS = {
    "all": "All time",
    "this-week": "This week",
    "this-month": "This month",
    "last-month": "Last month",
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


def _resolve_period_range(period, start_date_raw=None, end_date_raw=None, today=None):
    """Resolve a period selector into (normalized_period, start_iso, end_iso, label)."""
    ref_day = today or date.today()
    key = (period or "all").strip().lower()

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
    return {
        "id": row["id"],
        "date": _format_display_date(row["date"]),
        "iso_date": row["date"],
        "description": row["description"] or "",
        "category": row["category"],
        "category_key": _normalize_category_key(row["category"]),
        "amount": amount,
        "formatted_amount": _format_inr(amount),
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


def _build_profile_data(
    user_id,
    start_date=None,
    end_date=None,
    limit=5,
    category=None,
    sort="newest",
    period="all",
    period_label="All time",
):
    """Build summary metrics, dominant theme, spending card data, category breakdown, and recent rows from SQLite."""
    summary = get_user_expense_summary(user_id, start_date=start_date, end_date=end_date)
    category_rows = get_user_category_breakdown(user_id, start_date=start_date, end_date=end_date)
    recent_rows = get_recent_expenses_by_user(
        user_id,
        limit=limit,
        category=category,
        sort=sort,
        start_date=start_date,
        end_date=end_date,
    )

    categories, total_category_spent = _format_category_breakdown(category_rows)
    recent_expenses = [_format_transaction_row(row) for row in recent_rows]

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

    return {
        "expense_count": summary["expense_count"],
        "total_spent": float(summary["total_spent"]),
        "formatted_total_spent": _format_inr(float(summary["total_spent"])),
        "top_category_name": dominant_name or "No expenses yet",
        "top_category_amount": float(summary["top_category_amount"]),
        "formatted_top_category_amount": _format_inr(float(summary["top_category_amount"])),
        "dominant_category_name": dominant_name,
        "dominant_category_key": dominant_key,
        "dominant_category_share": dominant_share,
        "categories": categories,
        "recent_expenses": recent_expenses,
        "spending_card": spending_card,
    }


@app.context_processor
def inject_dominant_theme():
    """Expose the signed-in user's dominant spending category key to all templates."""
    user_id = session.get("user_id")
    if not user_id:
        return {"dominant_category_key": "default"}
    summary = get_user_expense_summary(user_id)
    return {"dominant_category_key": _normalize_category_key(summary["top_category_name"])}


# ------------------------------------------------------------------ #
# Routes                                                              #
# ------------------------------------------------------------------ #

@app.route("/")
def landing():
    return render_template("landing.html")


@app.route("/register", methods=["GET", "POST"])
def register():
    if "user_id" in session:
        return redirect(url_for("profile"))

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
            create_user(name, email, password_hash)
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
        return redirect(url_for("profile"))

    if "user_id" in session:
        return redirect(url_for("profile"))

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


@app.route("/profile")
@login_required
def profile():
    user = _get_authenticated_user()
    if user is None:
        return redirect(url_for("login"))

    period, start_date, end_date, period_label = _resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    profile_data = _build_profile_data(
        user["id"],
        start_date=start_date,
        end_date=end_date,
        period=period,
        period_label=period_label,
    )
    return render_template(
        "profile.html",
        user=user,
        initials=_get_user_initials(user["name"]),
        member_since=_format_member_since(user["created_at"]),
        expense_count=profile_data["expense_count"],
        formatted_total_spent=profile_data["formatted_total_spent"],
        top_category_name=profile_data["top_category_name"],
        top_category_amount=profile_data["formatted_top_category_amount"],
        dominant_category_name=profile_data["dominant_category_name"],
        dominant_category_key=profile_data["dominant_category_key"],
        dominant_category_share=profile_data["dominant_category_share"],
        selected_period=period,
        selected_period_label=period_label,
        selected_start_date=start_date or "",
        selected_end_date=end_date or "",
        categories=profile_data["categories"],
        recent_expenses=profile_data["recent_expenses"],
        spending_card=profile_data["spending_card"],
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
    )
    transactions = []
    for row in rows:
        serialized = _format_transaction_row(row)
        transactions.append(
            {
                "id": serialized["id"],
                "date": serialized["iso_date"],
                "formatted_date": serialized["date"],
                "description": serialized["description"],
                "category": serialized["category"],
                "category_key": serialized["category_key"],
                "amount": serialized["amount"],
                "formatted_amount": serialized["formatted_amount"],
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
    total_spent = float(summary["total_spent"])
    top_amount = float(summary["top_category_amount"])

    return jsonify(
        {
            "expense_count": summary["expense_count"],
            "total_spent": total_spent,
            "formatted_total_spent": _format_inr(total_spent),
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

    data = _build_profile_data(
        user["id"],
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        sort=sort,
        period=period,
        period_label=period_label,
    )

    return jsonify(
        {
            "period": period,
            "period_label": period_label,
            "start_date": start_date,
            "end_date": end_date,
            "dominant_category_name": data["dominant_category_name"],
            "dominant_category_key": data["dominant_category_key"],
            "dominant_category_share": data["dominant_category_share"],
            "summary": {
                "expense_count": data["expense_count"],
                "total_spent": data["total_spent"],
                "formatted_total_spent": data["formatted_total_spent"],
                "top_category_name": data["top_category_name"],
                "top_category_amount": data["top_category_amount"],
                "formatted_top_category_amount": data["formatted_top_category_amount"],
            },
            "categories": data["categories"],
            "transactions": data["recent_expenses"],
            "spending_card": data["spending_card"],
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


@app.route("/expenses/<int:id>/edit")
def edit_expense(id):
    return "Edit expense — coming in Step 8"


@app.route("/expenses/<int:id>/delete")
def delete_expense(id):
    return "Delete expense — coming in Step 9"


if __name__ == "__main__":
    app.run(debug=True, port=5001)
