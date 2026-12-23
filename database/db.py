"""SQLite connection management, schema initialization, migrations, and parameterized queries."""

from contextlib import contextmanager
from datetime import date, datetime, timedelta
import logging
import os
import sqlite3
from typing import Any, Dict, Iterator, List, Optional, Tuple

from flask import g, has_app_context, has_request_context
from werkzeug.security import generate_password_hash

from database.migrations import run_migrations

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = (os.environ.get("DB_PATH") or "").strip() or os.path.join(BASE_DIR, "spendly.db")

db_logger = logging.getLogger("spendly.db")


# ------------------------------------------------------------------ #
# Connection & Transaction Lifecycle                                  #
# ------------------------------------------------------------------ #


def _configure_connection(conn: sqlite3.Connection) -> sqlite3.Connection:
    """Apply consistent Row factory, foreign keys, and busy timeout pragmas."""
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


def _ensure_db_parent_dir() -> None:
    """Ensure the parent directory for DB_PATH exists before opening SQLite."""
    if DB_PATH == ":memory:" or DB_PATH.startswith("file:"):
        return
    parent_dir = os.path.dirname(os.path.abspath(DB_PATH))
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)


def get_db() -> sqlite3.Connection:
    """Return a standalone SQLite connection with Row factory and foreign keys enabled."""
    _ensure_db_parent_dir()
    conn = sqlite3.connect(DB_PATH, timeout=15.0)
    return _configure_connection(conn)


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    """Yield a request-scoped DB connection inside Flask requests, or a standalone connection outside."""
    if has_request_context():
        cached_conn = getattr(g, "_spendly_db_conn", None)
        cached_path = getattr(g, "_spendly_db_path", None)
        if cached_conn is not None and cached_path == DB_PATH:
            yield cached_conn
            return

        if cached_conn is not None:
            try:
                cached_conn.close()
            except sqlite3.Error:
                pass

        conn = get_db()
        g._spendly_db_conn = conn
        g._spendly_db_path = DB_PATH
        yield conn
        return

    conn = get_db()
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def db_transaction(immediate: bool = False) -> Iterator[sqlite3.Connection]:
    """Execute database writes inside an atomic transaction with rollback on error."""
    with db_session() as conn:
        if not conn.in_transaction:
            conn.execute("BEGIN IMMEDIATE" if immediate else "BEGIN")
        try:
            yield conn
            conn.commit()
        except Exception:
            if conn.in_transaction:
                conn.rollback()
            raise


def close_request_db(_exc: Optional[BaseException] = None) -> None:
    """Close any cached request-scoped SQLite connection during app context teardown."""
    if not has_app_context():
        return
    conn = getattr(g, "_spendly_db_conn", None)
    if conn is not None:
        g._spendly_db_conn = None
        g._spendly_db_path = None
        try:
            if conn.in_transaction:
                conn.rollback()
        except sqlite3.Error:
            pass
        try:
            conn.close()
        except sqlite3.Error as err:
            db_logger.warning("Error closing SQLite connection cleanly: %s", err)


# ------------------------------------------------------------------ #
# Schema & Seeding                                                    #
# ------------------------------------------------------------------ #


