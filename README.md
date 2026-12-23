# Spendly

**Track every rupee. Know where it goes.**

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Flask 3.1.3](https://img.shields.io/badge/Flask-3.1.3-000000?logo=flask&logoColor=white)
![SQLite WAL](https://img.shields.io/badge/Database-SQLite_(WAL)-003B57?logo=sqlite&logoColor=white)
![Tests 157 passed](https://img.shields.io/badge/Tests-157_passed_(pytest)-248A3D?logo=pytest&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live Demo:** [https://expense-tracker-production-4ef1ebf8.up.railway.app](https://expense-tracker-production-4ef1ebf8.up.railway.app)

Spendly is a privacy-conscious, full-stack personal expense tracking and analytics application built with Flask, Python, SQLite, and vanilla JavaScript. It provides users with a clean, modern interface to track expenses, understand spending patterns, manage recurring expenses, and visualize their financial activity.

Designed as a self-hostable INR (`₹`) expense manager with no external bank synchronization dependency or external font servers, Spendly combines a modular Flask backend (`routes/`, `services/`, `database/`, `utils/`) with a light-first, Apple-inspired UI (with full dark and system theme support) built entirely on native system typography, server-rendered Jinja2 templates, and vanilla ES6+ JavaScript.

---

## Preview

Screenshots captured from the running Spendly application in dark mode using seeded demo data.

### Dashboard
![Spendly Dashboard](docs/screenshots/dashboard.png)
*Main dashboard featuring the dynamic Spending Atmosphere Card, category legend pills, spending summaries, weekly activity, and recent transactions.*

### Analytics & Insights
![Spendly Analytics](docs/screenshots/analytics.png)
*Interactive analytics workspace showing automated spending highlights, category donut breakdown, daily trend chart, and navigation dock.*

### Expense Ledger
![Spendly Expense Ledger](docs/screenshots/ledger.png)
*Full searchable, sortable expense ledger with category slider pills, period filters, and date-grouped entries.*

### Monthly Budgets
![Spendly Budgets](docs/screenshots/budgets.png)
*Budget management interface with overall monthly cap tracking, category progress indicators, and approaching/exceeded status badges.*

---

## Features

### Expense Management
- **Full Expense CRUD:** Create, inspect, edit, and delete expenses via JSON APIs (`POST/GET/PUT/PATCH/DELETE /api/expenses`) as well as legacy HTML form endpoints (`/expenses/add`, `/expenses/<id>/edit`, `/expenses/<id>/delete`), with deep-link editing (`/expenses?edit_expense=<id>`).
- **Smart Titles & Category Suggestions:** Auto-generates concise titles from descriptions or category defaults when `title` is left blank, and recommends one of 10 auto-suggested categories using weighted keyword matching (`suggest_expense_category()` / `/api/expenses/suggest-category`) across 11 predefined categories (`Food & Dining`, `Transportation`, `Shopping`, `Entertainment`, `Education`, `Healthcare`, `Bills & Utilities`, `Groceries`, `Travel`, `Personal Care`, and `Other`) plus custom categories.
- **Date-Grouped Ledger, Search, Filtering & Pagination:** Browse expenses grouped by date (`Today` label for current day) with live case-insensitive search (`?q=...` with SQL `LIKE` wildcard escaping), category filter pills, exact-date filtering, time-period presets (`All Time`, `Today`, `Yesterday`, `This Week`, `Last Week`, `This Month`, `Last Month`, `This Year`, `Custom Range`), sorting (`newest`, `amount-desc`, `amount-asc`), and pagination (`limit`/`page` up to 100 per page with a "Show all" toggle).
- **Receipt Attachments:** Upload, replace, preview thumbnails, inspect in a full-size lightbox modal, or delete `PNG`, `JPEG`, or `WebP` receipt images (up to 5 MB), served privately via authenticated ownership-checked endpoints (`/api/expenses/<id>/receipt`).
- **One-Click Undo on Delete:** Deleting an expense returns the deleted record snapshot from `DELETE /api/expenses/<id>`, displaying a toast with an **Undo** action to restore the entry.

### Analytics and Insights
- **Dynamic Spending Atmosphere Card:** One of Spendly's signature components (`services/analytics_service.py` and `static/js/spending_card.js`). It aggregates expenses by category, maps each active category to a coordinated dark/light pigment palette, calculates proportional alpha and radius weights across six `@property`-registered CSS radial gradient slots (`--card-g1-*` through `--card-g6-*`), and adapts the card's ambient glow, orb sculpture, and clickable category legend whenever filters or transactions change.
- **Category & Trend Visualizations:** Custom inline SVG charts (`static/js/dashboard_charts.js`) with glass tooltips for an interactive Category Donut chart, proportional distribution bar, Daily Spending trend bars (click a bar to filter that day), Weekly Spending (up to 8 Monday-anchored weeks), and Monthly Spending Trends (up to 6 months).
- **Monthly Recap & Spending Heatmap Calendar:** Interactive month-by-month navigation (`<`, `>`, `<input type="month">`) powered by `GET /api/recap` and `static/js/recap_calendar.js`, displaying month-over-month comparison badges, daily averages, top category, largest expense, clickable peak spending day, a 5-tier intensity grid (`Mon–Sun`), high-spend day markers (`>= 1.65x` active-day average), and a day-drilldown drawer with direct **"Add on date"** creation.
- **Automated Spending Insights:** `build_spending_insights()` surfaces up to 6 clickable insight pills (Daily Pace, Largest Expense, Budget Exceeded/Watch, Category Month-over-Month Trend, Peak Spending Day, Upcoming Recurring Reminder, Period Delta, and Top 2 Category Concentration) that filter or focus matching views.

### Recurring Expenses
- **Flexible Schedules:** Configure `daily`, `weekly`, `monthly` (day-clamped for shorter months), or `yearly` recurring rules in `recurring_expenses`.
- **Idempotent Lazy Materialization:** `process_due_recurring_expenses()` automatically posts missed occurrences up to today (capped at 366 steps per rule per pass) using `INSERT OR IGNORE` and a unique partial index (`idx_expenses_recurring_occ`) when recurring or overview endpoints run.
- **Pause, Resume & History:** Toggle rules between active and paused (`POST /api/recurring/<id>/toggle`), track upcoming 7-day reminders and estimated monthly recurring totals, inspect generated transactions per rule (`GET /api/recurring/<id>/history`), and delete schedules without deleting historical expenses.

### Budget Management
- **Overall & Category Monthly Caps:** Set an overall monthly budget (`__total__`) and/or per-category budgets per `YYYY-MM` month via `/budgets` and `/api/budgets`.
- **Live Consumption & Threshold States:** Computes real-time spent, remaining, and percentage consumed with `ok`, `warn` (`>= 75%`), and `exceeded` (`> 100%`) indicators, over-budget alert banners, and automatic fallback to combined category limits when no explicit overall cap is set.

### Personalization
- **Profile & Account Management (`/profile`):** Update full name and email (`POST/PATCH/PUT /api/profile`), change passwords (`POST/PUT/PATCH /api/profile/password`), and permanently delete accounts with password confirmation (`POST /api/profile/delete`), cascading database records and removing uploaded media files.
- **Interactive Avatar Cropper:** Client-side HTML5 `<canvas>` cropper (`static/js/profile_editor.js`) supporting drag-and-drop, arrow-key/pointer panning, `1x–3x` zoom, PNG export, server-side binary validation (`PNG`, `JPEG`, `WebP` up to 5 MB), and fallback to a two-letter initials monogram.
- **Dark, Light & System Themes:** Defaults to light mode for new accounts and unauthenticated visits (with dark and system modes selectable), syncing across `localStorage`, a pre-paint `<head>` script in `templates/base.html`, and SQLite `users.theme_preference` via `/api/profile/theme`.

### Interface and Experience
- **Scoped Liquid Glass UI:** Light-first tonal surfaces with full dark-mode support and frosted translucent glass reserved for floating/overlay controls (dock, dropdowns, modals, tooltips, toast notifications, and slider tracks).
- **Physics-Driven Floating Dock (`static/js/liquid_nav.js`):** Interactive bottom navigation pill with a refracting droplet indicator, mirrored lens strip (`#liquidDropletLensStrip`), pointer drag tracking, rubber-band edge resistance, and spring snap animations.
- **Spring-Animated Sliding Controls (`static/js/liquid_controls.js`):** Reusable 1D horizontal and 2D multi-row `SpendlyLiquidSlider` controllers powering the time-period bar, category filters, expense category grid, recurring frequency selector, and inline theme switcher.
- **Command Palette (`⌘K` / `Ctrl+K`):** Keyboard-navigable quick launcher (`static/js/main.js`) for page navigation, theme switching, and page-specific actions.
- **Toast Notifications & Accessibility:** Non-blocking status toasts (`window.SpendlyToast`) with auto-dismiss progress bars, mobile bottom-sheet modal layouts (`@media (max-width: 600px)`) with a floating Add button, and comprehensive `prefers-reduced-motion` support across CSS and JS.

---

## Tech Stack

| Layer | Technologies & Versions | Notes |
|---|---|---|
| **Backend** | Python `3.12`, Flask `3.1.3`, Werkzeug `3.1.6`, Gunicorn `23.0.0` | Application factory pattern; `gthread` worker in production |
| **Database** | SQLite (`sqlite3` stdlib), WAL journal mode, `PRAGMA foreign_keys = ON` | Versioned SQL migrations in `database/migrations.py` |
| **Frontend** | HTML5, CSS3 (`@property`, custom properties), Jinja2, Vanilla JS (ES6+), SVG, `<canvas>` | No bundler, npm frontend dependencies, or external font CDNs |
| **Testing** | `pytest==8.3.5`, `pytest-flask==1.3.0`, Node.js (`vm` module, optional) | Node.js executes `liquid_controls.js` / `liquid_nav.js` physics tests |
| **Deployment** | Railway Railpack (`Procfile`, `gunicorn.conf.py`, `.python-version`, `.railwayignore`) | Serves WSGI app via `gunicorn app:app` |

---

## Architecture

### Request Lifecycle

```mermaid
flowchart LR
    Client["Browser Client (Jinja2 + Vanilla JS)"]
    Proxy["Reverse Proxy / Gunicorn (gthread)"]
    SecBefore["Before Request (CSRF & Origin Check)"]
    Routes["Route Layer (routes/*.py)"]
    Services["Service Layer (services/*.py + Decimal)"]
    DB["Database Layer (database/db.py)"]
    SQLite[("SQLite (spendly.db, WAL)")]
    SecAfter["After Request (CSP & Security Headers)"]

    Client -->|"HTTP + X-CSRFToken"| Proxy
    Proxy --> SecBefore
    SecBefore --> Routes
    Routes --> Services
    Services --> DB
    DB --> SQLite
    SQLite --> DB
    DB --> Services
    Services --> Routes
    Routes --> SecAfter
    SecAfter -->|"HTML / JSON"| Client
```

### Architectural Layers

1. **Flask Application Factory (`app.py`):** `create_app()` initializes `Flask`, loads `Config`, applies Werkzeug `ProxyFix(x_for=1, x_proto=1, x_host=1)` when `IS_PRODUCTION` is enabled, configures structured stderr logging (`utils/logging_config.py`), attaches security hooks (`utils/security.py`), registers DB teardown (`close_request_db`), registers template context processors and 7 route modules, and runs `init_db()` + `seed_db()`.
2. **Modular Route Groups (`routes/`):** Split cleanly by domain into `auth.py`, `pages.py`, `expenses_api.py`, `analytics_api.py`, `budgets_api.py`, `recurring_api.py`, `profile_api.py`, and shared request helpers in `shared.py`.
3. **Service Layer (`services/`):** Encapsulates business logic and response serialization across `analytics_service.py`, `budget_service.py`, `expense_service.py`, and `recurring_service.py`, keeping SQL queries out of templates and route handlers while computing totals and percentages with `utils/money.py`.
4. **Database Layer (`database/db.py`, `database/migrations.py`):** Centralizes DDL, idempotent schema migrations (`v1`, `v2`), parameterized queries, `LIKE` wildcard escaping, and `BEGIN IMMEDIATE` atomic transaction helpers (`db_transaction()`).
5. **Request-Scoped SQLite Connections:** `db_session()` caches one `sqlite3.Connection` on Flask's `g._spendly_db_conn` per HTTP request and closes/rolls back cleanly via `app.teardown_appcontext(close_request_db)`; standalone calls outside a request context open and close their own connection.
6. **Authentication & Session Handling:** `@login_required` verifies `session["user_id"]`, and `get_authenticated_user()` caches the active user in `g._auth_user` while clearing stale sessions if the user record no longer exists.
7. **CSRF Protection & Frontend API Communication:** Templates inject initial JSON state into `<script type="application/json">` blocks (`templates/partials/financial_scripts.html`) and a session CSRF token into `<meta name="csrf-token">`. `static/js/main.js` wraps `window.fetch` to automatically attach `X-CSRFToken` on same-origin `POST`, `PUT`, `PATCH`, and `DELETE` requests, updating DOM state and query parameters without full page reloads.
8. **Security Headers:** `apply_security_headers()` sets `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Cache-Control: no-store` on `/api/*` and authenticated pages.

### API Overview

| Group | Endpoints | Purpose |
|---|---|---|
| **Auth & Public** | `GET /`, `/welcome`, `/terms`, `/privacy`, `GET/POST /register`, `/login`, `/logout` | Landing showcase, legal pages, account registration & session lifecycle |
| **Workspaces & Legacy Forms** | `GET /dashboard`, `/expenses`, `/transactions`, `/budgets`, `/analytics`, `/profile`, `GET/POST /expenses/add`, `/expenses/<id>/edit`, `/expenses/<id>/delete` | Server-rendered HTML views and form-submission compatibility routes |
| **Expenses & Receipts** | `GET/POST /api/expenses/suggest-category`, `POST /api/expenses`, `GET/PUT/PATCH/DELETE /api/expenses/<id>`, `GET/POST/DELETE /api/expenses/<id>/receipt` | Expense CRUD, keyword category suggestions, and receipt image lifecycle |
| **Analytics & Recap** | `GET /api/profile/transactions`, `/api/profile/summary`, `/api/profile/categories`, `/api/profile/overview`, `/api/recap` | Filtered/paginated ledger, aggregates, Spending Card, timelines, insights, calendar matrix |
| **Budgets & Recurring** | `GET/POST /api/budgets`, `PUT/PATCH/DELETE /api/budgets/<id>`, `GET/POST /api/recurring`, `PUT/PATCH/DELETE /api/recurring/<id>`, `POST /api/recurring/<id>/toggle`, `GET /api/recurring/<id>/history` | Monthly cap management, recurring rule scheduling, pause/resume, occurrence history |
| **Profile & Media** | `GET /avatars/<filename>`, `POST/PATCH/PUT /api/profile`, `/api/profile/theme`, `/api/profile/password`, `POST /api/profile/delete`, `DELETE/POST /api/profile/account`, `POST/DELETE /api/profile/avatar` | Profile editing, theme persistence, password updates, avatar upload/removal, account deletion |

---

## Project Structure

```text
spendly/
├── app.py                          # Flask application factory, ProxyFix, teardown, and dev runner
├── config.py                       # Environment config (SPENDLY_ENV, SECRET_KEY, cookies, 6 MiB body cap)
├── gunicorn.conf.py                # Gunicorn production config (0.0.0.0:$PORT, gthread, 1 worker, 4 threads)
├── Procfile                        # Process command (`web: gunicorn app:app`)
├── railway.json                    # Railway build/deploy config (`gunicorn -c gunicorn.conf.py`, `/health`)
├── requirements.txt                # Pinned Python dependencies
├── .python-version                 # Python 3.12 runtime pin
├── .railwayignore                  # Excludes .venv/, local spendly.db*, uploads/, tests/ on deploy
├── .gitignore                      # Git ignore rules (.venv/, .env*, spendly.db*, uploads/, caches)
├── AGENTS.md                       # Repository conventions for coding agents
├── LICENSE                         # MIT License
├── PROJECT_AUDIT.md                # Technical audit reference
├── docs/
│   └── screenshots/                # Application screenshots (dashboard, analytics, ledger, budgets)
├── database/
│   ├── __init__.py
│   ├── db.py                       # SQLite lifecycle, DDL, seeding, queries, and recurring scheduler
│   └── migrations.py               # Versioned schema migrations (v1 legacy columns, v2 indexes)
├── routes/
│   ├── __init__.py
│   ├── analytics_api.py            # Transactions, summary, categories, overview, and recap APIs
│   ├── auth.py                     # Landing, auth, legal, offline, and /sw.js routes
│   ├── budgets_api.py              # Monthly budget CRUD APIs
│   ├── expenses_api.py             # Expense CRUD, category suggestion, and receipt APIs
│   ├── pages.py                    # Authenticated workspace pages and legacy form endpoints
│   ├── profile_api.py              # Profile, theme, password, account deletion, and avatar APIs
│   ├── recurring_api.py            # Recurring expense CRUD, toggle, and history APIs
│   └── shared.py                   # @login_required, request user cache, template context processor
├── services/
│   ├── __init__.py
│   ├── analytics_service.py        # Spending Card slots, insights engine, timelines, recap calendar
│   ├── budget_service.py           # Monthly budget aggregation and status calculation
│   ├── expense_service.py          # Expense serialization and pagination helpers
│   └── recurring_service.py        # Recurring schedule evaluation and reminder hints
├── utils/
│   ├── __init__.py
│   ├── formatting.py               # Initials, date formatting, avatar/receipt URL builders
│   ├── logging_config.py           # Email PII masking and environment-aware logging
│   ├── media.py                    # Binary image validation (PNG/JPEG/WebP) and atomic uploads
│   ├── money.py                    # Decimal currency arithmetic and INR formatting
│   ├── security.py                 # Rate limiter, CSRF validation, headers, error handlers
│   └── validators.py               # Payload validation, period/month resolvers, category classifier
├── templates/
│   ├── base.html                   # Shared layout, theme boot script, utility bar, dock, command palette
│   ├── landing.html                # Marketing page, interactive hero mockup, scroll story showcase
│   ├── login.html / register.html  # Auth pages
│   ├── dashboard.html              # Home workspace (Spending Card, compact overview, recent 5)
│   ├── expenses.html               # Full searchable/filterable expense ledger
│   ├── analytics.html              # Insights, SVG charts, monthly recap, and heatmap calendar
│   ├── budgets.html                # Monthly budgets and recurring expense manager
│   ├── profile.html                # Account details, avatar cropper, password & account management
│   ├── offline.html                # Offline fallback view
│   ├── dev_liquid_slider.html      # Non-production slider evaluation page
│   ├── terms.html / privacy.html   # Legal pages
│   └── partials/                   # expense_form_modal, expenses_section, financial_modals,
│                                   # financial_scripts, macros, period_toolbar
├── static/
│   ├── css/                        # style.css, landing.css, dashboard.css, profile.css,
│   │                               # liquid_range_slider.css
│   ├── js/                         # main.js, liquid_controls.js, liquid_nav.js, liquid_optics.js,
│   │                               # liquid_range_slider.js, spending_card.js, dashboard_charts.js,
│   │                               # expenses_manager.js, budgets_manager.js, recap_calendar.js,
│   │                               # recurring_manager.js, profile_editor.js
│   ├── icons/                      # PWA app icons & SVG mark
│   ├── img/banknotes/              # Default avatar banknote artwork
│   ├── video/                      # Self-hosted landing demo video & poster
│   ├── manifest.webmanifest        # PWA manifest
│   └── sw.js                       # Service worker for static assets & offline shell
└── tests/                          # 19 pytest modules (156 tests) + tests/js/mobile_filter_dropdowns.test.js
```

- **`database/`:** SQLite connection handling, idempotent DDL/migrations, parameterized CRUD/aggregations, and recurring occurrence posting.
- **`routes/`:** HTTP request parsing, authentication guards, rate-limit checks, and HTML/JSON responses.
- **`services/`:** Pure application logic combining database queries with `Decimal` financial calculations.
- **`utils/`:** Cross-cutting security, validation, media verification, logging, and INR formatting utilities.
- **`templates/` & `static/`:** Server-rendered Jinja2 views paired with zero-build CSS and modular ES6+ vanilla JS controllers.

---

## Database Schema

Spendly uses SQLite (`spendly.db`) with `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, and WAL mode (`PRAGMA journal_mode = WAL`).

```mermaid
erDiagram
    users ||--o{ expenses : "owns"
    users ||--o{ budgets : "sets"
    users ||--o{ recurring_expenses : "schedules"
    recurring_expenses ||--o{ expenses : "generates"

    users {
        integer id PK
        text name
        text email UK
        text password_hash
        text profile_picture
        text theme_preference
        text created_at
    }

    expenses {
        integer id PK
        integer user_id FK
        text title
        real amount
        text category
        text date
        text description
        text payment_method
        text receipt_filename
        integer recurring_id
        text recurring_occurrence_date
        text created_at
        text updated_at
    }

    budgets {
        integer id PK
        integer user_id FK
        text category
        text month
        real amount_limit
        text created_at
        text updated_at
    }

    recurring_expenses {
        integer id PK
        integer user_id FK
        real amount
        text category
        text description
        text frequency
        text start_date
        text next_run_date
        text last_generated_date
        integer is_paused
        text created_at
        text updated_at
    }

    schema_migrations {
        integer version PK
        text name
        text applied_at
    }
```

### Key Schema Details
- **Cascading Ownership:** `expenses.user_id`, `budgets.user_id`, and `recurring_expenses.user_id` all declare `FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`. Deleting a user cascades all associated financial records in SQLite, while `routes/profile_api.py` cleans up stored avatar and receipt files on disk.
- **Recurring Expense Provenance:** `expenses.recurring_id` and `expenses.recurring_occurrence_date` record scheduled generation without a cascading FK constraint; when a recurring schedule is deleted (`delete_recurring_expense`), those two columns are explicitly set to `NULL` so already-logged transactions remain in the ledger.
- **Indexes & Constraints:**
  - `budgets`: `UNIQUE (user_id, category, month)` and `idx_budgets_user_month`.
  - `expenses`: `idx_expenses_recurring_occ` (`UNIQUE` partial index on `(user_id, recurring_id, recurring_occurrence_date) WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL`), `idx_expenses_user_date_id`, `idx_expenses_user_category_date`, `idx_expenses_user_recurring`, and `idx_expenses_receipt`.
  - `users`: `email UNIQUE` plus `idx_users_lower_email` on `LOWER(email)`.
  - `recurring_expenses`: `idx_recurring_due` on `(user_id, is_paused, next_run_date)`.
- **Numeric Precision Note:** Application-side calculations, summaries, budget ratios, and currency formatting in `utils/money.py` and `services/` use Python `decimal.Decimal` (`ROUND_HALF_EVEN`), while SQLite currently stores monetary amounts (`expenses.amount`, `budgets.amount_limit`, `recurring_expenses.amount`) as `REAL` (and executes SQL `SUM(amount)` in float prior to Python quantization).

---

## Security

### Implemented Mechanisms
- **Password Hashing:** Salted password hashing via `werkzeug.security.generate_password_hash` and `check_password_hash`.
- **Signed Flask Sessions & Cookies:** Signed cookie sessions configured with `HttpOnly=True`, `SameSite="Lax"`, 7-day `PERMANENT_SESSION_LIFETIME`, and `SESSION_COOKIE_SECURE=True` by default when `SPENDLY_ENV=production` / `FLASK_ENV=production`. Login calls `session.clear()` to mitigate session fixation.
- **CSRF & Same-Origin Verification:** Per-session 32-byte `secrets.token_urlsafe` CSRF tokens checked via `hmac.compare_digest` on all `POST`, `PUT`, `PATCH`, and `DELETE` requests, paired with `Origin` / `Referer` host validation (`_has_same_origin_headers()`).
- **Rate Limiting:** Thread-safe `SlidingWindowRateLimiter` protects login (`15/60s` per IP), registration (`10/60s` per IP), password updates (`10/60s` per `user_id:ip`), and account deletion (`5/300s` per `user_id:ip`).
- **SQL Injection & Horizontal Access Controls:** Parameterized `?` SQL queries everywhere, escaped `LIKE` search inputs, whitelisted `ORDER BY` sorting clauses, and explicit `user_id = ?` scoping on every read/write/delete query.
- **Media Upload Hardening:** Global `6 MiB` request cap (`MAX_CONTENT_LENGTH`), `5 MiB` image size limit, binary header/marker/dimension validation (`<= 8192×8192`) for `PNG`, `JPEG`, and `WebP` bytes in `utils/media.py`, filename regex + `realpath()` containment checks preventing directory traversal, and atomic writes (`tempfile.mkstemp` + `os.replace`).
- **Response Headers & PII Masking:** Enforces `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on `/api/*` and authenticated HTML responses. Email addresses are masked in auth logs via `mask_email()`.

### Security Limitations
- **Process-Local Rate Limiting:** `SlidingWindowRateLimiter` tracks attempts in in-memory Python dictionaries; limits reset on process restart and do not share state across multiple workers or replicas.
- **CSP Permits `'unsafe-inline'`:** `CONTENT_SECURITY_POLICY` allows `'unsafe-inline'` for `script-src` and `style-src` due to inline `<script>` / `<style>` blocks in templates (`templates/base.html`, `templates/landing.html`).
- **No Email Verification, Password Reset, or MFA:** Account registration activates accounts immediately without email confirmation, and self-service password reset or multi-factor authentication are not implemented.
- **Ephemeral `SECRET_KEY` Fallback:** If `SECRET_KEY` is not set in the environment, `config.py` falls back to `secrets.token_hex(32)` at startup, which invalidates active sessions and CSRF tokens on restart.
- **Public Avatar Endpoint by Filename:** `GET /avatars/<filename>` does not require `@login_required` (relying on 128-bit random UUID filenames and strict regex/path containment instead).
- **Single-Hop `ProxyFix` Assumption:** Production mode configures `ProxyFix(x_for=1, x_proto=1, x_host=1)`, assuming a single trusted reverse proxy in front of Gunicorn.

---

## Installation and Setup

### Prerequisites
- Python `3.12`
- `pip` and `git`
- Node.js *(optional; only required to execute the JS slider/dock physics assertions in `tests/test_liquid_nav.py`)*

### Local Setup (macOS / Linux)

1. **Clone the repository:**
   ```bash
   git clone https://github.com/pixelvector007/spendly.git
   cd spendly
   ```

2. **Create and activate a virtual environment:**
   ```bash
   python3.12 -m venv .venv
   source .venv/bin/activate
   ```

3. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Configure environment variables:**
   ```bash
   export SPENDLY_ENV=development
   export SECRET_KEY="your-secret-key"
   export PORT=5001
   ```
   Generate a strong `SECRET_KEY` with `python -c "import secrets; print(secrets.token_hex(32))"`. Available environment variables from `config.py`:

   | Variable | Default | Purpose |
   |---|---|---|
   | `SPENDLY_ENV` (or `FLASK_ENV`) | `development` | Set to `production` to disable debug, enforce secure cookies, enable `ProxyFix`, require `SECRET_KEY`, and use production log formatting |
   | `SECRET_KEY` | Required in prod; random ephemeral key in dev | Flask session and CSRF signing key (`SPENDLY_ENV=production` fails fast if unset) |
   | `DB_PATH` | `<repo>/spendly.db` | SQLite database file path (use `/data/spendly.db` on Railway persistent volume) |
   | `UPLOAD_FOLDER` | `<repo>/uploads` | Base directory for uploaded `avatars/` and `receipts/` (use `/data/uploads` on Railway) |
   | `FLASK_DEBUG` | `false` | Enables Flask debug mode in non-production environments (`false` in production) |
   | `SESSION_COOKIE_SECURE` | `false` in dev, `true` in prod | Controls the `Secure` attribute on session cookies |
   | `PORT` | `5001` | Port bound by `app.py` and `gunicorn.conf.py` |

5. **Run the development server:**
   ```bash
   python app.py
   ```

6. **Open in your browser:**
   ```text
   http://127.0.0.1:5001
   ```

### Local Setup (Windows — Command Prompt)

1. **Clone the repository:**
   ```cmd
   git clone https://github.com/pixelvector007/spendly.git
   cd spendly
   ```

2. **Create and activate a virtual environment:**
   ```cmd
   python -m venv .venv
   .venv\Scripts\activate
   ```

3. **Install dependencies:**
   ```cmd
   pip install -r requirements.txt
   ```

4. **Configure environment variables:**
   ```cmd
   set SPENDLY_ENV=development
   set SECRET_KEY=your-secret-key
   set PORT=5001
   ```
   Generate a strong `SECRET_KEY` with `python -c "import secrets; print(secrets.token_hex(32))"`.

5. **Run the development server:**
   ```cmd
   python app.py
   ```

6. **Open in your browser:**
   ```text
   http://127.0.0.1:5001
   ```

### Demo Account

To explore Spendly immediately without registering a new account, sign in with the seeded demo account created on first startup (defined in `database/db.py` `seed_db()`):

- **Email:** `demo@spendly.com`
- **Password:** `demo123`

The demo account is initialized with **eight sample expenses** across categories only when the `users` table is empty. These credentials are intended for local demonstration purposes.

### Database Initialization & Seeding
On application startup, `create_app()` automatically calls `init_db()` (creating tables and running idempotent migrations `v1` and `v2` in `spendly.db`) followed by `seed_db()`, which inserts the demo account above with 8 sample expenses **only** when the `users` table is empty. Existing databases are never overwritten or duplicated on repeated startup.

*(Note: `spendly.db` is ignored by Git and generated automatically on first run.)*

---

## Testing

Spendly uses **pytest** (`pytest==8.3.5`, `pytest-flask==1.3.0`) across **19 Python test modules** (plus `tests/js/mobile_filter_dropdowns.test.js` executed via Node.js) totaling **157 collected test cases**.

```bash
pytest
```

- **Last verified local run:** `157 passed in 57.92s` (`.venv/bin/pytest -q`).

| Test File | Scope |
|---|---|
| `tests/test_auth.py` | Sign-in validation, case-insensitive email login, session persistence, logout, stale session clearing |
| `tests/test_registration.py` | Registration flow, password/email bounds, duplicate email checks, `IntegrityError` handling |
| `tests/test_profile.py` | Dashboard/profile rendering, summary/category/transaction APIs, multi-user isolation |
| `tests/test_profile_edit_and_avatar.py` | Profile edits, PNG/JPEG/WebP avatar uploads, replace/delete cleanup, malformed upload rejection |
| `tests/test_edit_expense.py` | Expense editing via API & forms, ownership enforcement, validation errors |
| `tests/test_ux_and_expenses_api.py` | Expense CRUD API, `LIKE` wildcard escaping, undo delete snapshot, insights, command palette |
| `tests/test_fintech_upgrades.py` | Monthly budgets, recurring schedule materialization/pause/history, monthly recap & heatmap calendar |
| `tests/test_dashboard_architecture.py` | Route/layout separation across Home, Expenses, Analytics, Budgets, and Profile |
| `tests/test_spending_card.py` | Spending Atmosphere Card proportional gradient slots, category palettes, period updates |
| `tests/test_theme.py` | Dominant category theme resolution, income exclusion, CSS theme coverage |
| `tests/test_ui_redesign.py` | Light-first defaults, dark mode switching, Liquid Glass dock, grouped native lists, reduced motion |
| `tests/test_period_filters.py` | Period range boundaries, backend/UI period labels, category alias filtering |
| `tests/test_mobile_filters.py` | Mobile/desktop filter dropdown placement, scroll repositioning, category visibility, reveal CSS |
| `tests/test_mobile_dashboard.py` | Mobile Spending Card period dropdown interactions and layout checks |
| `tests/test_mobile_browser_fixes.py` | Mobile browser layout and interaction safeguards |
| `tests/test_mobile_and_pwa.py` | PWA manifest, icons, service worker security rules, offline route, touch CSS safeguards |
| `tests/test_liquid_nav.py` | Floating dock markup and Node.js `vm` physics/gesture assertions for `SpendlyLiquidSlider` |
| `tests/test_liquid_range_slider.py` | Range slider optics, spring math, track click, touch/mouse drag, and scale compensation |
| `tests/test_backend_hardening.py` | Schema migrations, indexes, FK cascade/rollbacks, rate limiting, CSRF, receipt security, pagination |

Test fixtures isolate data by monkeypatching `database.db.DB_PATH` and upload directories to `tmp_path`. There is currently **no automated Playwright or Selenium browser E2E test suite**; UI layout and JavaScript physics behavior are tested via Flask test client HTML assertions and a Node.js `vm` harness.

---

## Deployment

The repository includes configuration for deploying with **Gunicorn** on **Railway** (Railpack):

- **`Procfile`:** `web: gunicorn app:app`
- **`railway.json`:** Railpack build, `gunicorn -c gunicorn.conf.py app:app`, health check at `/health` (`60s` timeout), `ON_FAILURE` restart policy
- **`.python-version`:** `3.12`
- **`gunicorn.conf.py`:** Binds `0.0.0.0:${PORT:-5001}` using `--worker-class gthread` (`workers = 1`, `threads = 4`, `timeout = 60`, access/error logs to stdout/stderr)
- **`.railwayignore`:** Excludes `.venv/`, local `spendly.db*` WAL files, `uploads/`, and `tests/` from upload bundles

### Production Considerations
- **Required Environment Variables:** Set `SPENDLY_ENV=production`, a strong persistent `SECRET_KEY` (startup fails fast if unset in production), `DB_PATH=/data/spendly.db`, and `UPLOAD_FOLDER=/data/uploads`.
- **Persistent Storage:** Attach a Railway volume mounted at `/data` so SQLite (`DB_PATH=/data/spendly.db`) and uploaded avatars/receipts (`UPLOAD_FOLDER=/data/uploads`) persist across restarts and redeployments. Back up `/data/spendly.db` (using SQLite's online backup API or `sqlite3 /data/spendly.db ".backup backup.db"`) and `/data/uploads/` regularly.
- **Single-Worker Configuration:** `gunicorn.conf.py` runs `workers = 1` (`threads = 4`) intentionally to prevent SQLite multi-process write contention and keep in-memory rate-limit counters consistent within one process.
- **Health Check:** `GET /health` returns HTTP `200` with `{"status": "ok"}` without exposing secrets or database internals.

---

## Known Limitations

- **`/budgets` Is Unlinked in Primary Navigation:** `routes/pages.py` serves `/budgets` (`templates/budgets.html`), and its APIs work end-to-end, but neither the floating Liquid Glass dock (`templates/base.html`) nor the Command Palette (`static/js/main.js`) provides a navigation link to `/budgets`.
- **Ephemeral SQLite & Local Uploads on Container Hosts:** Without a mounted persistent volume, `spendly.db` and `uploads/` reset across container redeploys or restarts.
- **Single-Worker Gunicorn Constraint:** `gunicorn.conf.py` uses `workers = 1` because SQLite is file-based and `SlidingWindowRateLimiter` is process-local.
- **SQLite `REAL` Monetary Columns:** SQLite stores `amount` and `amount_limit` as `REAL` (IEEE-754 float), with SQL `SUM(amount)` occurring before Python `Decimal` rounding.
- **CSP `'unsafe-inline'`:** `Content-Security-Policy` allows `'unsafe-inline'` for scripts and styles due to inline blocks in Jinja templates.
- **In-Memory Rate Limiter:** Rate-limit counters do not persist across restarts or synchronize across multiple workers.
- **Missing Account Recovery & Verification:** No email verification, password reset workflow, or MFA is currently implemented.
- **Import-Time DB Initialization:** Importing `app` triggers `create_app()` -> `init_db()` + `seed_db()` against the default `spendly.db` path before test fixtures monkeypatch `DB_PATH`.
- **Historical Git Blobs for `.venv/` and `spendly.db*`:** `.gitignore` excludes `.venv/` and `spendly.db*`, and those files are untracked from the working tree index, though historical blobs remain in prior Git commits unless history is explicitly rewritten.
- **Outdated `AGENTS.md`:** `AGENTS.md` still references early project stubs, Google Fonts, and `expense_tracker.db`.

---

## Roadmap

### Implemented
- [x] User registration, authentication, and session-hardened login/logout
- [x] Full expense CRUD with auto-generated titles and keyword category suggestions
- [x] Time-period filtering, search, sorting, pagination, and one-click undo delete
- [x] Receipt image upload, validation, lightbox preview, and private serving
- [x] Dynamic Spending Atmosphere Card with multi-radial category pigment blending
- [x] Interactive SVG Donut, daily, weekly, and monthly trend charts
- [x] Monthly recap metrics and 5-tier intensity spending heatmap calendar
- [x] Monthly overall and category budgets with threshold status indicators
- [x] Recurring expense schedules (`daily`/`weekly`/`monthly`/`yearly`) with lazy auto-posting
- [x] Profile editing, interactive `<canvas>` avatar cropper, and Dark/Light/System themes
- [x] Floating Liquid Glass dock, spring sliders, and `⌘K` / `Ctrl+K` Command Palette

### Planned / Future Improvements
- [ ] Add `/budgets` navigation links to the floating dock and Command Palette
- [ ] Add CSV and JSON expense data export
- [ ] Make SQLite `DB_PATH` and upload directories configurable via environment variables
- [ ] Support PostgreSQL and S3-compatible object storage for multi-replica deployments
- [ ] Store monetary amounts in SQLite as integer paise rather than `REAL`
- [ ] Move database initialization and seeding out of module import side effects into explicit CLI commands
- [ ] Bundle/minify frontend CSS and JavaScript assets
- [ ] Remove `'unsafe-inline'` from `Content-Security-Policy` using external scripts and nonces
- [ ] Back rate limiting with a distributed store (e.g., Redis)
- [ ] Add email verification, password reset flow, and optional authenticated avatar serving
- [ ] Add automated Playwright/Selenium end-to-end browser tests

---

## Contributing

Contributions are welcome:

1. Fork the repository.
2. Create a feature branch (`git checkout -b feature/your-feature`).
3. Make your changes cleanly within the existing modular structure.
4. Run the test suite (`pytest`) and verify all tests pass.
5. Submit a pull request describing your changes.

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

Copyright (c) 2026 pixelvector007.

---

*Built with curiosity, coffee, and a passion for creating better software.*

*This project is part of my ongoing journey of learning and building in software engineering, machine learning, deep learning, and AI.*
