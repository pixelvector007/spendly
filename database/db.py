import calendar
import os
import sqlite3
from datetime import date, datetime, timedelta
from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "spendly.db")


# ------------------------------------------------------------------ #
# Connection                                                          #
# ------------------------------------------------------------------ #

def get_db():
    """Return a SQLite connection with Row factory and foreign keys enabled."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


# ------------------------------------------------------------------ #
# Schema & Seeding                                                    #
# ------------------------------------------------------------------ #

def init_db():
    """Create database tables idempotently using CREATE TABLE IF NOT EXISTS."""
    conn = get_db()
    try:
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
                amount REAL NOT NULL,
                category TEXT NOT NULL,
                date TEXT NOT NULL,
                description TEXT,
                receipt_filename TEXT DEFAULT NULL,
                recurring_id INTEGER DEFAULT NULL,
                recurring_occurrence_date TEXT DEFAULT NULL,
                created_at TEXT DEFAULT (datetime('now')),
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
        user_cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "profile_picture" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN profile_picture TEXT DEFAULT NULL")
        if "theme_preference" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN theme_preference TEXT NOT NULL DEFAULT 'system'")

        exp_cols = {row["name"] for row in conn.execute("PRAGMA table_info(expenses)").fetchall()}
        if "receipt_filename" not in exp_cols:
            conn.execute("ALTER TABLE expenses ADD COLUMN receipt_filename TEXT DEFAULT NULL")
        if "recurring_id" not in exp_cols:
            conn.execute("ALTER TABLE expenses ADD COLUMN recurring_id INTEGER DEFAULT NULL")
        if "recurring_occurrence_date" not in exp_cols:
            conn.execute("ALTER TABLE expenses ADD COLUMN recurring_occurrence_date TEXT DEFAULT NULL")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_recurring_occ
            ON expenses (user_id, recurring_id, recurring_occurrence_date)
            WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL
            """
        )
        conn.commit()
    finally:
        conn.close()


def seed_db():
    """Insert demo user and 8 sample expenses if users table is empty."""
    conn = get_db()
    try:
        existing_user = conn.execute("SELECT 1 FROM users LIMIT 1").fetchone()
        if existing_user is not None:
            return

        cursor = conn.execute(
            """
            INSERT INTO users (name, email, password_hash)
            VALUES (?, ?, ?)
            """,
            ("Demo User", "demo@spendly.com", generate_password_hash("demo123")),
        )
        user_id = cursor.lastrowid

        today = date.today()
        sample_expenses = [
            (user_id, 320.0, "Food", today.replace(day=1).isoformat(), "Breakfast and filter coffee"),
            (user_id, 450.0, "Transport", today.replace(day=4).isoformat(), "Metro card recharge"),
            (user_id, 1899.0, "Bills", today.replace(day=7).isoformat(), "Electricity and broadband bill"),
            (user_id, 650.0, "Health", today.replace(day=10).isoformat(), "Pharmacy and vitamins"),
            (user_id, 540.0, "Entertainment", today.replace(day=14).isoformat(), "Weekend movie tickets"),
            (user_id, 2150.0, "Shopping", today.replace(day=17).isoformat(), "Casual shirt and essentials"),
            (user_id, 280.0, "Other", today.replace(day=21).isoformat(), "Courier and stationery"),
            (user_id, 780.0, "Food", today.replace(day=25).isoformat(), "Weekly groceries"),
        ]

        conn.executemany(
            """
            INSERT INTO expenses (user_id, amount, category, date, description)
            VALUES (?, ?, ?, ?, ?)
            """,
            sample_expenses,
        )
        conn.commit()
    finally:
        conn.close()


# ------------------------------------------------------------------ #
# User Queries                                                        #
# ------------------------------------------------------------------ #

def get_user_by_email(email):
    """Return the user row matching a normalized email address, or None."""
    normalized_email = email.strip().lower()
    conn = get_db()
    try:
        return conn.execute(
            """
            SELECT id, name, email, password_hash, profile_picture, theme_preference, created_at
            FROM users
            WHERE LOWER(email) = ?
            """,
            (normalized_email,),
        ).fetchone()
    finally:
        conn.close()


def get_user_by_id(user_id):
    """Return non-secret user fields for a given user ID, or None."""
    conn = get_db()
    try:
        return conn.execute(
            """
            SELECT id, name, email, profile_picture, theme_preference, created_at
            FROM users
            WHERE id = ?
            """,
            (user_id,),
        ).fetchone()
    finally:
        conn.close()


