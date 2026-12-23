"""Spendly Flask application factory, security wiring, and route registration."""

from flask import Flask, jsonify, session
from werkzeug.middleware.proxy_fix import ProxyFix

from config import Config
from database.db import close_request_db, get_user_by_email, init_db, seed_db
from routes.analytics_api import register_analytics_api_routes
from routes.auth import register_auth_routes
from routes.budgets_api import register_budgets_api_routes
from routes.expenses_api import register_expenses_api_routes
from routes.pages import register_page_routes
from routes.profile_api import register_profile_api_routes
from routes.recurring_api import register_recurring_api_routes
from routes.shared import login_required, register_context_processors
from utils.logging_config import configure_logging
from utils.media import (
    AVATAR_UPLOAD_DIR,
    RECEIPT_UPLOAD_DIR,
    UPLOAD_FOLDER,
    ensure_upload_dirs,
    validate_image_bytes as _validate_avatar_image,
)
from utils.security import init_security
from utils.validators import suggest_expense_category


def create_app() -> Flask:
    """Create, configure, harden, and wire the Spendly Flask application."""
    flask_app = Flask(__name__)
    flask_app.config.from_object(Config)
    if flask_app.config.get("IS_PRODUCTION"):
        flask_app.wsgi_app = ProxyFix(flask_app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    configure_logging(flask_app)
    init_security(flask_app)
    flask_app.teardown_appcontext(close_request_db)

    register_context_processors(flask_app)
    register_auth_routes(flask_app)
    register_page_routes(flask_app)
    register_profile_api_routes(flask_app)
    register_analytics_api_routes(flask_app)
    register_expenses_api_routes(flask_app)
    register_budgets_api_routes(flask_app)
    register_recurring_api_routes(flask_app)

    @flask_app.route("/health", endpoint="health_check")
    def health_check():
        """Lightweight health-check endpoint for deployment readiness probes."""
        return jsonify({"status": "ok"}), 200

    with flask_app.app_context():
        ensure_upload_dirs()
        init_db()
        seed_db()

    return flask_app


app = create_app()

__all__ = [
    "AVATAR_UPLOAD_DIR",
    "RECEIPT_UPLOAD_DIR",
    "UPLOAD_FOLDER",
    "_validate_avatar_image",
    "app",
    "create_app",
    "get_user_by_email",
    "login_required",
    "session",
    "suggest_expense_category",
]


if __name__ == "__main__":
    app.run(debug=app.config["DEBUG"], port=app.config["PORT"])
