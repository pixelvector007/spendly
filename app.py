from datetime import datetime
from functools import wraps
import os
import re
import sqlite3

from flask import Flask, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import (
    create_user,
    get_db,
    get_user_by_email,
    get_user_by_id,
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

SYNTHETIC_PROFILE_EXPENSES = [
    {"date": "2026-04-08", "description": "Lunch with colleagues", "category": "Food", "amount": 180.0},
    {"date": "2026-04-08", "description": "Miscellaneous", "category": "Other", "amount": 200.0},
    {"date": "2026-04-07", "description": "New earphones", "category": "Shopping", "amount": 800.0},
    {"date": "2026-04-06", "description": "Movie tickets", "category": "Entertainment", "amount": 500.0},
    {"date": "2026-04-05", "description": "Pharmacy — vitamins", "category": "Health", "amount": 350.0},
    {"date": "2026-04-04", "description": "Electricity & broadband", "category": "Bills", "amount": 1150.0},
    {"date": "2026-04-02", "description": "Mobile recharge", "category": "Bills", "amount": 399.0},
    {"date": "2026-04-01", "description": "Metro & cab commute", "category": "Transport", "amount": 221.0},
]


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


def _build_synthetic_profile_data():
    """Build summary metrics, category breakdown, and recent rows from synthetic expenses."""
    total_spent = sum(item["amount"] for item in SYNTHETIC_PROFILE_EXPENSES)
    expense_count = len(SYNTHETIC_PROFILE_EXPENSES)

    totals_by_category = {}
    for item in SYNTHETIC_PROFILE_EXPENSES:
        cat = item["category"]
        entry = totals_by_category.setdefault(cat, {"category": cat, "count": 0, "total": 0.0})
        entry["count"] += 1
        entry["total"] += item["amount"]

    categories = []
    for entry in sorted(totals_by_category.values(), key=lambda c: (-c["total"], c["category"])):
        pct = round((entry["total"] / total_spent) * 100, 1) if total_spent > 0 else 0.0
        categories.append(
            {
                "category": entry["category"],
                "count": entry["count"],
                "total": entry["total"],
                "pct": pct,
                "formatted_total": _format_inr(entry["total"]),
            }
        )

    recent_expenses = [
        {
            "date": _format_display_date(item["date"]),
            "description": item["description"],
            "category": item["category"],
            "formatted_amount": _format_inr(item["amount"]),
        }
        for item in SYNTHETIC_PROFILE_EXPENSES[:5]
    ]

    top_category = categories[0] if categories else None
    return {
        "expense_count": expense_count,
        "formatted_total_spent": _format_inr(total_spent),
        "top_category_name": top_category["category"] if top_category else "No expenses yet",
        "top_category_amount": top_category["formatted_total"] if top_category else _format_inr(0.0),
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


@app.route("/profile")
@login_required
def profile():
    user = get_user_by_id(session["user_id"])
    if user is None:
        session.clear()
        return redirect(url_for("login"))

    profile_data = _build_synthetic_profile_data()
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