def create_user(name, email, password_hash):
    """Insert a new user record and return the created user ID."""
    clean_name = name.strip()
    normalized_email = email.strip().lower()
    conn = get_db()
    try:
        cursor = conn.execute(
            """
            INSERT INTO users (name, email, password_hash)
            VALUES (?, ?, ?)
            """,
            (clean_name, normalized_email, password_hash),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def update_user_profile(user_id, name, email):
    """Update a user's display name and normalized email address."""
    clean_name = name.strip()
    normalized_email = email.strip().lower()
    conn = get_db()
    try:
        conn.execute(
            """
            UPDATE users
            SET name = ?, email = ?
            WHERE id = ?
            """,
            (clean_name, normalized_email, user_id),
        )
        conn.commit()
    finally:
        conn.close()


def update_user_profile_picture(user_id, profile_picture):
    """Persist or clear the profile picture reference on a user record."""
    conn = get_db()
    try:
        conn.execute(
            """
            UPDATE users
            SET profile_picture = ?
            WHERE id = ?
            """,
            (profile_picture, user_id),
        )
        conn.commit()
    finally:
        conn.close()


def update_user_theme_preference(user_id, theme_preference):
    """Persist the user's selected color theme preference (light, dark, or system)."""
    conn = get_db()
    try:
        conn.execute(
            """
            UPDATE users
            SET theme_preference = ?
            WHERE id = ?
            """,
            (theme_preference, user_id),
        )
        conn.commit()
    finally:
        conn.close()


# ------------------------------------------------------------------ #
# Expense Queries (Profile)                                           #
# ------------------------------------------------------------------ #

EXPENSE_SORT_CLAUSES = {
    "newest": "date DESC, id DESC",
    "amount-desc": "amount DESC, id DESC",
    "amount-asc": "amount ASC, id DESC",
}


def _build_expense_filters(
    user_id,
    category=None,
    start_date=None,
    end_date=None,
    exclude_income=False,
    search=None,
    exact_date=None,
):
    """Build a parameterized SQL WHERE clause and parameter list for expenses."""
    clauses = ["user_id = ?"]
    params = [user_id]

    clean_category = (category or "").strip().lower()
    if clean_category and clean_category != "all":
        clauses.append("LOWER(category) = ?")
        params.append(clean_category)

    if exclude_income:
        clauses.append("LOWER(TRIM(category)) != 'income'")
        clauses.append("amount > 0")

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
            "(LOWER(COALESCE(description, '')) LIKE ? ESCAPE '\\' OR LOWER(category) LIKE ? ESCAPE '\\')"
        )
        params.extend([like_pattern, like_pattern])

    return " AND ".join(clauses), params


def get_recent_expenses_by_user(
    user_id,
    limit=5,
    category=None,
    sort="newest",
    start_date=None,
    end_date=None,
    search=None,
    exact_date=None,
):
    """Return recent expense rows for a user with optional category, date-range, search, exact date, and sort filters."""
    safe_limit = max(1, min(int(limit), 100))
    order_by = EXPENSE_SORT_CLAUSES.get((sort or "newest").strip().lower(), EXPENSE_SORT_CLAUSES["newest"])
    where_sql, params = _build_expense_filters(
        user_id,
        category=category,
        start_date=start_date,
        end_date=end_date,
        exclude_income=False,
        search=search,
        exact_date=exact_date,
    )

    conn = get_db()
    try:
        return conn.execute(
            f"""
            SELECT id, amount, category, date, description, receipt_filename, created_at
            FROM expenses
            WHERE {where_sql}
            ORDER BY {order_by}
            LIMIT ?
            """,
            (*params, safe_limit),
        ).fetchall()
    finally:
        conn.close()


