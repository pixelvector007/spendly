from datetime import datetime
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


def _format_transaction_row(row):
    """Serialize a database expense row for profile rendering and JSON APIs."""
    amount = float(row["amount"])
    return {
        "id": row["id"],
        "date": _format_display_date(row["date"]),
        "iso_date": row["date"],
        "description": row["description"] or "",
        "category": row["category"],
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
                "count": int(row["count"]),
                "total": amount,
                "pct": pct,
                "formatted_total": _format_inr(amount),
            }
        )
    return categories, total_spent


def _build_profile_data(user_id):
    """Build summary metrics, category breakdown, and recent rows from SQLite."""
    summary = get_user_expense_summary(user_id)
    category_rows = get_user_category_breakdown(user_id)
    recent_rows = get_recent_expenses_by_user(user_id, limit=5)

    categories, _ = _format_category_breakdown(category_rows)
    recent_expenses = [_format_transaction_row(row) for row in recent_rows]

    return {
        "expense_count": summary["expense_count"],
        "formatted_total_spent": _format_inr(float(summary["total_spent"])),
        "top_category_name": summary["top_category_name"] or "No expenses yet",
        "top_category_amount": _format_inr(float(summary["top_category_amount"])),
        "categories": categories,
        "recent_expenses": recent_expenses,
    }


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

    profile_data = _build_profile_data(user["id"])
    return render_template(
        "profile.html",
        user=user,
        initials=_get_user_initials(user["name"]),
        member_since=_format_member_since(user["created_at"]),
        expense_count=profile_data["expense_count"],
        formatted_total_spent=profile_data["formatted_total_spent"],
        top_category_name=profile_data["top_category_name"],
        top_category_amount=profile_data["top_category_amount"],
        categories=profile_data["categories"],
        recent_expenses=profile_data["recent_expenses"],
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

    rows = get_recent_expenses_by_user(user["id"], limit=limit, category=category, sort=sort)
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

    summary = get_user_expense_summary(user["id"])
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

    rows = get_user_category_breakdown(user["id"])
    categories, total_spent = _format_category_breakdown(rows)

    return jsonify(
        {
            "categories": categories,
            "total_spent": total_spent,
            "formatted_total_spent": _format_inr(total_spent),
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
