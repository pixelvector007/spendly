"""Application configuration settings for Spendly across environments."""

from datetime import timedelta
import os
import secrets


def _env_bool(name: str, default: bool = False) -> bool:
    """Parse a boolean environment variable cleanly."""
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


class Config:
    """Base Flask configuration with hardened security defaults."""

    ENV_NAME: str = (
        os.environ.get("SPENDLY_ENV")
        or os.environ.get("FLASK_ENV")
        or "development"
    ).strip().lower()
    IS_PRODUCTION: bool = ENV_NAME == "production"

    SECRET_KEY_FROM_ENV: bool = bool(os.environ.get("SECRET_KEY"))
    SECRET_KEY: str = os.environ.get("SECRET_KEY") or secrets.token_hex(32)

    DEBUG: bool = False if IS_PRODUCTION else _env_bool("FLASK_DEBUG", default=False)
    PORT: int = int(os.environ.get("PORT", "5001"))

    # Cookie & session security
    SESSION_COOKIE_HTTPONLY: bool = True
    SESSION_COOKIE_SAMESITE: str = "Lax"
    SESSION_COOKIE_SECURE: bool = _env_bool("SESSION_COOKIE_SECURE", default=IS_PRODUCTION)
    PERMANENT_SESSION_LIFETIME: timedelta = timedelta(days=7)

    # Hard upper request body cap (6 MiB accommodates 5 MiB uploads + multipart overhead)
    MAX_CONTENT_LENGTH: int = 6 * 1024 * 1024

    # Security middleware defaults (tests explicitly opt in via CSRF_ENABLED/RATE_LIMIT_ENABLED)
    JSON_SORT_KEYS: bool = False