def get_user_expense_summary(user_id, start_date=None, end_date=None):
    """Return total spent, transaction count, and dominant expense category for a user."""
    where_sql, params = _build_expense_filters(
        user_id,
        start_date=start_date,
        end_date=end_date,
        exclude_income=True,
    )

    conn = get_db()
    try:
        totals_row = conn.execute(
            f"""
            SELECT COUNT(*) AS expense_count, COALESCE(SUM(amount), 0.0) AS total_spent
            FROM expenses
            WHERE {where_sql}
            """,
            params,
        ).fetchone()

        top_row = conn.execute(
            f"""
            SELECT category, COALESCE(SUM(amount), 0.0) AS total
            FROM expenses
            WHERE {where_sql}
            GROUP BY category
            ORDER BY total DESC, category ASC
            LIMIT 1
            """,
            params,
        ).fetchone()

        return {
            "expense_count": int(totals_row["expense_count"]) if totals_row else 0,
            "total_spent": float(totals_row["total_spent"]) if totals_row else 0.0,
            "top_category_name": top_row["category"] if top_row else None,
            "top_category_amount": float(top_row["total"]) if top_row else 0.0,
        }
    finally:
        conn.close()


def get_user_category_breakdown(user_id, start_date=None, end_date=None):
    """Return per-category expense counts and totals for a user ordered by total descending."""
    where_sql, params = _build_expense_filters(
        user_id,
        start_date=start_date,
        end_date=end_date,
        exclude_income=True,
    )

    conn = get_db()
    try:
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
    finally:
        conn.close()


def get_user_spending_timeline(user_id, start_date=None, end_date=None, limit=60):
    """Return chronological daily spending aggregates for a user, excluding income."""
    safe_limit = max(1, min(int(limit), 180))
    where_sql, params = _build_expense_filters(
        user_id,
        start_date=start_date,
        end_date=end_date,
        exclude_income=True,
    )

    conn = get_db()
    try:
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
    finally:
        conn.close()


def get_user_largest_expense(user_id, start_date=None, end_date=None):
    """Return the highest single non-income expense row for a user within optional date bounds."""
    where_sql, params = _build_expense_filters(
        user_id,
        start_date=start_date,
        end_date=end_date,
        exclude_income=True,
    )
    conn = get_db()
    try:
        return conn.execute(
            f"""
            SELECT id, amount, category, date, description
            FROM expenses
            WHERE {where_sql}
            ORDER BY amount DESC, id DESC
            LIMIT 1
            """,
            params,
        ).fetchone()
    finally:
        conn.close()


def get_expense_by_id(expense_id, user_id):
    """Return a single expense row owned by user_id, or None."""
    conn = get_db()
    try:
        return conn.execute(
            """
            SELECT id, user_id, amount, category, date, description, receipt_filename, created_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()
    finally:
        conn.close()


def create_expense(user_id, amount, category, iso_date, description):
    """Insert a new expense record for user_id and return the created row."""
    conn = get_db()
    try:
        cursor = conn.execute(
            """
            INSERT INTO expenses (user_id, amount, category, date, description)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, float(amount), category.strip(), iso_date, (description or "").strip()),
        )
        conn.commit()
        expense_id = cursor.lastrowid
        return conn.execute(
            """
            SELECT id, user_id, amount, category, date, description, receipt_filename, created_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()
    finally:
        conn.close()


def update_expense(expense_id, user_id, amount, category, iso_date, description):
    """Update an existing expense owned by user_id and return the updated row, or None."""
    conn = get_db()
    try:
        cursor = conn.execute(
            """
            UPDATE expenses
            SET amount = ?, category = ?, date = ?, description = ?
            WHERE id = ? AND user_id = ?
            """,
            (float(amount), category.strip(), iso_date, (description or "").strip(), expense_id, user_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
        return conn.execute(
            """
            SELECT id, user_id, amount, category, date, description, receipt_filename, created_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()
    finally:
        conn.close()


def delete_expense(expense_id, user_id):
    """Delete an expense owned by user_id and return True if deleted."""
    conn = get_db()
    try:
        cursor = conn.execute(
            """
            DELETE FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        )
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


def update_expense_receipt(expense_id, user_id, receipt_filename):
    """Persist or clear receipt_filename on an expense owned by user_id and return the updated row."""
    conn = get_db()
    try:
        cursor = conn.execute(
            """
            UPDATE expenses
            SET receipt_filename = ?
            WHERE id = ? AND user_id = ?
            """,
            (receipt_filename, expense_id, user_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
        return conn.execute(
            """
            SELECT id, user_id, amount, category, date, description, receipt_filename, created_at
            FROM expenses
            WHERE id = ? AND user_id = ?
            """,
            (expense_id, user_id),
        ).fetchone()
    finally:
        conn.close()


# ------------------------------------------------------------------ #
# Budget Queries                                                      #
# ------------------------------------------------------------------ #

def get_budgets_by_user_month(user_id, month_key):
    """Return all budgets for user_id and YYYY-MM ordered with overall budget first."""
    conn = get_db()
    try:
        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE user_id = ? AND month = ?
            ORDER BY CASE WHEN category = '__total__' THEN 0 ELSE 1 END, LOWER(category) ASC
            """,
            (user_id, month_key),
        ).fetchall()
    finally:
        conn.close()


def get_budget_by_id(budget_id, user_id):
    """Return a single budget row owned by user_id, or None."""
    conn = get_db()
    try:
        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        ).fetchone()
    finally:
        conn.close()


