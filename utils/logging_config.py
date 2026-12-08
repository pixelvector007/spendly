"""Structured application logging configuration for development and production."""

import logging
import sys
from typing import Optional

from flask import Flask


def mask_email(email: Optional[str]) -> str:
    """Mask an email address so authentication logs avoid exposing full PII."""
    cleaned = str(email or "").strip().lower()
    if "@" not in cleaned:
        return "anonymous"
    local, domain = cleaned.split("@", 1)
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}***@{domain}"


def configure_logging(app: Flask) -> None:
    """Configure root/app logging cleanly separated by environment without duplicating handlers."""
    is_prod = bool(app.config.get("IS_PRODUCTION", False))
    level = logging.INFO if is_prod else logging.DEBUG
    if app.config.get("TESTING"):
        level = logging.WARNING

    fmt = (
        "%(asctime)s level=%(levelname)s logger=%(name)s msg=%(message)s"
        if is_prod
        else "[%(asctime)s] %(levelname)s in %(module)s: %(message)s"
    )
    formatter = logging.Formatter(fmt=fmt, datefmt="%Y-%m-%dT%H:%M:%S")
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(formatter)
    handler.setLevel(level)

    for logger_obj in (
        app.logger,
        logging.getLogger("spendly.db"),
        logging.getLogger("spendly.security"),
    ):
        logger_obj.handlers.clear()
        logger_obj.addHandler(handler)
        logger_obj.setLevel(level)
        logger_obj.propagate = False

    sec_logger = logging.getLogger("spendly.security")

    if not app.config.get("SECRET_KEY_FROM_ENV") and not app.config.get("TESTING"):
        if is_prod:
            sec_logger.error(
                "SECRET_KEY environment variable is unset in production; generated an ephemeral key."
            )
        else:
            sec_logger.warning(
                "SECRET_KEY environment variable not set; using ephemeral development secret key."
            )
