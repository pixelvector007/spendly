"""Monthly budget CRUD API routes."""

from flask import Flask, jsonify, redirect, request, url_for

from database.db import (
    delete_budget as db_delete_budget,
    get_budget_by_id as db_get_budget_by_id,
    update_budget_by_id as db_update_budget_by_id,
    upsert_budget as db_upsert_budget,
)
from routes.shared import get_authenticated_user, get_request_payload, login_required
from services.budget_service import build_budget_overview
from utils.validators import validate_budget_payload


def register_budgets_api_routes(app: Flask) -> None:
    """Register monthly budget creation, update, deletion, and retrieval APIs."""

    @app.route("/api/budgets", methods=["GET", "POST"], endpoint="api_budgets")
    @login_required
    def api_budgets():
        """Fetch monthly budget tracking overview or create/update a category/overall budget."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if request.method == "GET":
            month_key = request.args.get("month", default="", type=str).strip() or None
            return jsonify(build_budget_overview(user["id"], month_key=month_key))

        payload = get_request_payload()
        try:
            category, month_key, limit_val = validate_budget_payload(payload)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        saved_row = db_upsert_budget(user["id"], category, month_key, limit_val)
        overview = build_budget_overview(user["id"], month_key=month_key)
        saved_item = next((item for item in overview["items"] if item["id"] == int(saved_row["id"])), None)
        return jsonify(
            {
                "message": "Budget saved.",
                "budget": saved_item,
                "overview": overview,
            }
        ), 201

    @app.route("/api/budgets/<int:budget_id>", methods=["PUT", "PATCH", "DELETE"], endpoint="api_manage_budget")
    @login_required
    def api_manage_budget(budget_id):
        """Update or delete an existing budget owned by the authenticated user."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        existing = db_get_budget_by_id(budget_id, user["id"])
        if existing is None:
            return jsonify({"error": "Budget not found."}), 404

        if request.method == "DELETE":
            month_key = existing["month"]
            deleted = db_delete_budget(budget_id, user["id"])
            if not deleted:
                return jsonify({"error": "Budget not found."}), 404
            overview = build_budget_overview(user["id"], month_key=month_key)
            return jsonify(
                {
                    "message": "Budget removed.",
                    "deleted_id": budget_id,
                    "overview": overview,
                }
            )

        payload = get_request_payload()
        merged = {
            "category": payload.get("category", existing["category"]),
            "month": payload.get("month", existing["month"]),
            "amount_limit": payload.get("amount_limit", existing["amount_limit"]),
        }
        try:
            category, month_key, limit_val = validate_budget_payload(merged)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        updated = db_update_budget_by_id(budget_id, user["id"], category, month_key, limit_val)
        if updated is None:
            return jsonify({"error": "Budget not found."}), 404

        overview = build_budget_overview(user["id"], month_key=month_key)
        saved_item = next((item for item in overview["items"] if item["id"] == int(updated["id"])), None)
        return jsonify(
            {
                "message": "Budget updated.",
                "budget": saved_item,
                "overview": overview,
            }
        )