def init_db() -> None:
    """Create database tables and apply idempotent versioned migrations safely."""
    conn = get_db()
    try:
        if DB_PATH != ":memory:":
            try:
                conn.execute("PRAGMA journal_mode = WAL")
            except sqlite3.Error:
                pass

        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                profile_picture TEXT DEFAULT NULL,
                theme_preference TEXT NOT NULL DEFAULT 'system',
                created_at TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS expenses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                title TEXT DEFAULT NULL,
                amount REAL NOT NULL,
                category TEXT NOT NULL,
                date TEXT NOT NULL,
                description TEXT,
                payment_method TEXT DEFAULT NULL,
                receipt_filename TEXT DEFAULT NULL,
                recurring_id INTEGER DEFAULT NULL,
                recurring_occurrence_date TEXT DEFAULT NULL,
                created_at TEXT DEFAULT (datetime('now')),
                updated_at TEXT DEFAULT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS budgets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                category TEXT NOT NULL,
                month TEXT NOT NULL,
                amount_limit REAL NOT NULL,
                created_at TEXT DEFAULT (datetime('now')),
                updated_at TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
                UNIQUE (user_id, category, month)
            );

            CREATE TABLE IF NOT EXISTS recurring_expenses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                amount REAL NOT NULL,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                frequency TEXT NOT NULL,
                start_date TEXT NOT NULL,
                next_run_date TEXT NOT NULL,
                last_generated_date TEXT DEFAULT NULL,
                is_paused INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT (datetime('now')),
                updated_at TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );
            """
        )
        run_migrations(conn)
        conn.commit()
    finally:
        conn.close()


def seed_db() -> None:
    """Insert demo user and 8 sample expenses if users table is empty."""
    conn = get_db()
    try:
        existing_user = conn.execute("SELECT 1 FROM users LIMIT 1").fetchone()
        if existing_user is not None:
            return

        cursor = conn.execute(
            """
            INSERT INTO users (name, email, password_hash, theme_preference)
            VALUES (?, ?, ?, ?)
            """,
            ("Demo User", "demo@spendly.com", generate_password_hash("demo123"), "light"),
        )
        user_id = cursor.lastrowid

        today = date.today()
        sample_expenses = [
            (user_id, "Breakfast and filter coffee", 320.0, "Food", today.replace(day=1).isoformat(), "Breakfast and filter coffee"),
            (user_id, "Metro card recharge", 450.0, "Transport", today.replace(day=4).isoformat(), "Metro card recharge"),
            (user_id, "Electricity and broadband bill", 1899.0, "Bills", today.replace(day=7).isoformat(), "Electricity and broadband bill"),
            (user_id, "Pharmacy and vitamins", 650.0, "Health", today.replace(day=10).isoformat(), "Pharmacy and vitamins"),
            (user_id, "Weekend movie tickets", 540.0, "Entertainment", today.replace(day=14).isoformat(), "Weekend movie tickets"),
            (user_id, "Casual shirt and essentials", 2150.0, "Shopping", today.replace(day=17).isoformat(), "Casual shirt and essentials"),
            (user_id, "Courier and stationery", 280.0, "Other", today.replace(day=21).isoformat(), "Courier and stationery"),
            (user_id, "Weekly groceries", 780.0, "Food", today.replace(day=25).isoformat(), "Weekly groceries"),
        ]

        conn.executemany(
            """
            INSERT INTO expenses (user_id, title, amount, category, date, description)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            sample_expenses,
        )
        conn.commit()
    except Exception:
        if conn.in_transaction:
            conn.rollback()
        raise
    finally:
        conn.close()


# ------------------------------------------------------------------ #
# User Queries                                                        #
# ------------------------------------------------------------------ #


def get_user_by_email(email: str) -> Optional[sqlite3.Row]:
    """Return the user row matching a normalized email address, or None."""
    normalized_email = email.strip().lower()
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, name, email, password_hash, profile_picture, theme_preference, created_at
            FROM users
            WHERE LOWER(email) = ?
            """,
            (normalized_email,),
        ).fetchone()


def get_user_by_id(user_id: int) -> Optional[sqlite3.Row]:
    """Return non-secret user fields for a given user ID, or None."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, name, email, profile_picture, theme_preference, created_at
            FROM users
            WHERE id = ?
            """,
            (user_id,),
        ).fetchone()


def get_user_auth_by_id(user_id: int) -> Optional[sqlite3.Row]:
    """Return user record including password_hash for password verification."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, name, email, password_hash, profile_picture, theme_preference, created_at
            FROM users
            WHERE id = ?
            """,
            (user_id,),
        ).fetchone()


def create_user(name: str, email: str, password_hash: str) -> int:
    """Insert a new user record atomically and return the created user ID."""
    clean_name = name.strip()
    normalized_email = email.strip().lower()
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            INSERT INTO users (name, email, password_hash)
            VALUES (?, ?, ?)
            """,
            (clean_name, normalized_email, password_hash),
        )
        return int(cursor.lastrowid)


def update_user_profile(user_id: int, name: str, email: str) -> None:
    """Update a user's display name and normalized email address atomically."""
    clean_name = name.strip()
    normalized_email = email.strip().lower()
    with db_transaction() as conn:
        conn.execute(
            """
            UPDATE users
            SET name = ?, email = ?
            WHERE id = ?
            """,
            (clean_name, normalized_email, user_id),
        )


def update_user_profile_picture(user_id: int, profile_picture: Optional[str]) -> None:
    """Persist or clear the profile picture reference on a user record."""
    with db_transaction() as conn:
        conn.execute(
            """
            UPDATE users
            SET profile_picture = ?
            WHERE id = ?
            """,
            (profile_picture, user_id),
        )


