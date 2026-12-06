from datetime import date, timedelta
import html as html_lib
from pathlib import Path
import sqlite3
import subprocess
import sys

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import app as app_module
from database import db as db_module


@pytest.fixture
def client(tmp_path, monkeypatch):
    """Provide a Flask test client backed by an isolated temporary SQLite database."""
    test_db = tmp_path / "test_edit_expense.db"
    monkeypatch.setattr(db_module, "DB_PATH", str(test_db))
    db_module.init_db()
    db_module.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client, str(test_db)


def _register_and_login(client, name, email, password="password123"):
    client.get("/logout")
    reg = client.post("/register", data={"name": name, "email": email, "password": password})
    assert reg.status_code in (200, 302)
    login = client.post("/login", data={"email": email, "password": password})
    assert login.status_code == 302
    return db_module.get_user_by_email(email)


def test_non_destructive_migration_preserves_legacy_expenses_and_derives_titles(tmp_path, monkeypatch):
    """init_db safely adds title, payment_method, and updated_at without dropping existing rows."""
    legacy_db = tmp_path / "legacy_spendly.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.executescript(
        """
        CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            amount REAL NOT NULL,
            category TEXT NOT NULL,
            date TEXT NOT NULL,
            description TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        );
        """
    )
    from werkzeug.security import generate_password_hash

    conn.execute(
        "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
        ("Legacy User", "legacy@spendly.com", generate_password_hash("password123")),
    )
    today_iso = date.today().isoformat()
    conn.execute(
        "INSERT INTO expenses (user_id, amount, category, date, description) VALUES (?, ?, ?, ?, ?)",
        (1, 480.0, "Food", today_iso, "Filter coffee & masala dosa"),
    )
    conn.execute(
        "INSERT INTO expenses (user_id, amount, category, date, description) VALUES (?, ?, ?, ?, ?)",
        (1, 950.0, "Transport", today_iso, ""),
    )
    conn.commit()
    conn.close()

    monkeypatch.setattr(db_module, "DB_PATH", str(legacy_db))
    db_module.init_db()

    migrated = sqlite3.connect(str(legacy_db))
    migrated.row_factory = sqlite3.Row
    cols = {r["name"] for r in migrated.execute("PRAGMA table_info(expenses)").fetchall()}
    assert {"title", "payment_method", "updated_at"}.issubset(cols)
    rows = migrated.execute("SELECT * FROM expenses ORDER BY id ASC").fetchall()
    assert len(rows) == 2
    assert rows[0]["amount"] == 480.0
    assert rows[0]["description"] == "Filter coffee & masala dosa"
    assert rows[1]["amount"] == 950.0
    migrated.close()

    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        test_client.post("/login", data={"email": "legacy@spendly.com", "password": "password123"})
        overview = test_client.get("/api/profile/overview").get_json()
        txs = overview["transactions"]
        assert len(txs) == 2
        by_amt = {tx["amount"]: tx for tx in txs}
        assert by_amt[480.0]["title"] == "Filter coffee & masala dosa"
        assert by_amt[950.0]["title"] == "Transportation Expense"

        # Editing the migrated legacy expense updates it in-place without duplicating
        legacy_id = by_amt[950.0]["id"]
        upd = test_client.put(
            f"/api/expenses/{legacy_id}",
            json={
                "title": "Airport Metro Pass",
                "amount": 1100,
                "category": "Transportation",
                "date": today_iso,
                "description": "Monthly airport express pass",
                "payment_method": "UPI",
            },
        )
        assert upd.status_code == 200
        upd_exp = upd.get_json()["expense"]
        assert upd_exp["id"] == legacy_id
        assert upd_exp["title"] == "Airport Metro Pass"
        assert upd_exp["payment_method"] == "UPI"

        after = test_client.get("/api/profile/overview").get_json()
        assert after["summary"]["expense_count"] == 2
        assert after["summary"]["total_spent"] == 1580.0


