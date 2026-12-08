"""Security controls: CSRF protection, rate limiting, security headers, and error handlers."""

import hmac
import logging
import secrets
import threading
import time
from typing import Dict, List, Tuple
from urllib.parse import urlparse

from flask import Flask, jsonify, render_template, request, session
from werkzeug.exceptions import HTTPException

security_logger = logging.getLogger("spendly.security")

STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; "
    "connect-src 'self'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "frame-ancestors 'self'"
)


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by (bucket, identifier)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: Dict[Tuple[str, str], List[float]] = {}

    def allow(self, bucket: str, identifier: str, limit: int, window_seconds: int) -> bool:
        """Record an attempt if within limit and return True, or False if rate-limited."""
        now = time.monotonic()
        cutoff = now - window_seconds
        key = (bucket, identifier)

        with self._lock:
            history = [ts for ts in self._events.get(key, []) if ts > cutoff]
            if len(history) >= limit:
                self._events[key] = history
                return False
            history.append(now)
            self._events[key] = history
            return True

    def clear(self) -> None:
        """Reset all tracked rate-limit buckets (used by automated tests)."""
        with self._lock:
            self._events.clear()


rate_limiter = SlidingWindowRateLimiter()


def is_rate_limit_enabled(app: Flask) -> bool:
    """Return True when rate limiting should enforce requests on auth/sensitive routes."""
    return bool(app.config.get("RATE_LIMIT_ENABLED", not app.config.get("TESTING", False)))


def check_rate_limit(app: Flask, bucket: str, identifier: str, *, limit: int = 15, window_seconds: int = 60) -> bool:
    """Evaluate rate limiting when enabled, returning False if caller exceeded limit."""
    if not is_rate_limit_enabled(app):
        return True
    allowed = rate_limiter.allow(bucket, identifier, limit=limit, window_seconds=window_seconds)
    if not allowed:
        security_logger.warning("rate_limit_exceeded bucket=%s remote=%s", bucket, request.remote_addr or "unknown")
    return allowed


def generate_csrf_token() -> str:
    """Return the active session CSRF token, generating a cryptographic secret if missing."""
    token = session.get("_csrf_token")
    if not token or not isinstance(token, str):
        token = secrets.token_urlsafe(32)
        session["_csrf_token"] = token
    return token


def is_csrf_enabled(app: Flask) -> bool:
    """Return True when CSRF verification should run on mutating requests."""
    return bool(app.config.get("CSRF_ENABLED", not app.config.get("TESTING", False)))


def _has_same_origin_headers() -> bool:
    """Validate optional Origin/Referer headers against the active request host."""
    origin = request.headers.get("Origin")
    if origin:
        parsed_origin = urlparse(origin)
        if parsed_origin.netloc and parsed_origin.netloc != request.host:
            return False
    referer = request.headers.get("Referer")
    if referer and not origin:
        parsed_ref = urlparse(referer)
        if parsed_ref.netloc and parsed_ref.netloc != request.host:
            return False
    return True


def validate_csrf_request() -> bool:
    """Verify submitted CSRF token matches session token using constant-time comparison."""
    if not _has_same_origin_headers():
        return False

    expected = session.get("_csrf_token")
    if not expected or not isinstance(expected, str):
        return False

    submitted = (
        request.headers.get("X-CSRFToken")
        or request.headers.get("X-CSRF-Token")
        or request.form.get("csrf_token")
    )
    if not submitted or not isinstance(submitted, str):
        return False

    return hmac.compare_digest(expected, submitted.strip())


def wants_json_response() -> bool:
    """Return True when the caller expects a JSON error payload rather than HTML."""
    if request.path.startswith("/api/") or request.is_json:
        return True
    best = request.accept_mimetypes.best_match(["application/json", "text/html"])
    return best == "application/json" and request.accept_mimetypes[best] > request.accept_mimetypes["text/html"]


def _api_or_html_error(message: str, status_code: int):
    """Return a structured JSON or safe minimal error response without internals."""
    if wants_json_response():
        return jsonify({"error": message}), status_code
    return render_template("login.html", error=message) if status_code == 401 else (message, status_code)


def init_security(app: Flask) -> None:
    """Attach CSRF helpers, pre-request CSRF validation, response headers, and error handlers."""

    @app.context_processor
    def inject_csrf_helper():
        return {"csrf_token": generate_csrf_token}

    app.jinja_env.globals["csrf_token"] = generate_csrf_token

    @app.before_request
    def enforce_csrf_protection():
        if request.method not in STATE_CHANGING_METHODS:
            return None
        if not is_csrf_enabled(app):
            return None
        if not validate_csrf_request():
            security_logger.warning(
                "csrf_rejected method=%s path=%s remote=%s",
                request.method,
                request.path,
                request.remote_addr or "unknown",
            )
            if wants_json_response():
                return jsonify({"error": "Invalid or missing CSRF token. Please reload the page."}), 403
            return jsonify({"error": "Invalid or missing CSRF token. Please reload the page."}) if request.is_json else (
                "Invalid or missing CSRF token. Please go back and reload the page.",
                403,
            )
        return None

    @app.after_request
    def apply_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)

        if request.path.startswith("/api/") or ("user_id" in session and not request.path.startswith("/static/")):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
            response.headers["Pragma"] = "no-cache"

        return response

    @app.errorhandler(400)
    def handle_bad_request(err):
        msg = "Invalid request."
        if isinstance(err, HTTPException) and err.description and not app.config.get("IS_PRODUCTION"):
            msg = str(err.description)
        return (jsonify({"error": msg}), 400) if wants_json_response() else (msg, 400)

    @app.errorhandler(403)
    def handle_forbidden(_err):
        msg = "You do not have permission to perform this action."
        return (jsonify({"error": msg}), 403) if wants_json_response() else (msg, 403)

    @app.errorhandler(404)
    def handle_not_found(_err):
        msg = "Requested resource was not found."
        return (jsonify({"error": msg}), 404) if wants_json_response() else (msg, 404)

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        msg = "Method not allowed for this endpoint."
        return (jsonify({"error": msg}), 405) if wants_json_response() else (msg, 405)

    @app.errorhandler(413)
    def handle_payload_too_large(_err):
        msg = "Uploaded file or request payload is too large (max 6 MB)."
        return (jsonify({"error": msg}), 413) if wants_json_response() else (msg, 413)

    @app.errorhandler(429)
    def handle_too_many_requests(_err):
        msg = "Too many attempts. Please wait a moment and try again."
        return (jsonify({"error": msg}), 429) if wants_json_response() else (msg, 429)

    @app.errorhandler(500)
    def handle_internal_error(err):
        app.logger.exception("Unhandled internal error on %s %s: %s", request.method, request.path, err)
        msg = "An unexpected server error occurred. Please try again later."
        return (jsonify({"error": msg}), 500) if wants_json_response() else (msg, 500)

    @app.errorhandler(Exception)
    def handle_unhandled_exception(err):
        if isinstance(err, HTTPException):
            return err
        app.logger.exception("Unhandled exception on %s %s", request.method, request.path)
        msg = "An unexpected server error occurred. Please try again later."
        return (jsonify({"error": msg}), 500) if wants_json_response() else (msg, 500)