def update_user_theme_preference(user_id: int, theme_preference: str) -> None:
    """Persist the user's selected color theme preference (light, dark, or system)."""
    with db_transaction() as conn:
        conn.execute(
            """
            UPDATE users
            SET theme_preference = ?
            WHERE id = ?
            """,
            (theme_preference, user_id),
        )


def update_user_password(user_id: int, password_hash: str) -> bool:
    """Persist a new hashed password for a user."""
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            UPDATE users
            SET password_hash = ?
            WHERE id = ?
            """,
            (password_hash, user_id),
        )
        return cursor.rowcount > 0


def get_user_receipt_filenames(user_id: int) -> List[str]:
    """Return all uploaded receipt filenames owned by a user."""
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT receipt_filename
            FROM expenses
            WHERE user_id = ? AND receipt_filename IS NOT NULL AND TRIM(receipt_filename) != ''
            """,
            (user_id,),
        ).fetchall()
        return [str(row["receipt_filename"]) for row in rows]


def delete_user_by_id(user_id: int) -> bool:
    """Delete a user account and cascade associated financial records via foreign keys."""
    with db_transaction(immediate=True) as conn:
        cursor = conn.execute(
            """
            DELETE FROM users
            WHERE id = ?
            """,
            (user_id,),
        )
        return cursor.rowcount > 0


# ------------------------------------------------------------------ #
# Expense Queries                                                     #
# ------------------------------------------------------------------ #

DEFAULT_CATEGORY_TITLES = {
    "food": "Food & Dining Expense",
    "food & dining": "Food & Dining Expense",
    "transport": "Transportation Expense",
    "transportation": "Transportation Expense",
    "shopping": "Shopping Expense",
    "entertainment": "Entertainment Expense",
    "education": "Education Expense",
    "health": "Healthcare Expense",
    "healthcare": "Healthcare Expense",
    "bills": "Bills & Utilities Expense",
    "bills & utilities": "Bills & Utilities Expense",
    "groceries": "Groceries Expense",
    "travel": "Travel Expense",
    "personal care": "Personal Care Expense",
    "personal-care": "Personal Care Expense",
    "other": "General Expense",
}


def generate_default_expense_title(
    description: Optional[str] = None,
    category: Optional[str] = None,
    max_length: int = 100,
) -> str:
    """Generate a concise, meaningful default title from an expense description or category."""
    clean_desc = " ".join(str(description or "").split()).strip()
    clean_cat = " ".join(str(category or "").split()).strip()

    if clean_desc and clean_desc.lower() != clean_cat.lower():
        candidate = clean_desc
        if len(candidate) > 56:
            trimmed = candidate[:56].rsplit(" ", 1)[0].rstrip(" ,;:-")
            candidate = (trimmed or candidate[:53].rstrip()) + "..."
        if candidate and candidate[0].islower():
            candidate = candidate[0].upper() + candidate[1:]
        return candidate[:max_length]

    if clean_cat:
        mapped = DEFAULT_CATEGORY_TITLES.get(clean_cat.lower())
        if mapped:
            return mapped[:max_length]
        fallback = f"{clean_cat} Expense" if not clean_cat.lower().endswith("expense") else clean_cat
        return fallback[:max_length]

    return "General Expense"


EXPENSE_SORT_CLAUSES = {
    "newest": "date DESC, id DESC",
    "amount-desc": "amount DESC, id DESC",
    "amount-asc": "amount ASC, id DESC",
}


