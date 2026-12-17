"""Server-rendered financial workspace and legacy form action routes."""

from datetime import date

from flask import Flask, abort, g, jsonify, redirect, render_template, request, url_for

from database.db import (
    create_expense as db_create_expense,
    delete_expense as db_delete_expense,
    get_expense_by_id as db_get_expense_by_id,
    update_expense as db_update_expense,
)
from routes.shared import get_authenticated_user, login_required
from services.analytics_service import build_financial_overview, build_monthly_recap_and_calendar
from utils.formatting import (
    avatar_url_for,
    format_account_created_date,
    format_member_since,
    get_user_initials,
)
from utils.media import safe_remove_receipt_file
from utils.validators import (
    PAYMENT_METHODS,
    PREDEFINED_EXPENSE_CATEGORIES,
    resolve_period_range,
    validate_expense_payload,
)


def _render_financial_page(template_name: str, user, *, default_limit: int = 5, active_page: str = "dashboard"):
    """Build page-tailored SQLite financial state for the signed-in user and render a workspace page."""
    period, start_date, end_date, period_label = resolve_period_range(
        request.args.get("period", "all"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    current_month_key = date.today().strftime("%Y-%m")
    include_analytics = active_page == "analytics"

    profile_data = build_financial_overview(
        user["id"],
        start_date=start_date,
        end_date=end_date,
        limit=default_limit,
        period=period,
        period_label=period_label,
        include_timelines=include_analytics,
        include_insights=include_analytics,
        include_budgets=(active_page in ("budgets", "analytics")),
        include_recurring=True,
    )

    if period == "all":
        g._dominant_category_key = profile_data["dominant_category_key"]

    recap_calendar = (
        build_monthly_recap_and_calendar(user["id"], current_month_key)
        if include_analytics
        else {}
    )

    return render_template(
        template_name,
        active_page=active_page,
        user=user,
        initials=get_user_initials(user["name"]),
        avatar_url=avatar_url_for(user["profile_picture"]),
        member_since=format_member_since(user["created_at"]),
        account_created_date=format_account_created_date(user["created_at"]),
        expense_count=profile_data["expense_count"],
        total_spent=profile_data["total_spent"],
        formatted_total_spent=profile_data["formatted_total_spent"],
        avg_expense=profile_data["avg_expense"],
        formatted_avg_expense=profile_data["formatted_avg_expense"],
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
        spending_timeline=profile_data["timeline"],
        weekly_timeline=profile_data["weekly_timeline"],
        monthly_timeline=profile_data["monthly_timeline"],
        weekly_activity=profile_data["weekly_activity"],
        spending_insights=profile_data["insights"],
        budgets_overview=profile_data["budgets"],
        recurring_overview=profile_data["recurring"],
        recap_calendar=recap_calendar,
        recent_expenses=profile_data["recent_expenses"],
        spending_card=profile_data["spending_card"],
        expense_categories=PREDEFINED_EXPENSE_CATEGORIES,
        payment_methods=PAYMENT_METHODS,
        default_expense_date=date.today().isoformat(),
        current_month_key=current_month_key,
    )


def register_page_routes(app: Flask) -> None:
    """Register authenticated financial workspace pages and deep-linked expense helpers."""

    @app.route("/dashboard", endpoint="dashboard")
    @login_required
    def dashboard():
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))
        return _render_financial_page("dashboard.html", user, default_limit=5, active_page="dashboard")

    @app.route("/expenses", endpoint="expenses")
    @login_required
    def expenses():
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))
        return _render_financial_page("expenses.html", user, default_limit=50, active_page="expenses")

    @app.route("/transactions", endpoint="transactions")
    @login_required
    def transactions():
        return redirect(url_for("expenses"))

    @app.route("/budgets", endpoint="budgets")
    @login_required
    def budgets():
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))
        return _render_financial_page("budgets.html", user, default_limit=5, active_page="budgets")

    @app.route("/analytics", endpoint="analytics")
    @login_required
    def analytics():
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))
        return _render_financial_page("analytics.html", user, default_limit=5, active_page="analytics")

    @app.route("/profile", endpoint="profile")
    @login_required
    def profile():
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        return render_template(
            "profile.html",
            active_page="profile",
            user=user,
            initials=get_user_initials(user["name"]),
            avatar_url=avatar_url_for(user["profile_picture"]),
            member_since=format_member_since(user["created_at"]),
            account_created_date=format_account_created_date(user["created_at"]),
            expense_categories=PREDEFINED_EXPENSE_CATEGORIES,
            payment_methods=PAYMENT_METHODS,
            default_expense_date=date.today().isoformat(),
        )

    @app.route("/expenses/add", methods=["GET", "POST"], endpoint="add_expense")
    @login_required
    def add_expense():
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if request.method == "GET":
            return redirect(url_for("expenses"))

        try:
            amount, category, iso_date, description, title, payment_method = validate_expense_payload(request.form)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        db_create_expense(
            user["id"],
            amount,
            category,
            iso_date,
            description,
            title=title,
            payment_method=payment_method,
        )
        return redirect(url_for("dashboard"))

    @app.route("/expenses/<int:id>/edit", methods=["GET", "POST"], endpoint="edit_expense")
    @login_required
    def edit_expense(id):
        """Verify expense ownership and support deep-linking or form-based expense updates."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        existing = db_get_expense_by_id(id, user["id"])
        if existing is None:
            abort(404)

        if request.method == "GET":
            return redirect(url_for("expenses", edit_expense=id))

        try:
            amount, category, iso_date, description, title, payment_method = validate_expense_payload(request.form)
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

    @app.route("/expenses/<int:id>/delete", methods=["GET", "POST"], endpoint="delete_expense")
    @login_required
    def delete_expense(id):
        """Verify expense ownership and delete via form POST, or redirect to ledger on GET."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if request.method == "GET":
            return redirect(url_for("expenses"))

        existing = db_get_expense_by_id(id, user["id"])
        if existing is None:
            abort(404)

        old_receipt = existing["receipt_filename"] if "receipt_filename" in existing.keys() else None
        if db_delete_expense(id, user["id"]):
            safe_remove_receipt_file(old_receipt)
        return redirect(url_for("expenses"))

    if not app.config.get("IS_PRODUCTION"):

        @app.route("/dev/liquid-slider", endpoint="dev_liquid_slider")
        def dev_liquid_slider():
            """Development-only optical Liquid Glass slider evaluation stage."""
            user = get_authenticated_user()
            return render_template(
                "dev_liquid_slider.html",
                active_page="",
                user=user,
                initials=get_user_initials(user["name"]) if user else "",
                avatar_url=avatar_url_for(user["profile_picture"]) if user else "",
            )
