# AGENTS.md

Guidance for coding agents working in the **Spendly** repository.

## Project Overview

**Spendly** is a production-deployed personal expense tracking web application (INR / `₹`) built with Python, Flask, Jinja2 templates, SQLite (WAL mode), and vanilla CSS/JavaScript.

- **Live URL:** `https://expense-tracker-production-4ef1ebf8.up.railway.app`
- **Architecture:** Modular Flask application factory (`app.py`) with `routes/`, `services/`, `database/`, and `utils/`.

---

## Tech Stack

- **Runtime:** Python `3.12` (`.venv` in the project root; ignored by Git)
- **Web Framework:** Flask `3.1.3` (Werkzeug `3.1.6`)
- **WSGI Server:** Gunicorn `23.0.0` (`gthread`, `workers = 1`, `threads = 4`, configured in `gunicorn.conf.py`)
- **Templating:** Jinja2 (server-rendered HTML via Flask)
- **Database:** SQLite (`sqlite3` standard library; WAL mode, `PRAGMA foreign_keys = ON`, versioned migrations in `database/migrations.py`)
- **Frontend:** Vanilla HTML5, CSS3 (`static/css/*.css`), and vanilla ES6+ JavaScript (`static/js/*.js`) with no bundler or npm dependencies
- **Typography:** Native system font stack (no external Google Fonts CDN)
- **Testing:** `pytest==8.3.5`, `pytest-flask==1.3.0`, plus Node.js `vm` harnesses for JS physics/dropdown tests

---

## Configuration & Storage

| Variable | Local Default | Railway Production | Notes |
|---|---|---|---|
| `SPENDLY_ENV` | `development` | `production` | Enables `ProxyFix`, secure cookies, disables debug, enforces `SECRET_KEY` |
| `SECRET_KEY` | Ephemeral dev key | Set in Railway env | Required in production (startup raises `RuntimeError` if unset) |
| `DB_PATH` | `<repo>/spendly.db` | `/data/spendly.db` | Parent directories are created automatically before opening SQLite |
| `UPLOAD_FOLDER` | `<repo>/uploads` | `/data/uploads` | Base directory for `avatars/` and `receipts/` subdirectories |
| `PORT` | `5001` | Assigned by Railway | Bound by `app.py` and `gunicorn.conf.py` |

- `init_db()` creates tables and runs idempotent migrations (`v1`, `v2`).
- `seed_db()` inserts `demo@spendly.com` / `demo123` (hashed) with 8 sample expenses only when the `users` table is empty.
- Health check endpoint: `GET /health` returns HTTP `200` with `{"status": "ok"}`.

---

## Directory Structure

```text
spendly/
├── app.py                  # Flask application factory (create_app), /health, route registration
├── config.py               # Environment config, cookie security, SECRET_KEY production guard
├── gunicorn.conf.py        # Production Gunicorn config (0.0.0.0:$PORT, gthread, 1 worker, 4 threads)
├── Procfile                # Process command (`web: gunicorn app:app`)
├── railway.json            # Railway build/deploy config (`gunicorn -c gunicorn.conf.py`, `/health`)
├── requirements.txt        # Pinned Python dependencies
├── database/
│   ├── db.py               # SQLite connections, DB_PATH, init_db, seed_db, parameterized queries
│   └── migrations.py       # Idempotent versioned schema migrations (v1, v2)
├── routes/
│   ├── auth.py             # Landing, login, register, logout, legal, /offline, /sw.js
│   ├── pages.py            # /dashboard, /expenses, /budgets, /analytics, /profile, legacy forms
│   ├── expenses_api.py     # Expense CRUD, category suggestion, receipt upload/serving APIs
│   ├── analytics_api.py    # Summary, categories, transactions, overview, monthly recap APIs
│   ├── budgets_api.py      # Monthly budget CRUD APIs
│   ├── recurring_api.py    # Recurring expense CRUD, toggle, history APIs
│   ├── profile_api.py      # Profile edit, theme, password, account deletion, avatar APIs
│   └── shared.py           # @login_required, request user cache, template context processor
├── services/               # analytics_service, budget_service, expense_service, recurring_service
├── utils/                  # formatting, logging_config, media (UPLOAD_FOLDER), money, security, validators
├── templates/              # base, landing, auth, workspaces, offline, legal, and partials/
├── static/                 # css/, js/, icons/, img/banknotes/, video/, manifest.webmanifest, sw.js
└── tests/                  # 19 pytest modules + tests/js/mobile_filter_dropdowns.test.js
```

---

## Coding Conventions

### Python & Flask
- Use `snake_case` for functions, variables, and route handler names.
- Keep database queries inside `database/db.py` with parameterized `?` SQL and `PRAGMA foreign_keys = ON`.
- Use `utils/money.py` (`Decimal`) for monetary arithmetic and INR formatting.
- Protect mutating endpoints with CSRF validation (`utils/security.py`) and scope all queries to `user_id`.

### Templates (Jinja2)
- All pages extend `base.html` (`title`, `head`, `content`, `scripts` blocks).
- Authenticated dock (`templates/base.html`) links to `Home` (`/dashboard`), `Expenses` (`/expenses`), `Analytics` (`/analytics`), `Budgets` (`/budgets`), and `Profile` (`/profile`).
- Use `url_for('static', filename=...)` for assets and `url_for('<route_fn>')` for internal links.
- Avoid inline `style=` attributes in templates; keep page-specific styles in dedicated CSS files.

### CSS & JavaScript
- Reuse design tokens from `:root` in `static/css/style.css`; keep modular sheets (`profile.css`, `dashboard.css`, `landing.css`) token-only (no hardcoded hex literals).
- Use kebab-case classes and `.is-*` state modifiers.
- Wrap page-specific inline scripts in an IIFE and guard DOM lookups; place global behaviors (CSRF fetch wrapper, command palette, toasts) in `static/js/main.js`.

### Git Commits
- Follow `<scope>: <imperative description>` (e.g., `deploy: configure Railway persistent storage, health check, and live URL`).

---

## Development Instructions

### 1. Environment Setup

```bash
# macOS / Linux
source .venv/bin/activate
pip install -r requirements.txt

# Windows (Command Prompt)
.venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Running the Development Server

```bash
python app.py
```

Runs on **port `5001`** (`http://127.0.0.1:5001`).

### 3. Running Tests

```bash
.venv/bin/pytest -q
node tests/js/mobile_filter_dropdowns.test.js static/js/expenses_manager.js
```

### 4. Guardrails
- **Do not commit** `.venv/`, `spendly.db*`, `uploads/`, `.env`, `.env.*`, or `__pycache__/` artifacts.
- **Never hardcode** `SECRET_KEY` or other secrets; read them from environment variables.
- **Keep** `PRAGMA foreign_keys = ON` on every connection returned by `get_db()`.
- **Keep** single-worker Gunicorn (`workers = 1`) while running file-based SQLite and in-memory rate limiting.
