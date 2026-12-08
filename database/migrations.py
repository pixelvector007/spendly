"""Idempotent, versioned SQLite schema migrations preserving existing user data."""

import logging
import sqlite3
from typing import Callable, List, Tuple

db_logger = logging.getLogger("spendly.db")


def _migration_001_legacy_columns(conn: sqlite3.Connection) -> None:
    """Ensure legacy databases receive incremental nullable/defaulted columns safely."""
    user_cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "profile_picture" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN profile_picture TEXT DEFAULT NULL")
    if "theme_preference" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN theme_preference TEXT NOT NULL DEFAULT 'system'")

    exp_cols = {row["name"] for row in conn.execute("PRAGMA table_info(expenses)").fetchall()}
    if "title" not in exp_cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN title TEXT DEFAULT NULL")
    if "payment_method" not in exp_cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN payment_method TEXT DEFAULT NULL")
    if "receipt_filename" not in exp_cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN receipt_filename TEXT DEFAULT NULL")
    if "recurring_id" not in exp_cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN recurring_id INTEGER DEFAULT NULL")
    if "recurring_occurrence_date" not in exp_cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN recurring_occurrence_date TEXT DEFAULT NULL")
    if "updated_at" not in exp_cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN updated_at TEXT DEFAULT NULL")


def _migration_002_performance_indexes(conn: sqlite3.Connection) -> None:
    """Create indexes for frequent query patterns across users, expenses, budgets, and recurring schedules."""
    statements = [
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_recurring_occ
        ON expenses (user_id, recurring_id, recurring_occurrence_date)
        WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL
        """,
        "CREATE INDEX IF NOT EXISTS idx_users_lower_email ON users (LOWER(email))",
        "CREATE INDEX IF NOT EXISTS idx_expenses_user_date_id ON expenses (user_id, date DESC, id DESC)",
        "CREATE INDEX IF NOT EXISTS idx_expenses_user_category_date ON expenses (user_id, category, date)",
        """
        CREATE INDEX IF NOT EXISTS idx_expenses_user_recurring
        ON expenses (user_id, recurring_id)
        WHERE recurring_id IS NOT NULL
        """,
        "CREATE INDEX IF NOT EXISTS idx_budgets_user_month ON budgets (user_id, month)",
        "CREATE INDEX IF NOT EXISTS idx_recurring_due ON recurring_expenses (user_id, is_paused, next_run_date)",
        """
        CREATE INDEX IF NOT EXISTS idx_expenses_receipt
        ON expenses (user_id)
        WHERE receipt_filename IS NOT NULL AND TRIM(receipt_filename) != ''
        """,
    ]
    for stmt in statements:
        conn.execute(stmt)


MIGRATIONS: List[Tuple[int, str, Callable[[sqlite3.Connection], None]]] = [
    (1, "001_legacy_columns", _migration_001_legacy_columns),
    (2, "002_performance_indexes", _migration_002_performance_indexes),
]


def run_migrations(conn: sqlite3.Connection) -> List[int]:
    """Create schema_migrations tracking table and apply any pending migrations atomically."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
        """
    )
    applied = {
        int(row["version"])
        for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
    }
    newly_applied: List[int] = []
    for version, name, fn in MIGRATIONS:
        if version in applied:
            continue
        fn(conn)
        conn.execute(
            "INSERT INTO schema_migrations (version, name) VALUES (?, ?)",
            (version, name),
        )
        newly_applied.append(version)
        db_logger.info("Applied database migration v%s (%s)", version, name)

    # Always ensure legacy columns & indexes stay idempotent even on partially altered DBs
    _migration_001_legacy_columns(conn)
    _migration_002_performance_indexes(conn)
    return newly_applied
