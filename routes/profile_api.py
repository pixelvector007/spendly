"""User profile, avatar media, theme preference, password, and account deletion routes."""

import os
import sqlite3
import uuid

from flask import Flask, abort, jsonify, redirect, request, send_from_directory, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import (
    delete_user_by_id,
    get_user_auth_by_id,
    get_user_by_email,
    get_user_by_id,
    get_user_receipt_filenames,
    update_user_password,
    update_user_profile,
    update_user_profile_picture,
    update_user_theme_preference,
)
from routes.shared import (
    clear_cached_auth_user,
    get_authenticated_user,
    get_client_ip,
    get_request_payload,
    login_required,
    security_logger,
)
from utils.formatting import (
    avatar_url_for,
    format_account_created_date,
    format_member_since,
    get_user_initials,
)
from utils.media import (
    AVATAR_FILENAME_RE,
    MAX_AVATAR_BYTES,
    get_avatar_upload_dir,
    safe_remove_avatar_file,
    safe_remove_receipt_file,
    save_uploaded_image,
    validate_image_bytes,
)
from utils.security import check_rate_limit
from utils.validators import (
    ALLOWED_THEME_PREFERENCES,
    DUPLICATE_EMAIL_ERROR,
    EMAIL_PATTERN,
    MAX_NAME_LENGTH,
    MAX_PASSWORD_LENGTH,
    MIN_PASSWORD_LENGTH,
    normalize_theme_preference,
)