def _build_expense_filters(
    user_id: int,
    category: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
    exact_date: Optional[str] = None,
) -> Tuple[str, List[Any]]:
    """Build a parameterized SQL WHERE clause and parameter list for expenses."""
    clauses = ["user_id = ?", "LOWER(TRIM(category)) != 'income'", "amount > 0"]
    params: List[Any] = [user_id]

    from utils.validators import resolve_category_filter_aliases

    canonical_key, category_aliases = resolve_category_filter_aliases(category)
    if canonical_key == "other" and category_aliases:
        placeholders = ", ".join("?" for _ in category_aliases)
        clauses.append(f"(LOWER(TRIM(category)) = 'other' OR LOWER(TRIM(category)) NOT IN ({placeholders}))")
        params.extend(category_aliases)
    elif category_aliases:
        if len(category_aliases) == 1:
            clauses.append("LOWER(TRIM(category)) = ?")
            params.append(category_aliases[0])
        else:
            placeholders = ", ".join("?" for _ in category_aliases)
            clauses.append(f"LOWER(TRIM(category)) IN ({placeholders})")
            params.extend(category_aliases)

    if start_date:
        clauses.append("date >= ?")
        params.append(start_date)

    if end_date:
        clauses.append("date <= ?")
        params.append(end_date)

    if exact_date:
        clauses.append("date = ?")
        params.append(exact_date)

    clean_search = (search or "").strip().lower()
    if clean_search:
        escaped = clean_search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like_pattern = f"%{escaped}%"
        clauses.append(
            "("
            "LOWER(COALESCE(title, '')) LIKE ? ESCAPE '\\' "
            "OR LOWER(COALESCE(description, '')) LIKE ? ESCAPE '\\' "
            "OR LOWER(category) LIKE ? ESCAPE '\\' "
            "OR LOWER(COALESCE(payment_method, '')) LIKE ? ESCAPE '\\'"
            ")"
        )
        params.extend([like_pattern, like_pattern, like_pattern, like_pattern])

    return " AND ".join(clauses), params


def get_recent_expenses_by_user(
    user_id: int,
    limit: int = 5,
    offset: int = 0,
    category: Optional[str] = None,
    sort: str = "newest",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
    exact_date: Optional[str] = None,
) -> List[sqlite3.Row]:
    """Return filtered expense rows for a user ordered cleanly with LIMIT/OFFSET pagination."""
    safe_limit = max(1, min(int(limit), 100))
    safe_offset = max(0, int(offset))
    order_by = EXPENSE_SORT_CLAUSES.get((sort or "newest").strip().lower(), EXPENSE_SORT_CLAUSES["newest"])
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
    )

    with db_session() as conn:
        return conn.execute(
            f"""
            SELECT id, title, amount, category, date, description, payment_method, receipt_filename, created_at, updated_at
            FROM expenses
            WHERE {where_sql}
            ORDER BY {order_by}
            LIMIT ? OFFSET ?
            """,
            (*params, safe_limit, safe_offset),
        ).fetchall()


def count_expenses_by_user(
    user_id: int,
    category: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
    exact_date: Optional[str] = None,
) -> int:
    """Return total count of matching filtered expense rows for pagination metadata."""
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
        search=search,
        exact_date=exact_date,
    )
    with db_session() as conn:
        row = conn.execute(
            f"SELECT COUNT(*) AS total_count FROM expenses WHERE {where_sql}",
            params,
        ).fetchone()
        return int(row["total_count"]) if row else 0


def get_user_expense_summary(
    user_id: int,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
) -> Dict[str, Any]:
    """Return total spent, expense count, and dominant expense category for a user in one query pass."""
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
    )

    with db_session() as conn:
        rows = conn.execute(
            f"""
            SELECT category, COUNT(*) AS cnt, COALESCE(SUM(amount), 0.0) AS total
            FROM expenses
            WHERE {where_sql}
            GROUP BY category
            ORDER BY total DESC, category ASC
            """,
            params,
        ).fetchall()

        if not rows:
            return {
                "expense_count": 0,
                "total_spent": 0.0,
                "top_category_name": None,
                "top_category_amount": 0.0,
            }

        expense_count = sum(int(r["cnt"]) for r in rows)
        total_spent = sum(float(r["total"]) for r in rows)
        top_row = rows[0]
        return {
            "expense_count": expense_count,
            "total_spent": total_spent,
            "top_category_name": top_row["category"],
            "top_category_amount": float(top_row["total"]),
        }


def get_user_category_breakdown(
    user_id: int,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
) -> List[sqlite3.Row]:
    """Return per-category expense counts and totals for a user ordered by total descending."""
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
    )

    with db_session() as conn:
        return conn.execute(
            f"""
            SELECT category, COUNT(*) AS count, COALESCE(SUM(amount), 0.0) AS total
            FROM expenses
            WHERE {where_sql}
            GROUP BY category
            ORDER BY total DESC, category ASC
            """,
            params,
        ).fetchall()


def get_user_spending_timeline(
    user_id: int,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    limit: int = 60,
    category: Optional[str] = None,
) -> List[sqlite3.Row]:
    """Return chronological daily spending aggregates for a user."""
    safe_limit = max(1, min(int(limit), 180))
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
    )

    with db_session() as conn:
        rows = conn.execute(
            f"""
            SELECT date, COUNT(*) AS count, COALESCE(SUM(amount), 0.0) AS total
            FROM expenses
            WHERE {where_sql}
            GROUP BY date
            ORDER BY date DESC
            LIMIT ?
            """,
            (*params, safe_limit),
        ).fetchall()
        return list(reversed(rows))