def test_custom_title_defaults_and_search(client):
    """Custom titles persist, blank titles get sensible defaults, and search matches title/payment method."""
    test_client, _ = client
    _register_and_login(test_client, "Riya Sharma", "riya.title@spendly.com")
    today_iso = date.today().isoformat()

    # 1. Explicit custom title + payment method
    r1 = test_client.post(
        "/api/expenses",
        json={
            "title": "Dinner with Friends",
            "amount": 1450,
            "category": "Food & Dining",
            "date": today_iso,
            "description": "Thai place at Indiranagar",
            "payment_method": "UPI",
        },
    )
    assert r1.status_code == 201
    exp1 = r1.get_json()["expense"]
    assert exp1["title"] == "Dinner with Friends"
    assert exp1["description"] == "Thai place at Indiranagar"
    assert exp1["payment_method"] == "UPI"
    assert exp1["category_key"] == "food"

    # 2. Blank title with description -> sensible default from description
    r2 = test_client.post(
        "/api/expenses",
        json={
            "title": "",
            "amount": 280,
            "category": "Transportation",
            "date": today_iso,
            "description": "uber to college morning commute",
        },
    )
    assert r2.status_code == 201
    exp2 = r2.get_json()["expense"]
    assert exp2["title"] == "Uber to college morning commute"

    # 3. Blank title AND blank description -> sensible default from category
    r3 = test_client.post(
        "/api/expenses",
        json={
            "amount": 640,
            "category": "Groceries",
            "date": today_iso,
        },
    )
    assert r3.status_code == 201
    exp3 = r3.get_json()["expense"]
    assert exp3["title"] == "Groceries Expense"
    assert exp3["description"] == ""
    assert exp3["category_key"] == "groceries"

    # 4. Search matches custom title and payment method
    search_title = test_client.get("/api/profile/transactions?q=Friends").get_json()
    assert search_title["count"] == 1
    assert search_title["transactions"][0]["id"] == exp1["id"]

    search_pm = test_client.get("/api/profile/transactions?q=UPI").get_json()
    assert search_pm["count"] == 1
    assert search_pm["transactions"][0]["id"] == exp1["id"]

    # 5. Transactions SSR HTML displays custom titles, payment tag, and edit buttons
    html = test_client.get("/transactions").get_data(as_text=True)
    assert "Dinner with Friends" in html
    assert "Thai place at Indiranagar" in html
    assert "UPI" in html
    assert 'aria-label="Edit Dinner with Friends"' in html


def test_predefined_categories_auto_suggestion_and_manual_override(client):
    """All 11 predefined categories work, suggestions map accurately, and manual choices are never forced."""
    test_client, _ = client
    _register_and_login(test_client, "Aarav Jain", "aarav.cat@spendly.com")
    today_iso = date.today().isoformat()

    expected_categories = [
        "Food & Dining",
        "Transportation",
        "Shopping",
        "Entertainment",
        "Education",
        "Healthcare",
        "Bills & Utilities",
        "Groceries",
        "Travel",
        "Personal Care",
        "Other",
    ]

    dash_html = html_lib.unescape(test_client.get("/dashboard").get_data(as_text=True))
    for cat in expected_categories:
        assert f'data-category-value="{cat}"' in dash_html

    # Verify suggestion API & helper for all example titles
    suggestion_cases = [
        ("Dinner with Friends", "", "Food & Dining"),
        ("Uber to College", "", "Transportation"),
        ("New Nike Shoes", "", "Shopping"),
        ("Monthly Netflix Subscription", "", "Entertainment"),
        ("Udemy Python Course", "", "Education"),
        ("Apollo Pharmacy & Vitamins", "", "Healthcare"),
        ("Electricity and Broadband Bill", "", "Bills & Utilities"),
        ("Weekly BigBasket Groceries", "", "Groceries"),
        ("Flight to Goa", "", "Travel"),
        ("Haircut and Skincare", "", "Personal Care"),
    ]
    for title, desc, expected_cat in suggestion_cases:
        resp = test_client.get(
            "/api/expenses/suggest-category",
            query_string={"title": title, "description": desc},
        )
        assert resp.status_code == 200
        assert resp.get_json()["suggested_category"] == expected_cat

    # Manual override: creating "Dinner with Friends" under "Entertainment" must NOT be forced to "Food & Dining"
    override_create = test_client.post(
        "/api/expenses",
        json={
            "title": "Dinner with Friends",
            "amount": 1800,
            "category": "Entertainment",
            "date": today_iso,
            "description": "Standup comedy night & dinner",
        },
    )
    assert override_create.status_code == 201
    created = override_create.get_json()["expense"]
    assert created["category"] == "Entertainment"
    assert created["category_key"] == "entertainment"

    # Manual override on edit: changing "Monthly Netflix Subscription" to "Personal Care" works freely
    upd_override = test_client.put(
        f"/api/expenses/{created['id']}",
        json={
            "title": "Monthly Netflix Subscription",
            "amount": 649,
            "category": "Personal Care",
            "date": today_iso,
            "description": "Self-care weekend chill",
        },
    )
    assert upd_override.status_code == 200
    assert upd_override.get_json()["expense"]["category"] == "Personal Care"
    assert upd_override.get_json()["expense"]["category_key"] == "personal-care"


