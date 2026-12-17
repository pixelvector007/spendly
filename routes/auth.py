"""Authentication, marketing, and legal page routes."""

import sqlite3
import sys

from flask import current_app, Flask, make_response, redirect, render_template, request, send_from_directory, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import create_user, get_user_by_email, update_user_theme_preference
from routes.shared import get_client_ip, security_logger
from utils.logging_config import mask_email
from utils.security import check_rate_limit
from utils.validators import (
    DUPLICATE_EMAIL_ERROR,
    INVALID_LOGIN_ERROR,
    MISSING_LOGIN_FIELDS_ERROR,
    validate_registration,
)


def _render_register_error(message: str, name: str = "", email: str = "", status: int = 200):
    """Render the registration view with validation feedback and preserved inputs."""
    return render_template("register.html", error=message, name=name, email=email), status


def _render_login_error(message: str, email: str = "", status: int = 200):
    """Render the login view with authentication feedback and preserved email."""
    return render_template("login.html", error=message, email=email), status


def register_auth_routes(app: Flask) -> None:
    """Register landing, login, registration, logout, and legal routes on the Flask app."""

    @app.route("/", endpoint="landing")
    def landing():
        if "user_id" in session:
            return redirect(url_for("dashboard"))
        return render_template("landing.html")

    @app.route("/welcome", endpoint="welcome")
    def welcome():
        return render_template("landing.html")

    @app.route("/register", methods=["GET", "POST"], endpoint="register")
    def register():
        if "user_id" in session:
            return redirect(url_for("dashboard"))

        if request.method == "POST":
            client_ip = get_client_ip()
            name = request.form.get("name", "").strip()
            email = request.form.get("email", "").strip().lower()
            password = request.form.get("password", "")

            if not check_rate_limit(app, "register", client_ip, limit=10, window_seconds=60):
                return _render_register_error(
                    "Too many registration attempts. Please try again in a minute.",
                    name,
                    email,
                    status=429,
                )

            error = validate_registration(name, email, password)
            if error:
                return _render_register_error(error, name, email)

            lookup_user_by_email = getattr(sys.modules.get("app"), "get_user_by_email", get_user_by_email)
            if lookup_user_by_email(email) is not None:
                return _render_register_error(DUPLICATE_EMAIL_ERROR, name, email)

            password_hash = generate_password_hash(password)
            try:
                new_user_id = create_user(name, email, password_hash)
                update_user_theme_preference(new_user_id, "light")
            except sqlite3.IntegrityError:
                return _render_register_error(DUPLICATE_EMAIL_ERROR, name, email)

            security_logger.info("Registered new account user_id=%s (%s)", new_user_id, mask_email(email))
            return redirect(url_for("login"))

        return render_template("register.html")

    @app.route("/login", methods=["GET", "POST"], endpoint="login")
    def login():
        if request.method == "POST":
            client_ip = get_client_ip()
            email = request.form.get("email", "").strip().lower()
            password = request.form.get("password", "")

            if not check_rate_limit(app, "login", client_ip, limit=15, window_seconds=60):
                return _render_login_error(
                    "Too many sign-in attempts. Please wait a minute and try again.",
                    email,
                    status=429,
                )

            if not email or not password:
                return _render_login_error(MISSING_LOGIN_FIELDS_ERROR, email)

            user = get_user_by_email(email)
            if user is None or not check_password_hash(user["password_hash"], password):
                security_logger.warning("Failed sign-in attempt for %s from %s", mask_email(email), client_ip)
                return _render_login_error(INVALID_LOGIN_ERROR, email)

            session.clear()
            session.permanent = True
            session["user_id"] = user["id"]
            session["user_name"] = user["name"]
            security_logger.info("Signed in user_id=%s (%s)", user["id"], mask_email(email))
            return redirect(url_for("dashboard"))

        if "user_id" in session:
            return redirect(url_for("dashboard"))

        return render_template("login.html")

    @app.route("/logout", methods=["GET", "POST"], endpoint="logout")
    def logout():
        session.clear()
        return redirect(url_for("login"))

    @app.route("/terms", endpoint="terms")
    def terms():
        return render_template("terms.html")

    @app.route("/privacy", endpoint="privacy")
    def privacy():
        return render_template("privacy.html")

    @app.route("/offline", endpoint="offline")
    def offline():
        return render_template("offline.html")

    @app.route("/sw.js", endpoint="service_worker")
    def service_worker():
        response = make_response(send_from_directory(current_app.static_folder, "sw.js", mimetype="application/javascript"))
        response.headers["Service-Worker-Allowed"] = "/"
        response.headers["Cache-Control"] = "no-cache, max-age=0"
        return response