def upsert_budget(user_id, category, month_key, amount_limit):
    """Create or update a monthly budget row for user_id matching case-insensitively."""
    clean_cat = category.strip()
    conn = get_db()
    try:
        existing = conn.execute(
            """
            SELECT id, category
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

        conn.commit()
        return conn.execute(
            """
            SELECT id, user_id, category, month, amount_limit, created_at, updated_at
            FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        ).fetchone()
    finally:
        conn.close()


def update_budget_by_id(budget_id, user_id, category, month_key, amount_limit):
    """Update an existing budget owned by user_id, replacing conflicting duplicate if needed."""
    clean_cat = category.strip()
    conn = get_db()
    try:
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
        conn.commit()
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
    finally:
        conn.close()


def delete_budget(budget_id, user_id):
    """Delete a budget owned by user_id and return True if removed."""
    conn = get_db()
    try:
        cursor = conn.execute(
            """
            DELETE FROM budgets
            WHERE id = ? AND user_id = ?
            """,
            (budget_id, user_id),
        )
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


# ------------------------------------------------------------------ #
# Recurring Expenses Queries & Occurrence Scheduler                   #
# ------------------------------------------------------------------ #


def advance_recurring_date(current_iso, frequency, anchor_day=None):
    """Return the next ISO YYYY-MM-DD occurrence strictly after current_iso for daily/weekly/monthly/yearly."""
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


def process_due_recurring_expenses(user_id, as_of_date=None):
    """Materialize all ungenerated due recurring occurrences up to as_of_date without duplication."""
    ref_iso = (as_of_date or date.today()).isoformat()
    conn = get_db()
    posted = []
    try:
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
            try:
                anchor_day = datetime.strptime(rule["start_date"], "%Y-%m-%d").day
            except ValueError:
                anchor_day = None

            occ_iso = rule["next_run_date"]
            last_gen = rule["last_generated_date"]
            steps = 0

            while occ_iso <= ref_iso and steps < 366:
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO expenses (
                        user_id, amount, category, date, description, recurring_id, recurring_occurrence_date
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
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

        conn.commit()
        return posted
    finally:
        conn.close()


def get_recurring_expenses_by_user(user_id):
    """Return all recurring rules for user_id along with their generated transaction count."""
    conn = get_db()
    try:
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
    finally:
        conn.close()


def get_recurring_expense_by_id(rule_id, user_id):
    """Return a single recurring rule owned by user_id, or None."""
    conn = get_db()
    try:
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
    finally:
        conn.close()


def get_recurring_expense_history(rule_id, user_id, limit=25):
    """Return transactions generated by a specific recurring rule for user_id."""
    safe_limit = max(1, min(int(limit), 100))
    conn = get_db()
    try:
        return conn.execute(
            """
            SELECT id, amount, category, date, description, receipt_filename, created_at
            FROM expenses
            WHERE user_id = ? AND recurring_id = ?
            ORDER BY date DESC, id DESC
            LIMIT ?
            """,
            (user_id, rule_id, safe_limit),
        ).fetchall()
    finally:
        conn.close()


def create_recurring_expense(user_id, amount, category, description, frequency, start_date):
    """Create a recurring expense schedule and return the inserted row."""
    conn = get_db()
    try:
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
        conn.commit()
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
    finally:
        conn.close()


def update_recurring_expense(rule_id, user_id, amount, category, description, frequency, next_run_date, is_paused):
    """Update a recurring expense schedule owned by user_id and return updated row."""
    conn = get_db()
    try:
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
        conn.commit()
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
    finally:
        conn.close()


def delete_recurring_expense(rule_id, user_id):
    """Delete a recurring rule while preserving any already-generated transactions."""
    conn = get_db()
    try:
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
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()
