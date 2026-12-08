"""Expense CRUD, category suggestion, and receipt upload/serving JSON API routes."""

import os
import uuid

from flask import Flask, jsonify, redirect, request, send_from_directory, url_for

from database.db import (
    create_expense as db_create_expense,
    delete_expense as db_delete_expense,
    get_expense_by_id as db_get_expense_by_id,
    update_expense as db_update_expense,
    update_expense_receipt as db_update_expense_receipt,
)
from routes.shared import get_authenticated_user, get_request_payload, login_required
from services.expense_service import format_transaction_row
from utils.media import (
    MAX_RECEIPT_BYTES,
    RECEIPT_FILENAME_RE,
    get_receipt_upload_dir,
    safe_remove_receipt_file,
    save_uploaded_image,
    validate_image_bytes,
)
from utils.validators import normalize_category_key, suggest_expense_category, validate_expense_payload


def register_expenses_api_routes(app: Flask) -> None:
    """Register expense CRUD, smart category suggestion, and receipt storage routes."""

    @app.route("/api/expenses/suggest-category", methods=["GET", "POST"], endpoint="api_suggest_expense_category")
    @login_required
    def api_suggest_expense_category():
        """Suggest a matching expense category from title and description text."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if request.method == "POST":
            payload = get_request_payload()
            title = str(payload.get("title", "")).strip()
            description = str(payload.get("description", "")).strip()
        else:
            title = request.args.get("title", default="", type=str).strip()
            description = request.args.get("description", default="", type=str).strip()

        suggested = suggest_expense_category(title, description)
        return jsonify(
            {
                "suggested_category": suggested,
                "category_key": normalize_category_key(suggested) if suggested else None,
            }
        )

    @app.route("/api/expenses", methods=["POST"], endpoint="api_create_expense")
    @login_required
    def api_create_expense():
        """Create a new expense for the authenticated user."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        payload = get_request_payload()
        try:
            amount, category, iso_date, description, title, payment_method = validate_expense_payload(payload)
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
        return jsonify(
            {
                "message": "Expense added.",
                "expense": format_transaction_row(row),
            }
        ), 201

    @app.route(
        "/api/expenses/<int:expense_id>",
        methods=["GET", "PUT", "PATCH", "DELETE"],
        endpoint="api_manage_expense",
    )
    @login_required
    def api_manage_expense(expense_id):
        """Fetch, update, or delete an existing expense owned by the authenticated user."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        existing = db_get_expense_by_id(expense_id, user["id"])
        if existing is None:
            return jsonify({"error": "Expense not found."}), 404

        if request.method == "GET":
            return jsonify({"expense": format_transaction_row(existing)})

        if request.method == "DELETE":
            deleted_snapshot = format_transaction_row(existing)
            old_receipt = existing["receipt_filename"] if "receipt_filename" in existing.keys() else None
            deleted = db_delete_expense(expense_id, user["id"])
            if not deleted:
                return jsonify({"error": "Expense not found."}), 404
            safe_remove_receipt_file(old_receipt)
            return jsonify(
                {
                    "message": "Expense deleted.",
                    "deleted_id": expense_id,
                    "deleted_expense": deleted_snapshot,
                }
            )

        payload = get_request_payload()
        try:
            amount, category, iso_date, description, title, payment_method = validate_expense_payload(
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
                "expense": format_transaction_row(updated),
            }
        )

    @app.route(
        "/api/expenses/<int:expense_id>/receipt",
        methods=["GET", "POST", "DELETE"],
        endpoint="manage_expense_receipt",
    )
    @login_required
    def manage_expense_receipt(expense_id):
        """Serve, upload/replace, or remove a receipt image for an expense owned by the user."""
        user = get_authenticated_user()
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
            upload_dir = os.path.realpath(get_receipt_upload_dir())
            target_path = os.path.realpath(os.path.join(upload_dir, clean_name))
            if not target_path.startswith(upload_dir + os.sep) or not os.path.isfile(target_path):
                return jsonify({"error": "Receipt not found."}), 404
            response = send_from_directory(upload_dir, clean_name, max_age=3600)
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Cache-Control"] = "private, max-age=3600"
            return response

        if request.method == "DELETE":
            updated = db_update_expense_receipt(expense_id, user["id"], None)
            safe_remove_receipt_file(old_filename)
            return jsonify(
                {
                    "message": "Receipt removed.",
                    "expense": format_transaction_row(updated) if updated is not None else format_transaction_row(existing),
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
            ext, _content_type = validate_image_bytes(
                raw_bytes,
                mimetype=upload.mimetype or "",
                filename=upload.filename or "",
            )
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        new_filename = f"receipt_{user['id']}_{expense_id}_{uuid.uuid4().hex}.{ext}"
        try:
            save_uploaded_image(get_receipt_upload_dir(), new_filename, raw_bytes)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        try:
            updated = db_update_expense_receipt(expense_id, user["id"], new_filename)
        except Exception:
            safe_remove_receipt_file(new_filename)
            raise

        if updated is None:
            safe_remove_receipt_file(new_filename)
            return jsonify({"error": "Expense not found."}), 404

        if old_filename and old_filename != new_filename:
            safe_remove_receipt_file(old_filename)

        formatted = format_transaction_row(updated)
        return jsonify(
            {
                "message": "Receipt uploaded.",
                "expense": formatted,
                "has_receipt": formatted["has_receipt"],
                "receipt_url": formatted["receipt_url"],
            }
        )
