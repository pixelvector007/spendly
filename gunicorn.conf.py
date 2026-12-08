"""Gunicorn runtime configuration for Railway deployment."""

import os

bind = f"0.0.0.0:{os.environ.get('PORT', '5001')}"
worker_class = "gthread"
workers = 1
threads = 4
timeout = 60
accesslog = "-"
errorlog = "-"