def register_profile_api_routes(app: Flask) -> None:
    """Register profile management, avatar serving, theme, password, and account deletion APIs."""

    @app.route("/avatars/<path:filename>", endpoint="serve_avatar")
    def serve_avatar(filename):
        """Serve validated user profile pictures safely from AVATAR_UPLOAD_DIR."""
        clean_name = os.path.basename(filename or "")
        if clean_name != filename or not AVATAR_FILENAME_RE.match(clean_name):
            abort(404)
        upload_dir = os.path.realpath(get_avatar_upload_dir())
        target_path = os.path.realpath(os.path.join(upload_dir, clean_name))
        if not target_path.startswith(upload_dir + os.sep) or not os.path.isfile(target_path):
            abort(404)
        response = send_from_directory(upload_dir, clean_name, max_age=86400)
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.route("/api/profile", methods=["POST", "PATCH", "PUT"], endpoint="update_profile_details")
    @login_required
    def update_profile_details():
        """Update authenticated user's editable profile fields (name, email, optional theme)."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        payload = get_request_payload()
        name = str(payload.get("name", "")).strip()
        email = str(payload.get("email", "")).strip().lower()

        if not name:
            return jsonify({"error": "Please enter your full name."}), 400
        if len(name) > MAX_NAME_LENGTH:
            return jsonify({"error": f"Full name must be {MAX_NAME_LENGTH} characters or fewer."}), 400
        if not email or not EMAIL_PATTERN.match(email):
            return jsonify({"error": "Please enter a valid email address."}), 400

        raw_theme = None
        if "theme_preference" in payload:
            raw_theme = str(payload.get("theme_preference") or "").strip().lower()
            if raw_theme not in ALLOWED_THEME_PREFERENCES:
                return jsonify({"error": "Invalid theme preference. Choose light, dark, or system."}), 400

        existing = get_user_by_email(email)
        if existing is not None and int(existing["id"]) != int(user["id"]):
            return jsonify({"error": DUPLICATE_EMAIL_ERROR}), 400

        try:
            update_user_profile(user["id"], name, email)
        except sqlite3.IntegrityError:
            return jsonify({"error": DUPLICATE_EMAIL_ERROR}), 400

        if raw_theme is not None:
            update_user_theme_preference(user["id"], raw_theme)

        session["user_name"] = name
        clear_cached_auth_user()
        updated = get_user_by_id(user["id"])
        return jsonify(
            {
                "message": "Profile updated successfully.",
                "user": {
                    "name": updated["name"],
                    "email": updated["email"],
                    "initials": get_user_initials(updated["name"]),
                    "avatar_url": avatar_url_for(updated["profile_picture"]),
                    "theme_preference": normalize_theme_preference(updated["theme_preference"]),
                    "member_since": format_member_since(updated["created_at"]),
                    "account_created_date": format_account_created_date(updated["created_at"]),
                },
            }
        )

    @app.route("/api/profile/theme", methods=["POST", "PUT", "PATCH"], endpoint="update_theme_preference_route")
    @login_required
    def update_theme_preference_route():
        """Persist the authenticated user's Light / Dark / System theme preference."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        payload = get_request_payload()
        raw_pref = str(payload.get("theme_preference") or payload.get("theme") or "").strip().lower()
        if raw_pref not in ALLOWED_THEME_PREFERENCES:
            return jsonify({"error": "Invalid theme preference. Choose light, dark, or system."}), 400

        update_user_theme_preference(user["id"], raw_pref)
        clear_cached_auth_user()
        return jsonify(
            {
                "message": "Theme updated to " + raw_pref + ".",
                "theme_preference": raw_pref,
            }
        )

    @app.route("/api/profile/password", methods=["POST", "PUT", "PATCH"], endpoint="update_profile_password")
    @login_required
    def update_profile_password():
        """Update the authenticated user's password after verifying the current password."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if not check_rate_limit(app, "password", f"{user['id']}:{get_client_ip()}", limit=10, window_seconds=60):
            return jsonify({"error": "Too many password attempts. Please wait a minute and try again."}), 429

        user_auth = get_user_auth_by_id(user["id"])
        if user_auth is None:
            session.clear()
            return redirect(url_for("login"))

        payload = get_request_payload()
        current_password = str(payload.get("current_password") or "")
        new_password = str(payload.get("new_password") or "")
        confirm_password = payload.get("confirm_password")

        if not current_password:
            return jsonify({"error": "Please enter your current password."}), 400
        if not check_password_hash(user_auth["password_hash"], current_password):
            return jsonify({"error": "Current password is incorrect."}), 400
        if len(new_password) < MIN_PASSWORD_LENGTH or not new_password.strip():
            return jsonify({"error": f"New password must be at least {MIN_PASSWORD_LENGTH} characters long."}), 400
        if len(new_password) > MAX_PASSWORD_LENGTH:
            return jsonify({"error": f"New password must be {MAX_PASSWORD_LENGTH} characters or fewer."}), 400
        if confirm_password is not None and new_password != str(confirm_password):
            return jsonify({"error": "New passwords do not match."}), 400
        if new_password == current_password:
            return jsonify({"error": "Choose a new password different from your current password."}), 400

        update_user_password(user["id"], generate_password_hash(new_password))
        security_logger.info("Password updated for user_id=%s", user["id"])
        return jsonify({"message": "Password updated successfully."})

    @app.route("/api/profile/delete", methods=["POST"], endpoint="delete_profile_account_post")
    @app.route("/api/profile/account", methods=["DELETE", "POST"], endpoint="delete_profile_account")
    @login_required
    def delete_profile_account():
        """Permanently delete the authenticated user's account after password confirmation."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if not check_rate_limit(app, "account_delete", f"{user['id']}:{get_client_ip()}", limit=5, window_seconds=300):
            return jsonify({"error": "Too many deletion attempts. Please wait before trying again."}), 429

        user_auth = get_user_auth_by_id(user["id"])
        if user_auth is None:
            session.clear()
            return redirect(url_for("login"))

        payload = get_request_payload()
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

        safe_remove_avatar_file(avatar_filename)
        for receipt_name in receipt_filenames:
            safe_remove_receipt_file(receipt_name)

        security_logger.info("Account permanently deleted user_id=%s", user["id"])
        session.clear()
        clear_cached_auth_user()
        return jsonify({"message": "Account deleted successfully.", "redirect": url_for("login")})

    @app.route("/api/profile/avatar", methods=["POST", "DELETE"], endpoint="manage_profile_avatar")
    @login_required
    def manage_profile_avatar():
        """Upload or remove the authenticated user's profile picture."""
        user = get_authenticated_user()
        if user is None:
            return redirect(url_for("login"))

        if request.method == "DELETE":
            old_filename = user["profile_picture"]
            update_user_profile_picture(user["id"], None)
            safe_remove_avatar_file(old_filename)
            clear_cached_auth_user()
            return jsonify(
                {
                    "message": "Profile picture removed.",
                    "profile_picture": None,
                    "avatar_url": None,
                    "initials": get_user_initials(user["name"]),
                }
            )

        if request.content_length and request.content_length > MAX_AVATAR_BYTES + 131072:
            return jsonify({"error": "Image size must be 5 MB or smaller."}), 400

        upload = request.files.get("avatar") or request.files.get("file")
        if upload is None:
            return jsonify({"error": "Please choose an image file to upload."}), 400

        raw_bytes = upload.stream.read(MAX_AVATAR_BYTES + 1)
        try:
            ext, _content_type = validate_image_bytes(
                raw_bytes,
                mimetype=upload.mimetype or "",
                filename=upload.filename or "",
            )
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        new_filename = f"avatar_{user['id']}_{uuid.uuid4().hex}.{ext}"
        try:
            save_uploaded_image(get_avatar_upload_dir(), new_filename, raw_bytes)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        old_filename = user["profile_picture"]
        try:
            update_user_profile_picture(user["id"], new_filename)
        except Exception:
            safe_remove_avatar_file(new_filename)
            raise

        if old_filename and old_filename != new_filename:
            safe_remove_avatar_file(old_filename)
        clear_cached_auth_user()

        return jsonify(
            {
                "message": "Profile picture updated.",
                "profile_picture": new_filename,
                "avatar_url": avatar_url_for(new_filename),
                "initials": get_user_initials(user["name"]),
            }
        )