def get_user_weekly_spending_timeline(
    user_id: int,
    weeks: int = 8,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
) -> List[sqlite3.Row]:
    """Return chronological Monday-anchored weekly spending aggregates for a user."""
    safe_weeks = max(1, min(int(weeks), 26))
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
    )

    with db_session() as conn:
        rows = conn.execute(
            f"""
            SELECT
                DATE(date, 'weekday 0', '-6 days') AS week_start,
                COALESCE(SUM(amount), 0.0) AS expense_total,
                COUNT(*) AS expense_count
            FROM expenses
            WHERE {where_sql}
            GROUP BY DATE(date, 'weekday 0', '-6 days')
            ORDER BY week_start DESC
            LIMIT ?
            """,
            (*params, safe_weeks),
        ).fetchall()
        return list(reversed(rows))


def get_user_monthly_spending_timeline(
    user_id: int,
    months: int = 6,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
) -> List[sqlite3.Row]:
    """Return chronological monthly expense aggregates for trend visualizations."""
    safe_months = max(1, min(int(months), 24))
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
    )

    with db_session() as conn:
        rows = conn.execute(
            f"""
            SELECT
                SUBSTR(date, 1, 7) AS month,
                COALESCE(SUM(amount), 0.0) AS expense_total,
                COUNT(*) AS expense_count
            FROM expenses
            WHERE {where_sql}
            GROUP BY SUBSTR(date, 1, 7)
            ORDER BY month DESC
            LIMIT ?
            """,
            (*params, safe_months),
        ).fetchall()
        return list(reversed(rows))


def get_user_daily_category_activity(
    user_id: int,
    start_date: str,
    end_date: str,
) -> list[sqlite3.Row]:
    """Return daily expense totals grouped by date and category for user_id across [start_date, end_date]."""
    where_sql, params = _build_expense_filters(
        user_id,
        start_date=start_date,
        end_date=end_date,
    )
    with db_session() as conn:
        return conn.execute(
            f"""
            SELECT date, category, SUM(amount) AS total
            FROM expenses
            WHERE {where_sql}
            GROUP BY date, category
            ORDER BY date ASC, total DESC
            """,
            params,
        ).fetchall()


def get_user_largest_expense(
    user_id: int,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
) -> Optional[sqlite3.Row]:
    """Return the highest single expense row for a user within optional date bounds."""
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
    )
    with db_session() as conn:
        return conn.execute(
            f"""
            SELECT id, title, amount, category, date, description
            FROM expenses
            WHERE {where_sql}
            ORDER BY amount DESC, id DESC
            LIMIT 1
            """,
            params,
        ).fetchone()


def get_expense_by_id(expense_id: int, user_id: int) -> Optional[sqlite3.Row]:
    """Return a single expense row owned by user_id, or None."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, user_id, title, amount, category, date, description, payment_method, receipt_filename, created_at, updated_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()


def create_expense(
    user_id: int,
    amount: float,
    category: str,
    iso_date: str,
    description: str,
    title: Optional[str] = None,
    payment_method: Optional[str] = None,
) -> sqlite3.Row:
    """Insert a new expense record atomically for user_id and return the created row."""
    clean_category = category.strip()
    clean_description = (description or "").strip()
    clean_title = (title or "").strip() or generate_default_expense_title(clean_description, clean_category)
    clean_payment = (payment_method or "").strip() or None

    with db_transaction() as conn:
        cursor = conn.execute(
            """
            INSERT INTO expenses (user_id, title, amount, category, date, description, payment_method)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, clean_title, float(amount), clean_category, iso_date, clean_description, clean_payment),
        )
        expense_id = cursor.lastrowid
        return conn.execute(
            """
            SELECT id, user_id, title, amount, category, date, description, payment_method, receipt_filename, created_at, updated_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()


def update_expense(
    expense_id: int,
    user_id: int,
    amount: float,
    category: str,
    iso_date: str,
    description: str,
    title: Optional[str] = None,
    payment_method: Optional[str] = None,
) -> Optional[sqlite3.Row]:
    """Update an existing expense atomically for user_id and return the updated row, or None."""
    clean_category = category.strip()
    clean_description = (description or "").strip()
    clean_title = (title or "").strip() or generate_default_expense_title(clean_description, clean_category)
    clean_payment = (payment_method or "").strip() or None

    with db_transaction() as conn:
        cursor = conn.execute(
            """
            UPDATE expenses
            SET title = ?, amount = ?, category = ?, date = ?, description = ?, payment_method = ?,
                updated_at = datetime('now')
            WHERE id = ? AND user_id = ?
            """,
            (clean_title, float(amount), clean_category, iso_date, clean_description, clean_payment, expense_id, user_id),
        )
        if cursor.rowcount == 0:
            return None
        return conn.execute(
            """
            SELECT id, user_id, title, amount, category, date, description, payment_method, receipt_filename, created_at, updated_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()


def delete_expense(expense_id: int, user_id: int) -> bool:
    """Delete an expense owned by user_id atomically and return True if deleted."""
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            DELETE FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        )
        return cursor.rowcount > 0


