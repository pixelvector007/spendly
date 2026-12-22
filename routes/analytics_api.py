"""Transaction feed, summary, category breakdown, overview, and monthly recap API routes."""

from decimal import Decimal

from flask import Flask, jsonify, redirect, request, url_for

from database.db import get_user_category_breakdown, get_user_expense_summary
from routes.shared import get_authenticated_user, login_required
from services.analytics_service import (
    build_financial_overview,
    build_monthly_recap_and_calendar,
    format_category_breakdown,
)
from services.expense_service import list_paginated_expenses
from utils.money import ZERO, format_inr, quantize_money
from utils.validators import parse_iso_date, resolve_period_range


def register_analytics_api_routes(app: Flask) -> None:
    """Register read-only financial analytics, summary, recap, and paginated transaction endpoints."""

    @app.route("/api/profile/transactions", endpoint="profile_transactions")
    @login_required
    def profile_transactions():
        """Return filtered, paginated expenses for the authenticated user as JSON."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        raw_limit = request.args.get("limit", type=int)
        if raw_limit is None:
            raw_limit = request.args.get("per_page", default=5, type=int)
        limit = max(1, min(raw_limit if raw_limit is not None else 5, 100))

        raw_page = request.args.get("page", default=1, type=int)
        page = max(1, raw_page if raw_page is not None else 1)

        category = request.args.get("category", default="", type=str).strip() or None
        sort = request.args.get("sort", default="newest", type=str).strip().lower()
        search = request.args.get("q", default="", type=str).strip() or None
        exact_date_obj = parse_iso_date(request.args.get("date"))
        exact_date = exact_date_obj.isoformat() if exact_date_obj else None
        _, start_date, end_date, _ = resolve_period_range(
            request.args.get("period", "all"),
            request.args.get("start_date"),
            request.args.get("end_date"),
        )

        paginated = list_paginated_expenses(
            user["id"],
            limit=limit,
            page=page,
            category=category,
            sort=sort,
            start_date=start_date,
            end_date=end_date,
            search=search,
            exact_date=exact_date,
        )
        transactions = [
            {
                "id": item["id"],
                "title": item["title"],
                "date": item["iso_date"],
                "formatted_date": item["date"],
                "description": item["description"],
                "category": item["category"],
                "category_key": item["category_key"],
                "amount": item["amount"],
                "formatted_amount": item["formatted_amount"],
                "payment_method": item["payment_method"],
                "has_receipt": item["has_receipt"],
                "receipt_url": item["receipt_url"],
            }
            for item in paginated["items"]
        ]

        return jsonify(
            {
                "transactions": transactions,
                "count": len(transactions),
                "total_count": paginated["total_count"],
                "page": paginated["page"],
                "per_page": paginated["per_page"],
                "total_pages": paginated["total_pages"],
                "has_next": paginated["has_next"],
                "has_prev": paginated["has_prev"],
            }
        )

    @app.route("/api/profile/summary", endpoint="profile_summary")
    @login_required
    def profile_summary():
        """Return exact Decimal-rounded spending summary metrics for the authenticated user."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        _, start_date, end_date, _ = resolve_period_range(
            request.args.get("period", "all"),
            request.args.get("start_date"),
            request.args.get("end_date"),
        )
        summary = get_user_expense_summary(user["id"], start_date=start_date, end_date=end_date)
        expense_count = int(summary["expense_count"])
        total_spent_dec = quantize_money(summary["total_spent"])
        avg_expense_dec = (
            quantize_money(total_spent_dec / Decimal(expense_count))
            if expense_count > 0
            else ZERO
        )
        top_amount_dec = quantize_money(summary["top_category_amount"])

        return jsonify(
            {
                "expense_count": expense_count,
                "total_spent": float(total_spent_dec),
                "formatted_total_spent": format_inr(total_spent_dec),
                "avg_expense": float(avg_expense_dec),
                "formatted_avg_expense": format_inr(avg_expense_dec),
                "top_category_name": summary["top_category_name"] or "No expenses yet",
                "top_category_amount": float(top_amount_dec),
                "formatted_top_category_amount": format_inr(top_amount_dec),
            }
        )

    @app.route("/api/profile/categories", endpoint="profile_categories")
    @login_required
    def profile_categories():
        """Return per-category spending breakdown for the authenticated user as JSON."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        _, start_date, end_date, _ = resolve_period_range(
            request.args.get("period", "all"),
            request.args.get("start_date"),
            request.args.get("end_date"),
        )
        rows = get_user_category_breakdown(user["id"], start_date=start_date, end_date=end_date)
        categories, total_spent = format_category_breakdown(rows)

        return jsonify(
            {
                "categories": categories,
                "total_spent": total_spent,
                "formatted_total_spent": format_inr(total_spent),
            }
        )

    @app.route("/api/profile/overview", endpoint="profile_overview")
    @login_required
    def profile_overview():
        """Return period-filtered summary, category breakdown, timelines, insights, budgets, and spending card."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        period, start_date, end_date, period_label = resolve_period_range(
            request.args.get("period", "all"),
            request.args.get("start_date"),
            request.args.get("end_date"),
        )
        raw_limit = request.args.get("limit", default=5, type=int)
        limit = max(1, min(raw_limit if raw_limit is not None else 5, 100))
        sort = request.args.get("sort", default="newest", type=str).strip().lower()
        search = request.args.get("q", default="", type=str).strip() or None
        exact_date_obj = parse_iso_date(request.args.get("date"))
        exact_date = exact_date_obj.isoformat() if exact_date_obj else None
        month_key = request.args.get("month", default="", type=str).strip() or None
        category = request.args.get("category", default="", type=str).strip() or None

        data = build_financial_overview(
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
            category=category,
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
                    "avg_expense": data["avg_expense"],
                    "formatted_avg_expense": data["formatted_avg_expense"],
                    "remaining_budget": float(overall_budget.get("remaining") or 0.0),
                    "formatted_remaining_budget": overall_budget.get("formatted_remaining") or "₹0.00",
                    "budget_status": overall_budget.get("status") or "unset",
                    "top_category_name": data["top_category_name"],
                    "top_category_amount": data["top_category_amount"],
                    "formatted_top_category_amount": data["formatted_top_category_amount"],
                },
                "categories": data["categories"],
                "timeline": data["timeline"],
                "weekly_timeline": data["weekly_timeline"],
                "monthly_timeline": data["monthly_timeline"],
                "weekly_activity": data["weekly_activity"],
                "insights": data["insights"],
                "budgets": data["budgets"],
                "recurring": data["recurring"],
                "transactions": data["recent_expenses"],
                "spending_card": data["spending_card"],
            }
        )

    @app.route("/api/recap", endpoint="api_monthly_recap")
    @login_required
    def api_monthly_recap():
        """Return monthly recap analytics and interactive calendar matrix for a target month."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        month_key = request.args.get("month", default="", type=str).strip() or None
        return jsonify(build_monthly_recap_and_calendar(user["id"], month_key=month_key))