def test_edit_expense_updates_dashboard_totals_charts_budgets_recap_without_duplicates(client):
    """Editing an expense updates totals, category breakdown, card, timeline, budgets, and recap without duplicating."""
    test_client, _ = client
    _register_and_login(test_client, "Neha Verma", "neha.edit@spendly.com")
    today = date.today()
    today_iso = today.isoformat()
    yesterday_iso = (today - timedelta(days=1)).isoformat()
    month_key = today.strftime("%Y-%m")

    # Set a Groceries budget of ₹1,000
    b_resp = test_client.post(
        "/api/budgets",
        json={"category": "Groceries", "month": month_key, "amount_limit": 1000},
    )
    assert b_resp.status_code == 201

    # Create 2 expenses: Food & Dining (400) + Shopping (300)
    r1 = test_client.post(
        "/api/expenses",
        json={
            "title": "Cafe Latte",
            "amount": 400,
            "category": "Food & Dining",
            "date": yesterday_iso,
            "description": "Morning coffee",
            "payment_method": "Cash",
        },
    )
    assert r1.status_code == 201
    exp1_id = r1.get_json()["expense"]["id"]

    r2 = test_client.post(
        "/api/expenses",
        json={
            "title": "Notebook Pack",
            "amount": 300,
            "category": "Shopping",
            "date": today_iso,
            "description": "Stationery",
        },
    )
    assert r2.status_code == 201

    # Edit exp1 -> move to Groceries, ₹1,200, today, Credit Card
    edit_resp = test_client.put(
        f"/api/expenses/{exp1_id}",
        json={
            "title": "Weekly Fresh Market",
            "amount": 1200,
            "category": "Groceries",
            "date": today_iso,
            "description": "Organic vegetables and dairy",
            "payment_method": "Credit Card",
        },
    )
    assert edit_resp.status_code == 200
    edited = edit_resp.get_json()["expense"]
    assert edited["id"] == exp1_id
    assert edited["title"] == "Weekly Fresh Market"
    assert edited["category"] == "Groceries"
    assert edited["category_key"] == "groceries"
    assert edited["payment_method"] == "Credit Card"

    # Partial PATCH also works (updating only title)
    patch_resp = test_client.patch(
        f"/api/expenses/{exp1_id}",
        json={"title": "Organic Market Haul"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.get_json()["expense"]["title"] == "Organic Market Haul"
    assert patch_resp.get_json()["expense"]["amount"] == 1200.0
    assert patch_resp.get_json()["expense"]["payment_method"] == "Credit Card"

    # Verify dashboard overview: count stays 2 (NO duplicate!), total = 1500, dominant = groceries
    overview = test_client.get("/api/profile/overview").get_json()
    assert overview["summary"]["expense_count"] == 2
    assert overview["summary"]["total_spent"] == 1500.0
    assert overview["dominant_category_key"] == "groceries"
    assert overview["spending_card"]["dominant_category_key"] == "groceries"
    assert overview["spending_card"]["total_spent"] == 1500.0
    assert [pt["date"] for pt in overview["timeline"]] == [today_iso]
    assert overview["timeline"][0]["total"] == 1500.0

    cat_map = {c["category"]: c for c in overview["categories"]}
    assert "Food & Dining" not in cat_map
    assert cat_map["Groceries"]["total"] == 1200.0
    assert cat_map["Groceries"]["pct"] == 80.0
    assert cat_map["Shopping"]["total"] == 300.0

    # Budget reflects exceeded Groceries limit (1200 > 1000)
    groceries_budget = next(b for b in overview["budgets"]["items"] if b["category"] == "Groceries")
    assert groceries_budget["spent"] == 1200.0
    assert groceries_budget["status"] == "exceeded"

    # Monthly recap reflects updated title & amount
    recap = test_client.get(f"/api/recap?month={month_key}").get_json()["recap"]
    assert recap["total_spent"] == 1500.0
    assert recap["largest_expense"]["title"] == "Organic Market Haul"
    assert recap["largest_expense"]["amount"] == 1200.0


def test_edit_expense_validation_auth_isolation_and_direct_route(client):
    """Validation rejects invalid inputs and cross-user edits/reads are blocked with 404."""
    test_client, _ = client
    today_iso = date.today().isoformat()

    # Unauthenticated access redirects
    assert test_client.get("/api/expenses/1").status_code == 302
    assert test_client.get("/api/expenses/suggest-category?title=Uber").status_code == 302
    assert test_client.get("/expenses/1/edit").status_code == 302

    _register_and_login(test_client, "Owner User", "owner.edit@spendly.com")
    created = test_client.post(
        "/api/expenses",
        json={
            "title": "New Nike Shoes",
            "amount": 3499,
            "category": "Shopping",
            "date": today_iso,
            "description": "Running shoes",
            "payment_method": "Debit Card",
        },
    ).get_json()["expense"]
    exp_id = created["id"]

    # Invalid title, payment method, amount, date rejected with 400
    for bad in [
        {"title": "T" * 120, "amount": 500, "category": "Shopping", "date": today_iso},
        {"title": "Shoes", "amount": 500, "category": "Shopping", "date": today_iso, "payment_method": "Crypto"},
        {"title": "Shoes", "amount": -10, "category": "Shopping", "date": today_iso},
        {"title": "Shoes", "amount": 500, "category": "", "date": today_iso},
        {"title": "Shoes", "amount": 500, "category": "Shopping", "date": "2026-99-99"},
    ]:
        res = test_client.put(f"/api/expenses/{exp_id}", json=bad)
        assert res.status_code == 400
        assert "error" in res.get_json()

    # Owner can use /expenses/<id>/edit GET (deep-link redirect) and POST (form update)
    get_edit = test_client.get(f"/expenses/{exp_id}/edit", follow_redirects=False)
    assert get_edit.status_code == 302
    assert f"edit_expense={exp_id}" in get_edit.headers["Location"]

    post_edit = test_client.post(
        f"/expenses/{exp_id}/edit",
        data={
            "title": "New Nike Pegasus",
            "amount": "3999",
            "category": "Shopping",
            "date": today_iso,
            "description": "Upgraded running pair",
            "payment_method": "UPI",
        },
        follow_redirects=False,
    )
    assert post_edit.status_code == 302
    assert post_edit.headers["Location"].endswith("/dashboard")
    fetched = test_client.get(f"/api/expenses/{exp_id}").get_json()["expense"]
    assert fetched["title"] == "New Nike Pegasus"
    assert fetched["amount"] == 3999.0
    assert fetched["payment_method"] == "UPI"

    # Intruder user cannot read, edit, or delete Owner's expense
    _register_and_login(test_client, "Intruder", "intruder.edit@spendly.com")
    assert test_client.get(f"/api/expenses/{exp_id}").status_code == 404
    assert test_client.put(
        f"/api/expenses/{exp_id}",
        json={"title": "Hacked", "amount": 1, "category": "Other", "date": today_iso},
    ).status_code == 404
    assert test_client.patch(f"/api/expenses/{exp_id}", json={"title": "Hacked"}).status_code == 404
    assert test_client.get(f"/expenses/{exp_id}/edit").status_code == 404
    assert test_client.post(
        f"/expenses/{exp_id}/edit",
        data={"title": "Hacked", "amount": "1", "category": "Other", "date": today_iso},
    ).status_code == 404


def test_edit_expense_ui_markup_css_tokens_and_js_suggestions(client):
    """Dashboard ships edit form controls, 11 category styles, and clean JS suggestion behavior."""
    test_client, _ = client
    test_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    html = test_client.get("/dashboard").get_data(as_text=True)

    for marker in [
        'id="expenseTitleInput"',
        'id="expenseCategorySuggestChip"',
        'id="expensePaymentMethodInput"',
        'id="txDetailTitle"',
        'id="txDetailPayment"',
        'data-row-action="edit"',
        "tx-row-edit-btn",
    ]:
        assert marker in html

    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    for key in ("groceries", "personal-care"):
        assert f'body[data-dominant-category="{key}"]' in style_css
        assert f"--cat-{key}:" in style_css
        assert f".category-{key}" in profile_css
        assert f".category-fill-{key}" in profile_css

    # Run Node syntax & suggestion rule verification against expenses_manager.js
    js_path = ROOT_DIR / "static" / "js" / "expenses_manager.js"
    node_script = f"""
    const fs = require('fs');
    const code = fs.readFileSync({str(js_path)!r}, 'utf8');
    const start = code.indexOf('const CATEGORY_SUGGESTION_RULES =');
    const end = code.indexOf('function prefersReducedMotion()');
    const fn = new Function(code.slice(start, end) + '; return suggestCategoryFromText;');
    const suggest = fn();
    const checks = [
        ['Dinner with Friends', '', 'Food & Dining'],
        ['Uber to College', '', 'Transportation'],
        ['New Nike Shoes', '', 'Shopping'],
        ['Monthly Netflix Subscription', '', 'Entertainment'],
        ['Weekly groceries', '', 'Groceries'],
        ['Haircut & skincare', '', 'Personal Care']
    ];
    for (const [t, d, exp] of checks) {{
        const got = suggest(t, d);
        if (got !== exp) {{
            console.error('Mismatch for', t, 'expected', exp, 'got', got);
            process.exit(1);
        }}
    }}
    """
    proc = subprocess.run(["node", "-e", node_script], capture_output=True, text=True, check=False)
    assert proc.returncode == 0, proc.stderr