def update_expense_receipt(
    expense_id: int,
    user_id: int,
    receipt_filename: Optional[str],
) -> Optional[sqlite3.Row]:
    """Persist or clear receipt_filename on an expense owned by user_id and return the updated row."""
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            UPDATE expenses
            SET receipt_filename = ?, updated_at = datetime('now')
            WHERE id = ? AND user_id = ?
            """,
            (receipt_filename, expense_id, user_id),
        )
        if cursor.rowcount == 0:
            return None
        return conn.execute(
            """
            SELECT id, user_id, title, amount, category, date, description, payment_method, receipt_filename, created_at, updated_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()


# ------------------------------------------------------------------ #
# Budget Queries                                                      #
# ------------------------------------------------------------------ #


def get_budgets_by_user_month(user_id: int, month_key: str) -> List[sqlite3.Row]:
    """Return all budgets for user_id and YYYY-MM ordered with overall budget first."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE user_id = ? AND month = ?
            ORDER BY CASE WHEN category = '__total__' THEN 0 ELSE 1 END, LOWER(category) ASC
            """,
            (user_id, month_key),
        ).fetchall()


def get_budget_by_id(budget_id: int, user_id: int) -> Optional[sqlite3.Row]:
    """Return a single budget row owned by user_id, or None."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        ).fetchone()


def upsert_budget(user_id: int, category: str, month_key: str, amount_limit: float) -> sqlite3.Row:
    """Create or update a monthly budget row atomically, matching category case-insensitively."""
    clean_cat = category.strip()
    with db_transaction(immediate=True) as conn:
        existing = conn.execute(
            """
            SELECT id
            FROM budgets
            WHERE user_id = ? AND month = ? AND LOWER(category) = LOWER(?)
            LIMIT 1
            """,
            (user_id, month_key, clean_cat),
        ).fetchone()

        if existing is not None:
            conn.execute(
                """
                UPDATE budgets
                SET category = ?, amount_limit = ?, updated_at = datetime('now')
                WHERE id = ? AND user_id = ?
                """,
                (clean_cat, float(amount_limit), existing["id"], user_id),
            )
            budget_id = existing["id"]
        else:
            cursor = conn.execute(
                """
                INSERT INTO budgets (user_id, category, month, amount_limit)
                VALUES (?, ?, ?, ?)
                """,
                (user_id, clean_cat, month_key, float(amount_limit)),
            )
            budget_id = cursor.lastrowid

        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        ).fetchone()


def update_budget_by_id(
    budget_id: int,
    user_id: int,
    category: str,
    month_key: str,
    amount_limit: float,
) -> Optional[sqlite3.Row]:
    """Update an existing budget atomically, replacing a conflicting duplicate if needed."""
    clean_cat = category.strip()
    with db_transaction(immediate=True) as conn:
        target = conn.execute(
            "SELECT id FROM budgets WHERE id = ? AND user_id = ?",
            (budget_id, user_id),
        ).fetchone()
        if target is None:
            return None

        conflict = conn.execute(
            """
            SELECT id
            FROM budgets
            WHERE user_id = ? AND month = ? AND LOWER(category) = LOWER(?) AND id != ?
            LIMIT 1
            """,
            (user_id, month_key, clean_cat, budget_id),
        ).fetchone()
        if conflict is not None:
            conn.execute("DELETE FROM budgets WHERE id = ? AND user_id = ?", (conflict["id"], user_id))

        cursor = conn.execute(
            """
            UPDATE budgets
            SET category = ?, month = ?, amount_limit = ?, updated_at = datetime('now')
            WHERE id = ? AND user_id = ?
            """,
            (clean_cat, month_key, float(amount_limit), budget_id, user_id),
        )
        if cursor.rowcount == 0:
            return None
        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        ).fetchone()


def delete_budget(budget_id: int, user_id: int) -> bool:
    """Delete a budget owned by user_id and return True if removed."""
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            DELETE FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        )
        return cursor.rowcount > 0


# ------------------------------------------------------------------ #
# Recurring Expenses Queries & Occurrence Scheduler                   #
# ------------------------------------------------------------------ #


def advance_recurring_date(current_iso: str, frequency: str, anchor_day: Optional[int] = None) -> str:
    """Return the next ISO YYYY-MM-DD occurrence strictly after current_iso for daily/weekly/monthly/yearly."""
    import calendar

    cur_d = datetime.strptime(current_iso, "%Y-%m-%d").date()
    freq = (frequency or "monthly").strip().lower()

    if freq == "daily":
        return (cur_d + timedelta(days=1)).isoformat()

    if freq == "weekly":
        return (cur_d + timedelta(days=7)).isoformat()

    if freq == "monthly":
        next_year = cur_d.year + (1 if cur_d.month == 12 else 0)
        next_month = 1 if cur_d.month == 12 else cur_d.month + 1
        target_day = anchor_day if anchor_day else cur_d.day
        max_day = calendar.monthrange(next_year, next_month)[1]
        return date(next_year, next_month, min(target_day, max_day)).isoformat()

    if freq == "yearly":
        next_year = cur_d.year + 1
        max_day = calendar.monthrange(next_year, cur_d.month)[1]
        return date(next_year, cur_d.month, min(cur_d.day, max_day)).isoformat()

    raise ValueError("Unsupported recurring frequency.")


def process_due_recurring_expenses(user_id: int, as_of_date: Optional[date] = None) -> List[Dict[str, Any]]:
    """Materialize ungenerated due recurring occurrences up to as_of_date atomically without duplication."""
    ref_iso = (as_of_date or date.today()).isoformat()
    posted: List[Dict[str, Any]] = []

    with db_session() as read_conn:
        due_check = read_conn.execute(
            """
            SELECT 1
            FROM recurring_expenses
            WHERE user_id = ? AND is_paused = 0 AND next_run_date <= ?
            LIMIT 1
            """,
            (user_id, ref_iso),
        ).fetchone()
    if due_check is None:
        return posted

    with db_transaction(immediate=True) as conn:
        due_rules = conn.execute(
            """
            SELECT id, user_id, amount, category, description, frequency, start_date, next_run_date, last_generated_date
            FROM recurring_expenses
            WHERE user_id = ? AND is_paused = 0 AND next_run_date <= ?
            ORDER BY next_run_date ASC, id ASC
            """,
            (user_id, ref_iso),
        ).fetchall()

        if not due_rules:
            return posted

        for rule in due_rules:
            if str(rule["category"] or "").strip().lower() == "income":
                continue

            try:
                anchor_day = datetime.strptime(rule["start_date"], "%Y-%m-%d").day
            except ValueError:
                anchor_day = None

            occ_iso = rule["next_run_date"]
            last_gen = rule["last_generated_date"]
            steps = 0

            while occ_iso <= ref_iso and steps < 366:
                rule_title = generate_default_expense_title(rule["description"], rule["category"])
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO expenses (
                        user_id, title, amount, category, date, description, recurring_id, recurring_occurrence_date
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        rule_title,
                        float(rule["amount"]),
                        rule["category"],
                        occ_iso,
                        rule["description"],
                        int(rule["id"]),
                        occ_iso,
                    ),
                )
                if cur.rowcount > 0:
                    posted.append(
                        {
                            "recurring_id": int(rule["id"]),
                            "title": rule_title,
                            "date": occ_iso,
                            "amount": float(rule["amount"]),
                            "category": rule["category"],
                            "description": rule["description"],
                        }
                    )
                last_gen = occ_iso if (last_gen is None or occ_iso > last_gen) else last_gen
                occ_iso = advance_recurring_date(occ_iso, rule["frequency"], anchor_day=anchor_day)
                steps += 1

            conn.execute(
                """
                UPDATE recurring_expenses
                SET next_run_date = ?, last_generated_date = ?, updated_at = datetime('now')
                WHERE id = ? AND user_id = ?
                """,
                (occ_iso, last_gen, int(rule["id"]), user_id),
            )

        return posted


def get_recurring_expenses_by_user(user_id: int) -> List[sqlite3.Row]:
    """Return all recurring rules for user_id along with their generated transaction count."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT r.id, r.user_id, r.amount, r.category, r.description, r.frequency,
                   r.start_date, r.next_run_date, r.last_generated_date, r.is_paused,
                   r.created_at, r.updated_at,
                   COUNT(e.id) AS generated_count
            FROM recurring_expenses r
            LEFT JOIN expenses e ON e.recurring_id = r.id AND e.user_id = r.user_id
            WHERE r.user_id = ?
            GROUP BY r.id
            ORDER BY r.is_paused ASC, r.next_run_date ASC, r.id DESC
            """,
            (user_id,),
        ).fetchall()


def get_recurring_expense_by_id(rule_id: int, user_id: int) -> Optional[sqlite3.Row]:
    """Return a single recurring rule owned by user_id, or None."""
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, user_id, amount, category, description, frequency,
                   start_date, next_run_date, last_generated_date, is_paused,
                   created_at, updated_at
            FROM recurring_expenses
            WHERE id = ? AND user_id = ?
            """,
            (rule_id, user_id),
        ).fetchone()


