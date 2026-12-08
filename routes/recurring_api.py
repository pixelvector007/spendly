"""Recurring expense schedule CRUD, pause/resume toggle, and history API routes."""

from datetime import date

from flask import Flask, jsonify, redirect, request, url_for

from database.db import (
    create_recurring_expense as db_create_recurring_expense,
    delete_recurring_expense as db_delete_recurring_expense,
    get_recurring_expense_by_id as db_get_recurring_expense_by_id,
    get_recurring_expense_history,
    update_recurring_expense as db_update_recurring_expense,
)
from routes.shared import get_authenticated_user, get_request_payload, login_required
from services.expense_service import format_transaction_row
from services.recurring_service import build_recurring_overview, format_recurring_row
from utils.validators import validate_recurring_payload


def _coerce_bool(value, default: bool = False) -> bool:
    """Safely parse boolean flags from JSON booleans, ints, or form strings."""
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    cleaned = str(value).strip().lower()
    if cleaned in {"1", "true", "yes", "on"}:
        return True
    if cleaned in {"0", "false", "no", "off"}:
        return False
    return default


def register_recurring_api_routes(app: Flask) -> None:
    """Register recurring expense rule CRUD, pause/resume toggle, and generated history routes."""

    @app.route("/api/recurring", methods=["GET", "POST"], endpoint="api_recurring")
    @login_required
    def api_recurring():
        """List recurring expense schedules (materializing due runs) or create a new schedule."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if request.method == "GET":
            return jsonify(build_recurring_overview(user["id"], auto_process=True))

        payload = get_request_payload()
        try:
            amount, category, description, frequency, start_iso = validate_recurring_payload(payload)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        rule = db_create_recurring_expense(user["id"], amount, category, description, frequency, start_iso)
        overview = build_recurring_overview(user["id"], auto_process=True)
        created_item = next((it for it in overview["items"] if it["id"] == int(rule["id"])), None)
        return jsonify(
            {
                "message": "Recurring expense scheduled.",
                "rule": created_item,
                "overview": overview,
            }
        ), 201

    @app.route("/api/recurring/<int:rule_id>", methods=["PUT", "PATCH", "DELETE"], endpoint="api_manage_recurring")
    @login_required
    def api_manage_recurring(rule_id):
        """Update or delete a recurring expense rule owned by the authenticated user."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        existing = db_get_recurring_expense_by_id(rule_id, user["id"])
        if existing is None:
            return jsonify({"error": "Recurring rule not found."}), 404

        if request.method == "DELETE":
            deleted = db_delete_recurring_expense(rule_id, user["id"])
            if not deleted:
                return jsonify({"error": "Recurring rule not found."}), 404
            overview = build_recurring_overview(user["id"], auto_process=False)
            return jsonify(
                {
                    "message": "Recurring schedule removed.",
                    "deleted_id": rule_id,
                    "overview": overview,
                }
            )

        payload = get_request_payload()
        try:
            amount, category, description, frequency, next_iso = validate_recurring_payload(
                payload,
                existing=existing,
            )
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        is_paused = _coerce_bool(payload.get("is_paused"), default=bool(existing["is_paused"]))
        updated = db_update_recurring_expense(
            rule_id,
            user["id"],
            amount,
            category,
            description,
            frequency,
            next_iso,
            is_paused,
        )
        if updated is None:
            return jsonify({"error": "Recurring rule not found."}), 404

        overview = build_recurring_overview(user["id"], auto_process=not is_paused)
        saved_item = next((it for it in overview["items"] if it["id"] == int(updated["id"])), None)
        return jsonify(
            {
                "message": "Recurring schedule updated.",
                "rule": saved_item,
                "overview": overview,
            }
        )

    @app.route("/api/recurring/<int:rule_id>/toggle", methods=["POST"], endpoint="api_toggle_recurring")
    @login_required
    def api_toggle_recurring(rule_id):
        """Pause or resume an existing recurring expense rule."""
        user = get_authenticated_user()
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
        overview = build_recurring_overview(user["id"], auto_process=not next_paused)
        saved_item = next((it for it in overview["items"] if it["id"] == rule_id), None)
        return jsonify(
            {
                "message": "Recurring schedule paused." if next_paused else "Recurring schedule resumed.",
                "rule": saved_item,
                "overview": overview,
            }
        )

    @app.route("/api/recurring/<int:rule_id>/history", endpoint="api_recurring_history")
    @login_required
    def api_recurring_history(rule_id):
        """Return generated expenses history for a recurring expense rule owned by the user."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        existing = db_get_recurring_expense_by_id(rule_id, user["id"])
        if existing is None:
            return jsonify({"error": "Recurring rule not found."}), 404

        rows = get_recurring_expense_history(rule_id, user["id"], limit=50)
        history = [format_transaction_row(r) for r in rows]
        return jsonify(
            {
                "rule": format_recurring_row(existing),
                "history": history,
                "count": len(history),
            }
        )
