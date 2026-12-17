"""Shared route decorators, per-request user caching, payload helpers, and template context."""

from functools import wraps
import logging
from typing import Any, Mapping, Optional

from flask import Flask, g, redirect, request, session, url_for

from database.db import get_user_by_id, get_user_expense_summary
from utils.formatting import avatar_url_for, get_user_initials
from utils.validators import normalize_category_key, normalize_theme_preference

security_logger = logging.getLogger("spendly.security")
_UNSET = object()


def login_required(view):
    """Redirect unauthenticated requests to the sign-in page."""

    @wraps(view)
    def wrapped_view(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        return view(*args, **kwargs)

    return wrapped_view


def get_authenticated_user():
    """Return the active user row for session['user_id'], caching per request and clearing stale sessions."""
    cached = getattr(g, "_auth_user", _UNSET)
    if cached is not _UNSET:
        return cached

    user_id = session.get("user_id")
    if user_id is None:
        g._auth_user = None
        return None

    user = get_user_by_id(user_id)
    if user is None:
        security_logger.warning("Cleared stale session for missing user_id=%s", user_id)
        session.clear()
        g._auth_user = None
        return None

    g._auth_user = user
    return user


def get_client_ip() -> str:
    """Return the remote client address for security logs and rate limiting."""
    return request.remote_addr or "unknown"


def get_request_payload() -> Mapping[str, Any]:
    """Extract a dict-like payload safely from JSON or form bodies."""
    if request.is_json:
        parsed = request.get_json(silent=True)
        return parsed if isinstance(parsed, dict) else {}
    return request.form


def register_context_processors(app: Flask) -> None:
    """Register global template context helpers using request-cached user state."""

    @app.context_processor
    def inject_dominant_theme():
        """Expose dominant spending category key, theme preference, and user metadata to templates."""
        user_id = session.get("user_id")
        if not user_id:
            return {
                "dominant_category_key": "default",
                "current_user_avatar_url": None,
                "current_user_initials": "U",
                "current_user_name": "",
                "current_user_email": "",
                "user_theme_preference": "light",
            }

        user = get_authenticated_user()
        if user is None:
            return {
                "dominant_category_key": "default",
                "current_user_avatar_url": None,
                "current_user_initials": "U",
                "current_user_name": "",
                "current_user_email": "",
                "user_theme_preference": "light",
            }

        cached_dom_key: Optional[str] = getattr(g, "_dominant_category_key", None)
        if cached_dom_key is None:
            summary = get_user_expense_summary(user["id"])
            cached_dom_key = normalize_category_key(summary["top_category_name"])

        return {
            "dominant_category_key": cached_dom_key,
            "current_user_avatar_url": avatar_url_for(user["profile_picture"]),
            "current_user_initials": get_user_initials(user["name"]),
            "current_user_name": user["name"],
            "current_user_email": user["email"],
            "user_theme_preference": normalize_theme_preference(user["theme_preference"]),
        }


def clear_cached_auth_user() -> None:
    """Invalidate the cached user in g after profile/avatar mutations within a request."""
    if hasattr(g, "_auth_user"):
        delattr(g, "_auth_user")