def get_recurring_expense_history(rule_id: int, user_id: int, limit: int = 25) -> List[sqlite3.Row]:
    """Return transactions generated by a specific recurring rule for user_id."""
    safe_limit = max(1, min(int(limit), 100))
    with db_session() as conn:
        return conn.execute(
            """
            SELECT id, title, amount, category, date, description, payment_method, receipt_filename, created_at, updated_at
            FROM expenses
            WHERE user_id = ? AND recurring_id = ?
            ORDER BY date DESC, id DESC
            LIMIT ?
            """,
            (user_id, rule_id, safe_limit),
        ).fetchall()


def create_recurring_expense(
    user_id: int,
    amount: float,
    category: str,
    description: str,
    frequency: str,
    start_date: str,
) -> sqlite3.Row:
    """Create a recurring expense schedule atomically and return the inserted row."""
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            INSERT INTO recurring_expenses (
                user_id, amount, category, description, frequency, start_date, next_run_date, is_paused
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (
                user_id,
                float(amount),
                category.strip(),
                description.strip(),
                frequency.strip().lower(),
                start_date,
                start_date,
            ),
        )
        rule_id = cursor.lastrowid
        return conn.execute(
            """
            SELECT id, user_id, amount, category, description, frequency,
                   start_date, next_run_date, last_generated_date, is_paused,
                   created_at, updated_at
            FROM recurring_expenses
            WHERE id = ? AND user_id = ?
            """,
            (rule_id, user_id),
        ).fetchone()


def update_recurring_expense(
    rule_id: int,
    user_id: int,
    amount: float,
    category: str,
    description: str,
    frequency: str,
    next_run_date: str,
    is_paused: bool,
) -> Optional[sqlite3.Row]:
    """Update a recurring expense schedule owned by user_id atomically and return updated row."""
    with db_transaction() as conn:
        cursor = conn.execute(
            """
            UPDATE recurring_expenses
            SET amount = ?, category = ?, description = ?, frequency = ?,
                next_run_date = ?, is_paused = ?, updated_at = datetime('now')
            WHERE id = ? AND user_id = ?
            """,
            (
                float(amount),
                category.strip(),
                description.strip(),
                frequency.strip().lower(),
                next_run_date,
                1 if is_paused else 0,
                rule_id,
                user_id,
            ),
        )
        if cursor.rowcount == 0:
            return None
        return conn.execute(
            """
            SELECT id, user_id, amount, category, description, frequency,
                   start_date, next_run_date, last_generated_date, is_paused,
                   created_at, updated_at
            FROM recurring_expenses
            WHERE id = ? AND user_id = ?
            """,
            (rule_id, user_id),
        ).fetchone()


def delete_recurring_expense(rule_id: int, user_id: int) -> bool:
    """Delete a recurring rule atomically while preserving any already-generated transactions."""
    with db_transaction(immediate=True) as conn:
        conn.execute(
            """
            UPDATE expenses
            SET recurring_id = NULL, recurring_occurrence_date = NULL
            WHERE user_id = ? AND recurring_id = ?
            """,
            (user_id, rule_id),
        )
        cursor = conn.execute(
            """
            DELETE FROM recurring_expenses
            WHERE id = ? AND user_id = ?
            """,
            (rule_id, user_id),
        )
        return cursor.rowcount > 0
