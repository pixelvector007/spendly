# Spendly — Comprehensive Project Audit & Documentation Reference

## 1. Project Overview

### What Spendly Does
**Spendly** is a full-stack personal expense tracking and spending analytics web application formatted for Indian Rupee (`₹` / INR) currency. It enables authenticated users to record, categorize, search, filter, and visualize daily expenses, attach receipt images, manage monthly budgets, and configure recurring expense schedules.

### Primary Purpose & Target Audience
- **Primary purpose:** Provide a privacy-conscious, zero-external-tracker personal finance ledger and visual spending tracker.
- **Target audience:** Individuals in India (or INR-based users) looking for a lightweight, self-hostable expense manager without spreadsheet overhead, third-party bank sync dependencies, or external analytics/font trackers.

### Main Problem It Solves
Manual expense tracking in spreadsheets is tedious and gives poor day-to-day visibility into spending habits, category concentration, and monthly budget pacing. Spendly solves this by combining fast keyboard/modal expense entry, automatic category suggestions, multi-period filtering, proportional visual spending summaries, monthly budget alerts, and automated recurring expense posting in a single server-rendered + JSON-API web application.

### Key Selling Points & Unique Features
- **Dynamic Spending Atmosphere Card:** A multi-layered radial mesh card (`services/analytics_service.py` + `static/js/spending_card.js`) whose colors, orb highlights, and background pigments shift proportionally based on the user's category spending mix for the selected period.
- **Exact `Decimal` Financial Math:** Server-side financial aggregations, budget utilization percentages, monthly deltas, and INR formatting use Python's `decimal.Decimal` (`ROUND_HALF_EVEN`) rather than raw float rounding in application logic (`utils/money.py`).
- **Dark-First Apple-Inspired Liquid Glass UI:** Uses native system typography (no external Google Fonts or CDN assets), physics-driven sliding pill controls (`static/js/liquid_controls.js`), a draggable/spring-animated floating Liquid Glass dock (`static/js/liquid_nav.js`), and a `⌘K` / `Ctrl+K` Command Palette (`static/js/main.js`).
- **Zero-External-Font Privacy:** Confirmed in `static/css/style.css` and `templates/privacy.html`—renders strictly with local system font stacks and self-hosted static assets.
- **Hardened Upload Validation:** Validates uploaded avatar and receipt images (`PNG`, `JPEG`, `WebP`) by inspecting binary file headers, chunk markers, and pixel dimensions (`utils/media.py`) before atomic temporary-file replacement.

### Concise Technical Overview
Spendly is built with a **Python 3.12 / Flask 3.1.3** application factory (`app.py`) backed by **SQLite** (`sqlite3` with WAL mode, `PRAGMA foreign_keys = ON`, and versioned schema migrations in `database/migrations.py`). Server-rendered **Jinja2** templates bootstrap initial page state via embedded `<script type="application/json">` payloads, while modular **vanilla ES6+ JavaScript** controllers fetch and mutate JSON APIs using CSRF-protected `fetch` calls. Production deployment is configured for **Gunicorn 23.0.0** (`gthread` worker) behind **Werkzeug `ProxyFix`**.

---

## 2. Technology Stack

| Category | Technologies & Exact Versions | Source Reference |
|---|---|---|
| **Backend** | Python `3.12` (`.python-version` pins `3.12`; local `.venv` uses Python `3.12.15`), Flask `3.1.3`, Werkzeug `3.1.6`, Gunicorn `23.0.0` (`gthread` worker) | `requirements.txt`, `.python-version`, `gunicorn.conf.py`, `Procfile` |
| **Frontend** | Server-rendered Jinja2 templates (via Flask `3.1.3`), Vanilla HTML5, Vanilla CSS3 (CSS custom properties & `@property` registered animations), Vanilla ES6+ JavaScript (no frontend build tool, bundler, or JS framework) | `templates/*.html`, `static/css/*.css`, `static/js/*.js` |
| **Database** | SQLite via Python standard library `sqlite3` (WAL journal mode, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`), versioned SQL migrations (`database/migrations.py`) | `database/db.py`, `database/migrations.py` |
| **Authentication & Security** | Werkzeug password hashing (`generate_password_hash` / `check_password_hash`), Flask signed cookie sessions (`HttpOnly`, `SameSite=Lax`, `Secure` in production), custom session-bound HMAC CSRF tokens (`utils/security.py`), in-memory `SlidingWindowRateLimiter`, CSP & HTTP security headers, `ProxyFix` (`x_for=1, x_proto=1, x_host=1`) in production | `utils/security.py`, `config.py`, `app.py`, `routes/auth.py` |
| **Styling & UI** | Pure CSS3 design system (`style.css`, `landing.css`, `dashboard.css`, `profile.css`), native system SF Pro font stack, inline SVG icons (`templates/partials/macros.html` & `expenses_manager.js`), custom SVG charts (`dashboard_charts.js`), HTML5 `<canvas>` avatar cropper (`profile_editor.js`) | `static/css/*.css`, `static/js/*.js` |
| **Testing** | `pytest==8.3.5`, `pytest-flask==1.3.0`, Node.js (`vm` sandbox executed via `subprocess` in `tests/test_liquid_nav.py` when `node` is on `PATH`) | `requirements.txt`, `tests/*.py` |
| **Development & Deployment Tools** | Railway Railpack (`Procfile`, `.railwayignore`, `gunicorn.conf.py`), Python standard-library `logging` (`spendly.db`, `spendly.security`, `app.logger`) | `Procfile`, `gunicorn.conf.py`, `.railwayignore`, `utils/logging_config.py` |
| **Other Dependencies** | Flask transitive dependencies installed with `Flask 3.1.3` (`Jinja2`, `MarkupSafe`, `itsdangerous`, `click`, `blinker`) and Python stdlib (`decimal`, `datetime`, `calendar`, `struct`, `tempfile`, `hmac`, `secrets`, `re`, `uuid`) | `requirements.txt`, `utils/*.py`, `services/*.py` |

> **Note:** `AGENTS.md` mentions Google Fonts (`DM Serif Display`, `DM Sans`, `Plus Jakarta Sans`), which reflects an earlier build phase; the current `templates/base.html`, `templates/privacy.html`, and `static/css/style.css` do **not** load Google Fonts and rely solely on system fonts.

---

## 3. Features

Only features directly verified as implemented in the source code are listed below:

### Authentication & Account Lifecycle (`routes/auth.py`, `routes/profile_api.py`)
- **User Registration (`GET/POST /register`):** Full name (`<= 100` chars), email validation (`<= 254` chars, case-insensitive uniqueness), password validation (`8–128` chars, non-whitespace), live client-side password strength indicator, and default `dark` theme initialization.
- **Sign In & Sign Out (`GET/POST /login`, `GET/POST /logout`):** Case-insensitive email lookup, password verification, session fixation protection (`session.clear()` on login), `permanent = True` 7-day sessions (`Config.PERMANENT_SESSION_LIFETIME`), and clean logout redirect.
- **Public Marketing & Legal Pages (`GET /`, `/welcome`, `/terms`, `/privacy`):**
  - Authenticated requests to `/` redirect to `/dashboard`; `/welcome` stays accessible while signed in.
  - Landing page (`templates/landing.html`) includes an interactive hero overview mockup (`Week` / `Month` / `Quarter` switcher), sticky 3-step product story showcase, pointer parallax, and a `"See how it works"` modal.

### User Profile & Preferences (`routes/pages.py`, `routes/profile_api.py`, `static/js/profile_editor.js`)
- **Profile View (`/profile`):** Displays user metadata, member-since / account-created dates, avatar or 2-letter initials monogram, active theme indicator, password update form, and account deletion panel.
- **Profile Editing (`POST/PATCH/PUT /api/profile`):** Updates display name, email (with duplicate-email check), and optional theme preference, refreshing session display name and UI headers without a page reload.
- **Avatar Management (`POST/DELETE /api/profile/avatar`, `GET /avatars/<filename>`):**
  - Drag-and-drop or file picker supporting PNG, JPEG, and WebP up to `5 MB` and `8192×8192` px.
  - Interactive client-side `<canvas>` avatar cropper (`profile_editor.js`) with pan (drag or arrow keys), zoom (`1x–3x`), reset, and cropped PNG export.
  - Atomic file write, automatic cleanup of old avatar files, and revert to initials monogram on deletion.
- **Theme Switching (`POST/PUT/PATCH /api/profile/theme`):** Supports `light`, `dark` (default for new accounts/unauthenticated fallback), and `system` (follows `prefers-color-scheme`), synced across `localStorage`, `<html data-theme-preference>`, `<html data-resolved-theme>`, and SQLite `users.theme_preference`.
- **Password Update (`POST/PUT/PATCH /api/profile/password`):** Requires verifying current password, enforcing `8–128` char bounds, confirmation match, and disallowing reuse of the current password.
- **Permanent Account Deletion (`POST /api/profile/delete`, `DELETE/POST /api/profile/account`):** Password-confirmed permanent deletion of the user row (cascading expenses, budgets, and recurring schedules via SQLite foreign keys) plus cleanup of stored avatar and receipt files on disk.

### Expense Tracking & Management (`routes/pages.py`, `routes/expenses_api.py`, `static/js/expenses_manager.js`)
- **Add Expense (`POST /api/expenses`, legacy `POST /expenses/add`):** Supports optional title (auto-generated from description or category if omitted), strictly positive INR amount (`₹0.01` to `₹100,000,000.00`), category (rejects `"income"`), sane date (`1970-01-01` up to 5 years ahead), optional payment method, and optional description (`<= 160` chars). Quick-add modal chips (`+₹100`, `+₹500`, `+₹1,000`, `+₹5,000`, `Today`, `Yesterday`) accelerate entry.
- **Smart Category Suggestion (`GET/POST /api/expenses/suggest-category` + client mirror):** Weighted regex keyword matching across 10 expense categories (`Food & Dining`, `Transportation`, `Groceries`, `Shopping`, `Entertainment`, `Education`, `Healthcare`, `Bills & Utilities`, `Travel`, `Personal Care`) based on title and description.
- **Edit & Partial Update (`GET/PUT/PATCH /api/expenses/<id>`, legacy `GET/POST /expenses/<id>/edit`):** Full modal editing from Dashboard, Expenses, or Analytics calendar views, plus deep-linking (`/expenses?edit_expense=<id>`).
- **Delete with Undo (`DELETE /api/expenses/<id>`, legacy `POST /expenses/<id>/delete`):** Deletes ownership-verified expense and any attached receipt file; JSON API returns `deleted_expense` snapshot so the frontend toast offers a one-click **Undo** action (re-creating the deleted expense via `POST /api/expenses`).
- **Receipt Attachments (`GET/POST/DELETE /api/expenses/<id>/receipt`):** Attach, replace, preview thumbnail, view in full-size lightbox modal, or delete PNG/JPEG/WebP receipt images (up to `5 MB`), served behind `@login_required` and ownership checks.
- **Predefined Categories & Payment Methods (`utils/validators.py`):**
  - 11 predefined categories (`Food & Dining`, `Transportation`, `Shopping`, `Entertainment`, `Education`, `Healthcare`, `Bills & Utilities`, `Groceries`, `Travel`, `Personal Care`, `Other`), plus arbitrary custom category strings up to 40 chars (excluding `"income"`).
  - Normalized payment methods: `UPI`, `Credit Card`, `Debit Card`, `Cash`, `Net Banking`, `Wallet` (plus API normalization for `Card` / `Other`).

### Transaction History, Search & Filtering (`routes/analytics_api.py`, `database/db.py`, `templates/partials/expenses_section.html`)
- **Date-Grouped Native Ledger (`/expenses`, alias `/transactions`):** Groups expenses by date (`Today` label for current date) with category icons, payment tags, receipt badges, hover/tap quick edit & delete buttons, and detail modal.
- **Time-Period Filtering (`partials/period_toolbar.html`):** Presets for `All Time`, `Today`, `This Week` (Monday–Sunday), `This Month`, `Last Month`, `This Year`, and `Custom Range` (`start_date` / `end_date`, auto-swapping reversed bounds).
- **Search, Category Filter, Exact-Day Filter & Sorting:**
  - Case-insensitive `LIKE` search (`?q=...`) with SQL wildcard (`\`, `%`, `_`) escaping across `title`, `description`, `category`, and `payment_method`.
  - Category filter pills (`All Categories` + categories present), exact calendar day filter (`?date=YYYY-MM-DD`) with removable active pill, and sorting by `Newest first`, `Highest amount`, or `Lowest amount`.
  - Pagination (`limit`/`per_page` capped at `100`, `page`) and `"Show all"` toggle on `/expenses`.

### Dashboard, Spending Card & Analytics (`routes/pages.py`, `routes/analytics_api.py`, `services/analytics_service.py`)
- **Minimalist Home Dashboard (`/dashboard`):** Displays the Dynamic Spending Atmosphere Card (multi-radial pigment blend + interactive orb + clickable category legend pills), compact Top Category & Average Expense summary strip, Latest 5 Recent Expenses, and Quick Add button.
- **Analytics & Insights (`/analytics`):**
  - **Actionable Insights Strip (`build_spending_insights`):** Generates up to 6 clickable insight pills (Daily Pace, Largest Expense, Budget Alert/Watch, Category Month-over-Month Trend, Peak Spending Day, Upcoming Recurring Reminder, Period Delta, or Top 2 Concentration) that filter or jump to relevant sections.
  - **Interactive SVG Visualizations (`dashboard_charts.js`):** Interactive Category Donut Chart (slice hover/click highlights and filters), Daily Spending Trend bar chart (clicking a bar filters by that day), Weekly Spending chart (last 8 Monday-anchored weeks), Monthly Spending Trends chart (last 6 months), proportional horizontal stacked bar, and glass hover tooltips.
  - **Monthly Recap & Interactive Heatmap Calendar (`GET /api/recap`, `recap_calendar.js`):** Month-by-month navigation (`<` / `>` / `<input type="month">`), MoM delta comparison badge, daily average, highest category, largest expense, clickable peak day card, and a 5-tier intensity calendar grid (`Mon–Sun`) with high-spend day spike indicators (`>= 1.65x` active-day average) and a day-drilldown drawer with `"Add on date"`.

### Monthly Budgets & Recurring Expenses (`routes/budgets_api.py`, `routes/recurring_api.py`, `templates/budgets.html`)
- **Monthly Budgets (`/budgets`, `/api/budgets`, `/api/budgets/<id>`):** Set an Overall Monthly Budget (`__total__`) and/or per-category monthly limits per `YYYY-MM` month; computes live spent, remaining, percentage used, and status (`ok`, `warn` at `>= 75%`, `exceeded` above `100%`) with over-budget warning banner.
- **Recurring Expense Automation (`/budgets`, `/api/recurring`, `/api/recurring/<id>`, `/api/recurring/<id>/toggle`, `/api/recurring/<id>/history`):**
  - Schedule `daily`, `weekly`, `monthly` (day-clamped e.g. 31st -> 28th/30th), or `yearly` recurring expenses.
  - Automatically materializes due unpaused occurrences up to `today` (capped at 366 steps per rule per pass, deduplicated via unique partial index `idx_expenses_recurring_occ`) when `/api/recurring` or `build_financial_overview()` runs.
  - Supports pause/resume toggle, upcoming 7-day reminder chips, estimated monthly recurring burn rate, and per-rule generated transaction history modal.

### Global UX Features (`static/js/main.js`, `static/js/liquid_nav.js`, `static/js/liquid_controls.js`)
- **Command Palette (`⌘K` / `Ctrl+K`):** Searchable keyboard-accessible modal (`↑`/`↓`/`Enter`/`Esc`) with navigation actions, theme switching, and page-registered quick actions (e.g., Add Expense, switch periods, jump to charts/calendar, schedule recurring).
- **Toast Notification System (`window.SpendlyToast`):** Dismissible status toasts with auto-dismiss progress bar and optional action button (used for Undo Delete).
- **Scroll Choreography & Motion Accessibility:** Scroll progress bar, `IntersectionObserver` reveals, word-split heading reveals, count-up numeric animations, and full `prefers-reduced-motion: reduce` fallback across CSS and JS.

---

## 4. Architecture

### Complete Architecture Flow
Spendly follows a **modular Flask MVC / Service-Layer pattern** with progressive client-side hydration:

1. **Application Factory (`app.py`):** `create_app()` instantiates `Flask`, loads `Config`, attaches `ProxyFix` when `IS_PRODUCTION` is true, configures logging (`utils/logging_config.py`), attaches security hooks (`utils/security.py`), registers `close_request_db` teardown, registers context processors (`routes/shared.py`), registers 7 route groups, and runs `init_db()` + `seed_db()`.
2. **Request Lifecycle:**
   - **Before Request (`enforce_csrf_protection`):** Validates `Origin`/`Referer` and constant-time HMAC CSRF tokens on all `POST`/`PUT`/`PATCH`/`DELETE` requests when `CSRF_ENABLED` is true.
   - **Route Layer (`routes/`):** Thin HTTP controllers validate auth (`@login_required`), parse payloads (`get_request_payload()`), enforce rate limits (`check_rate_limit()`), delegate to `utils/validators.py` and `services/`, and return Jinja2 HTML or JSON.
   - **Service Layer (`services/`):** Combines parameterized DB reads with `Decimal` financial math and serializes uniform view/API dictionaries (`build_financial_overview`, `build_budget_overview`, `build_recurring_overview`, `list_paginated_expenses`).
   - **Data Access Layer (`database/db.py`):** Uses request-scoped `g._spendly_db_conn` inside Flask request contexts (`db_session()` / `db_transaction()`) and standalone connections outside request contexts, closing connections cleanly on app context teardown (`close_request_db`).
   - **After Request (`apply_security_headers`):** Injects `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`, and `Cache-Control: no-store` on `/api/*` and authenticated HTML responses.
3. **Frontend-Backend Communication:**
   - Initial page renders (`routes/pages.py`) inject serialized initial state into `<script type="application/json">` tags via `templates/partials/financial_scripts.html`.
   - `static/js/main.js` monkey-patches `window.fetch` so every same-origin `POST`/`PUT`/`PATCH`/`DELETE` automatically attaches `X-CSRFToken` read from `<meta name="csrf-token">`.
   - Interactive UI actions (filtering periods, searching, adding/editing/deleting expenses, managing budgets/recurring rules, cropping avatars, changing themes) call JSON endpoints and update DOM state + browser URL parameters (`history.replaceState`) without full page reloads.

### Key Modules & Responsibilities

| Layer | File | Responsibility |
|---|---|---|
| **Bootstrap** | `app.py` | Application factory `create_app()`, `ProxyFix`, teardown wiring, legacy symbol exports (`__all__`), dev server runner |
| **Config** | `config.py` | Environment flags (`SPENDLY_ENV`, `FLASK_ENV`, `FLASK_DEBUG`), `SECRET_KEY`, `PORT`, cookie flags, `6 MiB` `MAX_CONTENT_LENGTH` |
| **Database** | `database/db.py`, `database/migrations.py` | Connection/transaction managers, schema DDL, seed data, versioned migrations, parameterized SQL CRUD & aggregations |
| **Routes** | `routes/auth.py` | `/`, `/welcome`, `/register`, `/login`, `/logout`, `/terms`, `/privacy` |
| | `routes/pages.py` | Authenticated HTML workspaces (`/dashboard`, `/expenses`, `/transactions`, `/budgets`, `/analytics`, `/profile`) + legacy form handlers (`/expenses/add`, `/expenses/<id>/edit`, `/expenses/<id>/delete`) |
| | `routes/expenses_api.py` | Expense CRUD, category suggestion, and receipt upload/serving/deletion JSON APIs |
| | `routes/analytics_api.py` | Filtered transactions, summary, categories, unified overview, and monthly recap/calendar JSON APIs |
| | `routes/budgets_api.py` | Monthly budget listing, upsert, update, and deletion JSON APIs |
| | `routes/recurring_api.py` | Recurring rule CRUD, pause/resume toggle, and generated history JSON APIs |
| | `routes/profile_api.py` | Profile details, theme preference, password change, account deletion, and avatar serving/upload/removal |
| | `routes/shared.py` | `@login_required`, `get_authenticated_user()` (per-request `g` cache + stale-session clearing), `register_context_processors()` |
| **Services** | `services/analytics_service.py` | Unified overview, Spending Card RGB slot math, insights engine, daily/weekly/monthly timelines, monthly recap & calendar matrix |
| | `services/budget_service.py` | Monthly budget spend matching, status classification (`ok`/`warn`/`exceeded`/`unset`), remaining calculations |
| | `services/expense_service.py` | Transaction serialization and paginated query wrapper |
| | `services/recurring_service.py` | Due-schedule auto-materialization trigger, reminder hint labels, monthly burn estimate |
| **Utilities** | `utils/security.py` | `SlidingWindowRateLimiter`, CSRF token generation/validation, security headers, global JSON/HTML error handlers (`400`, `403`, `404`, `405`, `413`, `429`, `500`, `Exception`) |
| | `utils/validators.py` | Registration, expense, budget, recurring validation; date/month/period resolvers; keyword category classifier |
| | `utils/money.py` | Exact `Decimal` conversion, `ROUND_HALF_EVEN` paise quantization, `sum_decimals`, `pct_share`, INR formatting (`₹`, `₹k`, `₹L`) |
| | `utils/media.py` | Magic-byte + structural header/dimension verification for PNG/JPEG/WebP, path-traversal checks, atomic `tempfile` + `os.replace` writes |
| | `utils/formatting.py` | Initials extraction, date/timestamp formatting, avatar & receipt `url_for` builders |
| | `utils/logging_config.py` | `mask_email()` PII masking, environment-specific stderr formatters, ephemeral `SECRET_KEY` warnings |

### Authentication & Authorization Flow
1. Unauthenticated requests to `@login_required` routes redirect (`302`) to `/login`.
2. On `POST /login`, `check_rate_limit()` enforces 15 attempts/60s per client IP, `get_user_by_email()` fetches the user case-insensitively, and `check_password_hash()` verifies the password.
3. On success, `session.clear()` rotates session state, `session.permanent = True` applies the 7-day lifetime, and `session["user_id"]` / `session["user_name"]` are stored in the signed Flask session cookie.
4. On authenticated requests, `get_authenticated_user()` fetches the user once per request via `g._auth_user`. If the referenced `user_id` no longer exists in SQLite, it clears the stale session and redirects to `/login`.
5. Every resource query/mutation scopes SQL `WHERE` clauses explicitly by `user_id = ?` (`expenses`, `budgets`, `recurring_expenses`), preventing horizontal privilege escalation / IDOR across users.

---

## 5. Database Schema

Spendly uses SQLite (`spendly.db` in the project root) with `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, and `PRAGMA journal_mode = WAL` (when not `:memory:`).

### Entity Relationships
- `users (1) ──< (many) expenses` (`user_id` FK with `ON DELETE CASCADE`)
- `users (1) ──< (many) budgets` (`user_id` FK with `ON DELETE CASCADE`)
- `users (1) ──< (many) recurring_expenses` (`user_id` FK with `ON DELETE CASCADE`)
- `recurring_expenses (1) ──< (many) expenses` (logical reference via `expenses.recurring_id` + `expenses.recurring_occurrence_date` without a DB-level FK constraint; deleting a recurring rule explicitly nulls `recurring_id` and `recurring_occurrence_date` in `delete_recurring_expense()` so historical expenses are preserved)
- `schema_migrations` tracks applied versioned migrations independently.

### Tables

#### 1. `users`
Stores user accounts, hashed credentials, and UI preferences.

| Column | Type | Constraints / Default | Purpose |
|---|---|---|---|
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | User identifier |
| `name` | `TEXT` | `NOT NULL` | Display name |
| `email` | `TEXT` | `UNIQUE NOT NULL` | Normalized lowercase email |
| `password_hash` | `TEXT` | `NOT NULL` | Werkzeug salted password hash |
| `profile_picture` | `TEXT` | `DEFAULT NULL` | Stored avatar filename (`avatar_<uid>_<uuid>.<ext>`) |
| `theme_preference` | `TEXT` | `NOT NULL DEFAULT 'system'` | `'light'`, `'dark'`, or `'system'` (registration sets `'dark'`) |
| `created_at` | `TEXT` | `DEFAULT (datetime('now'))` | UTC creation timestamp |

- **Index:** `idx_users_lower_email` on `users (LOWER(email))`.

#### 2. `expenses`
Stores all user expense transactions, optional metadata, receipt references, and recurring provenance.

| Column | Type | Constraints / Default | Purpose |
|---|---|---|---|
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Expense identifier |
| `user_id` | `INTEGER` | `NOT NULL`, `FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE` | Owning user |
| `title` | `TEXT` | `DEFAULT NULL` | Short title (auto-generated if omitted) |
| `amount` | `REAL` | `NOT NULL` | Expense amount in INR (`> 0`) |
| `category` | `TEXT` | `NOT NULL` | Expense category name |
| `date` | `TEXT` | `NOT NULL` | ISO `YYYY-MM-DD` transaction date |
| `description` | `TEXT` | Nullable | Optional detailed note (`<= 160` chars) |
| `payment_method` | `TEXT` | `DEFAULT NULL` | Optional payment mode (e.g., `UPI`, `Credit Card`) |
| `receipt_filename` | `TEXT` | `DEFAULT NULL` | Stored receipt filename (`receipt_<uid>_<eid>_<uuid>.<ext>`) |
| `recurring_id` | `INTEGER` | `DEFAULT NULL` | Source recurring rule ID if auto-generated |
| `recurring_occurrence_date` | `TEXT` | `DEFAULT NULL` | Scheduled occurrence date `YYYY-MM-DD` for idempotent deduplication |
| `created_at` | `TEXT` | `DEFAULT (datetime('now'))` | UTC creation timestamp |
| `updated_at` | `TEXT` | `DEFAULT NULL` | UTC last update timestamp |

- **Indexes:**
  - `idx_expenses_recurring_occ` (`UNIQUE` partial index on `(user_id, recurring_id, recurring_occurrence_date) WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL`) — prevents duplicate recurring postings.
  - `idx_expenses_user_date_id` on `(user_id, date DESC, id DESC)`.
  - `idx_expenses_user_category_date` on `(user_id, category, date)`.
  - `idx_expenses_user_recurring` (`WHERE recurring_id IS NOT NULL`).
  - `idx_expenses_receipt` (`WHERE receipt_filename IS NOT NULL AND TRIM(receipt_filename) != ''`).

#### 3. `budgets`
Stores monthly overall (`__total__`) and per-category spending caps.

| Column | Type | Constraints / Default | Purpose |
|---|---|---|---|
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Budget identifier |
| `user_id` | `INTEGER` | `NOT NULL`, `FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE` | Owning user |
| `category` | `TEXT` | `NOT NULL` | Category name or `'__total__'` for overall budget |
| `month` | `TEXT` | `NOT NULL` | Target month `YYYY-MM` |
| `amount_limit` | `REAL` | `NOT NULL` | Monthly spending cap in INR (`> 0`) |
| `created_at` | `TEXT` | `DEFAULT (datetime('now'))` | Creation timestamp |
| `updated_at` | `TEXT` | `DEFAULT (datetime('now'))` | Last update timestamp |

- **Constraints & Index:** `UNIQUE (user_id, category, month)` and `idx_budgets_user_month` on `(user_id, month)`.

#### 4. `recurring_expenses`
Stores automated recurring expense schedules and cursor dates.

| Column | Type | Constraints / Default | Purpose |
|---|---|---|---|
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Recurring rule identifier |
| `user_id` | `INTEGER` | `NOT NULL`, `FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE` | Owning user |
| `amount` | `REAL` | `NOT NULL` | Recurring expense amount |
| `category` | `TEXT` | `NOT NULL` | Expense category |
| `description` | `TEXT` | `NOT NULL` | Description / label |
| `frequency` | `TEXT` | `NOT NULL` | `'daily'`, `'weekly'`, `'monthly'`, or `'yearly'` |
| `start_date` | `TEXT` | `NOT NULL` | ISO `YYYY-MM-DD` anchor date |
| `next_run_date` | `TEXT` | `NOT NULL` | Next ISO `YYYY-MM-DD` due date |
| `last_generated_date` | `TEXT` | `DEFAULT NULL` | Last ISO `YYYY-MM-DD` posted occurrence |
| `is_paused` | `INTEGER` | `NOT NULL DEFAULT 0` | `0` active, `1` paused |
| `created_at` | `TEXT` | `DEFAULT (datetime('now'))` | Creation timestamp |
| `updated_at` | `TEXT` | `DEFAULT (datetime('now'))` | Last update timestamp |

- **Index:** `idx_recurring_due` on `(user_id, is_paused, next_run_date)`.

#### 5. `schema_migrations`
Tracks applied database migration versions (`v1: 001_legacy_columns`, `v2: 002_performance_indexes`).

| Column | Type | Constraints / Default | Purpose |
|---|---|---|---|
| `version` | `INTEGER` | `PRIMARY KEY` | Migration sequence number |
| `name` | `TEXT` | `NOT NULL` | Migration identifier |
| `applied_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | UTC application timestamp |

### How Expenses Are Stored & Managed
- Every SQLite expense filter (`_build_expense_filters`) automatically enforces `user_id = ?`, `LOWER(TRIM(category)) != 'income'`, and `amount > 0` so legacy `"Income"` rows or non-positive amounts never pollute expense metrics.
- `init_db()` creates missing tables/indexes idempotently on startup; `seed_db()` populates a single demo account with 8 sample expenses only when the `users` table is completely empty.
- Recurring schedules materialize lazily when `process_due_recurring_expenses()` is invoked (during `/api/recurring`, `build_financial_overview()`, and workspace page renders), using `BEGIN IMMEDIATE` transactions and `INSERT OR IGNORE` backed by `idx_expenses_recurring_occ`.

---

## 6. API Endpoints

> **Authentication behavior note:** All `@login_required` routes redirect (`302`) to `/login` when unauthenticated or when a stale `session["user_id"]` cannot be found in SQLite. All state-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) require a valid CSRF token (`csrf_token` form field or `X-CSRFToken` / `X-CSRF-Token` header) and matching `Origin`/`Referer` when `CSRF_ENABLED` is enabled.

### Public & Authentication Routes (`routes/auth.py`)
| Method | Route | Purpose | Auth | Request Params / Body | Expected Response |
|---|---|---|---|---|---|
| `GET` | `/` | Marketing landing page (redirects to `/dashboard` if signed in) | Public | None | `200` `landing.html` or `302` `/dashboard` |
| `GET` | `/welcome` | Marketing showcase accessible even while logged in | Public | None | `200` `landing.html` |
| `GET`, `POST` | `/register` | Render registration form or create new user account | Public (redirects to `/dashboard` if logged in) | Form: `name`, `email`, `password`, `csrf_token` | `200` `register.html` (or error `200`/`429`), `302` `/login` on success |
| `GET`, `POST` | `/login` | Render login form or authenticate user session | Public (redirects to `/dashboard` if logged in) | Form: `email`, `password`, `csrf_token` | `200` `login.html` (or error `200`/`429`), `302` `/dashboard` on success |
| `GET`, `POST` | `/logout` | Clear session and sign out | Public | Form/header CSRF on `POST` | `302` `/login` |
| `GET` | `/terms` | Terms and Conditions page | Public | None | `200` `terms.html` |
| `GET` | `/privacy` | Privacy Policy page | Public | None | `200` `privacy.html` |

### Server-Rendered Workspace & Legacy Form Routes (`routes/pages.py`)
| Method | Route | Purpose | Auth | Request Params / Body | Expected Response |
|---|---|---|---|---|---|
| `GET` | `/dashboard` | Home workspace (Spending Card, compact stats, latest 5 expenses) | `@login_required` | Optional query: `period`, `start_date`, `end_date` | `200` `dashboard.html` |
| `GET` | `/expenses` | Full searchable/filterable expense ledger | `@login_required` | Optional query: `period`, `start_date`, `end_date`, `edit_expense` | `200` `expenses.html` |
| `GET` | `/transactions` | Legacy alias redirecting to `/expenses` | `@login_required` | None | `302` `/expenses` |
| `GET` | `/budgets` | Monthly Budgets & Recurring Expenses page | `@login_required` | Optional query: `period`, `start_date`, `end_date` | `200` `budgets.html` |
| `GET` | `/analytics` | Analytics, insights, SVG charts, and Monthly Recap & Calendar | `@login_required` | Optional query: `period`, `start_date`, `end_date` | `200` `analytics.html` |
| `GET` | `/profile` | Profile, avatar cropper, theme switcher, password, account deletion | `@login_required` | None | `200` `profile.html` |
| `GET`, `POST` | `/expenses/add` | Legacy form expense creation (`GET` redirects to `/expenses`) | `@login_required` | Form: `amount`, `category`, `date`, optional `title`, `description`, `payment_method` | `302` `/dashboard` or `400` `{"error": ...}` |
| `GET`, `POST` | `/expenses/<int:id>/edit` | Legacy expense edit (`GET` redirects to `/expenses?edit_expense=<id>`) | `@login_required` | Form: `amount`, `category`, `date`, optional `title`, `description`, `payment_method` | `302` `/dashboard`, `400` JSON, or `404` |
| `GET`, `POST` | `/expenses/<int:id>/delete` | Legacy form expense deletion (`GET` redirects to `/expenses`) | `@login_required` | `csrf_token` | `302` `/expenses` or `404` |

### Expenses & Receipts JSON API (`routes/expenses_api.py`)
| Method | Route | Purpose | Auth | Request Params / Body | Expected Response |
|---|---|---|---|---|---|
| `GET`, `POST` | `/api/expenses/suggest-category` | Suggest category from title & description | `@login_required` | `GET` query: `title`, `description`; `POST` JSON/form: `title`, `description` | `200` `{"suggested_category": str\|null, "category_key": str\|null}` |
| `POST` | `/api/expenses` | Create a new expense | `@login_required` | JSON/form: `amount` (required), `category` (required), `date` (`YYYY-MM-DD`, required), optional `title`, `description`, `payment_method` | `201` `{"message": "Expense added.", "expense": {...}}` or `400` |
| `GET` | `/api/expenses/<int:expense_id>` | Fetch single expense owned by user | `@login_required` | Path: `expense_id` | `200` `{"expense": {...}}` or `404` |
| `PUT`, `PATCH` | `/api/expenses/<int:expense_id>` | Full (`PUT`) or partial (`PATCH`) expense update | `@login_required` | JSON/form expense fields | `200` `{"message": "Expense updated.", "expense": {...}}`, `400`, or `404` |
| `DELETE` | `/api/expenses/<int:expense_id>` | Delete expense + receipt file, returning undo snapshot | `@login_required` | Path: `expense_id` | `200` `{"message": "Expense deleted.", "deleted_id": id, "deleted_expense": {...}}` or `404` |
| `GET` | `/api/expenses/<int:expense_id>/receipt` | Serve stored receipt image privately | `@login_required` | Path: `expense_id` | `200` binary image (`nosniff`, `Cache-Control: private, max-age=3600`) or `404` |
| `POST` | `/api/expenses/<int:expense_id>/receipt` | Upload or replace receipt image (PNG/JPEG/WebP <= 5 MB) | `@login_required` | Multipart form field `receipt` or `file` | `200` `{"message": "Receipt uploaded.", "expense": {...}, "has_receipt": true, "receipt_url": ...}` or `400`/`404` |
| `DELETE` | `/api/expenses/<int:expense_id>/receipt` | Remove attached receipt image | `@login_required` | Path: `expense_id` | `200` `{"message": "Receipt removed.", "expense": {...}, "has_receipt": false, "receipt_url": null}` or `404` |

### Analytics, Transactions & Recap JSON API (`routes/analytics_api.py`)
| Method | Route | Purpose | Auth | Request Params / Body | Expected Response |
|---|---|---|---|---|---|
| `GET` | `/api/profile/transactions` | Filtered, sorted, paginated transactions | `@login_required` | Query: `limit`/`per_page` (`1–100`, default `5`), `page` (`>=1`), `category`, `sort` (`newest`\|`amount-desc`\|`amount-asc`), `q`, `date` (`YYYY-MM-DD`), `period`, `start_date`, `end_date` | `200` `{"transactions": [...], "count", "total_count", "page", "per_page", "total_pages", "has_next", "has_prev"}` |
| `GET` | `/api/profile/summary` | Period-filtered aggregate metrics | `@login_required` | Query: `period`, `start_date`, `end_date` | `200` `{"expense_count", "total_spent", "formatted_total_spent", "avg_expense", "formatted_avg_expense", "top_category_name", "top_category_amount", "formatted_top_category_amount"}` |
| `GET` | `/api/profile/categories` | Ordered category totals and percentage shares | `@login_required` | Query: `period`, `start_date`, `end_date` | `200` `{"categories": [...], "total_spent", "formatted_total_spent"}` |
| `GET` | `/api/profile/overview` | Unified dashboard & analytics payload (summary, categories, daily/weekly/monthly timelines, insights, budgets, recurring, transactions, spending card) | `@login_required` | Query: `period`, `start_date`, `end_date`, `limit` (`1–100`, default `5`), `sort`, `q`, `date`, `month` (`YYYY-MM`) | `200` comprehensive overview JSON |
| `GET` | `/api/recap` | Monthly recap statistics and calendar day matrix | `@login_required` | Query: `month` (`YYYY-MM`, defaults to current month) | `200` `{"month", "month_label", "recap": {...}, "calendar": {...}}` |

### Budgets & Recurring JSON API (`routes/budgets_api.py`, `routes/recurring_api.py`)
| Method | Route | Purpose | Auth | Request Params / Body | Expected Response |
|---|---|---|---|---|---|
| `GET` | `/api/budgets` | Fetch monthly budget overview | `@login_required` | Query: `month` (`YYYY-MM`) | `200` budget overview JSON (`month`, `month_label`, `overall`, `items`, `warnings_count`, `exceeded_count`) |
| `POST` | `/api/budgets` | Create or upsert a category or overall (`__total__`) budget | `@login_required` | JSON/form: `category` (or `overall`/`total`/`all`/`__total__`), optional `month`, `amount_limit` | `201` `{"message": "Budget saved.", "budget": {...}, "overview": {...}}` or `400` |
| `PUT`, `PATCH` | `/api/budgets/<int:budget_id>` | Update budget limit/category/month | `@login_required` | JSON/form: `category`, `month`, `amount_limit` | `200` `{"message": "Budget updated.", "budget": {...}, "overview": {...}}`, `400`, or `404` |
| `DELETE` | `/api/budgets/<int:budget_id>` | Delete a budget | `@login_required` | Path: `budget_id` | `200` `{"message": "Budget removed.", "deleted_id", "overview": {...}}` or `404` |
| `GET` | `/api/recurring` | Materialize due rules and list all schedules + upcoming reminders | `@login_required` | None | `200` `{"items", "upcoming", "active_count", "estimated_monthly_total", "formatted_estimated_monthly_total", "newly_posted_count", "newly_posted"}` |
| `POST` | `/api/recurring` | Create a recurring expense rule | `@login_required` | JSON/form: `amount`, `category`, `frequency` (`daily`\|`weekly`\|`monthly`\|`yearly`), `start_date`, optional `description` | `201` `{"message": "Recurring expense scheduled.", "rule": {...}, "overview": {...}}` or `400` |
| `PUT`, `PATCH` | `/api/recurring/<int:rule_id>` | Update a recurring expense rule | `@login_required` | JSON/form: `amount`, `category`, `description`, `frequency`, `next_run_date`/`start_date`, `is_paused` | `200` `{"message": "Recurring schedule updated.", "rule": {...}, "overview": {...}}`, `400`, or `404` |
| `DELETE` | `/api/recurring/<int:rule_id>` | Delete a recurring rule while preserving generated expenses | `@login_required` | Path: `rule_id` | `200` `{"message": "Recurring schedule removed.", "deleted_id", "overview": {...}}` or `404` |
| `POST` | `/api/recurring/<int:rule_id>/toggle` | Pause or resume a recurring rule | `@login_required` | Path: `rule_id` | `200` `{"message": ..., "rule": {...}, "overview": {...}}` or `404` |
| `GET` | `/api/recurring/<int:rule_id>/history` | List up to 50 expenses generated by a rule | `@login_required` | Path: `rule_id` | `200` `{"rule": {...}, "history": [...], "count": int}` or `404` |

### Profile, Avatar, Theme & Account Management JSON API (`routes/profile_api.py`)
| Method | Route | Purpose | Auth | Request Params / Body | Expected Response |
|---|---|---|---|---|---|
| `GET` | `/avatars/<path:filename>` | Serve validated uploaded avatar image | Public (filename regex + `realpath` containment checked) | Path: `filename` (`avatar_<uid>_<32hex>.(png\|jpg\|webp)`) | `200` image (`max_age=86400`, `nosniff`) or `404` |
| `POST`, `PATCH`, `PUT` | `/api/profile` | Update user name, email, and optional theme | `@login_required` | JSON/form: `name`, `email`, optional `theme_preference` | `200` `{"message": "Profile updated successfully.", "user": {...}}` or `400` |
| `POST`, `PUT`, `PATCH` | `/api/profile/theme` | Persist `light`, `dark`, or `system` theme preference | `@login_required` | JSON/form: `theme_preference` (or `theme`) | `200` `{"message": ..., "theme_preference": str}` or `400` |
| `POST`, `PUT`, `PATCH` | `/api/profile/password` | Change account password (rate-limited: 10/60s) | `@login_required` | JSON/form: `current_password`, `new_password`, optional `confirm_password` | `200` `{"message": "Password updated successfully."}`, `400`, or `429` |
| `POST` / `DELETE`, `POST` | `/api/profile/delete` & `/api/profile/account` | Permanently delete user account & all files/data (rate-limited: 5/300s) | `@login_required` | JSON/form: `password` | `200` `{"message": "Account deleted successfully.", "redirect": "/login"}`, `400`, `429`, or `500` |
| `POST` | `/api/profile/avatar` | Upload/replace user profile avatar (PNG/JPEG/WebP <= 5 MB) | `@login_required` | Multipart field `avatar` or `file` | `200` `{"message": "Profile picture updated.", "profile_picture", "avatar_url", "initials"}` or `400` |
| `DELETE` | `/api/profile/avatar` | Remove custom avatar and revert to initials | `@login_required` | None | `200` `{"message": "Profile picture removed.", "profile_picture": null, "avatar_url": null, "initials"}` |

---

## 7. UI/UX Design

### Overall Design Philosophy
- **Apple-inspired dark-first financial minimalism:** Prioritizes tonal dark surfaces, crisp hairline borders, tabular numerals (`profile-tabular`), restrained system-blue accenting, and scoped translucent Liquid Glass only on floating/elevated surfaces (navigation dock, dropdowns, modals, tooltips, toast overlays, and sliding pill tracks) rather than flat content cards.

### Color Palette (`static/css/style.css`)
- **Dark Mode (Default `:root` / `html[data-resolved-theme="dark"]`):**
  - Canvas & Surfaces: `#000000` (`--paper`), `#0A0A0C` (`--paper-warm`), `#161618` (`--paper-card`), `#1C1C1E` (`--paper-elevated`), `#2C2C2E` (`--surface-tertiary`)
  - Typography: `#F5F5F7` (`--ink`), `#D1D1D6` (`--ink-soft`), `#8E8E93` (`--ink-muted`), `#636366` (`--ink-faint`)
  - Accents & Indicators: `#0A84FF` / `#409CFF` (primary system blue), `#64D2FF` (secondary cyan), `#30D158` (success), `#FF453A` (danger), `#FF9F0A` (warning)
- **Light Mode (`html[data-resolved-theme="light"]`):**
  - Surfaces: `#F2F2F7` (`--paper`), `#E5E5EA` (`--paper-warm`), `#FFFFFF` (`--paper-card`)
  - Typography: `#1C1C1E` (`--ink`), `#3A3A3C` (`--ink-soft`), `#6C6C70` (`--ink-muted`)
  - Accent: `#007AFF` / `#0066D6`
- **Category Palette (`SPENDING_CARD_PALETTE` & CSS tokens):** Distinct coordinated tokens across 11 categories (`Entertainment` purple `#BF5AF2`, `Food & Dining` orange `#FF9F0A`, `Shopping` pink `#FF375F`, `Transportation` blue `#0A84FF`, `Travel` indigo `#5E5CE6`, `Healthcare` green `#30D158`, `Education` cyan `#32D7E8`, `Bills & Utilities` yellow `#FFD60A`, `Groceries` teal `#28C7B4`, `Personal Care` coral `#FF6B5E`, `Other` gray `#8E8E93`).

### Typography
- Native system font stack (`static/css/style.css`):
  - `--font-display`: `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", system-ui, sans-serif`
  - `--font-body`: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif`

### Dark Mode Implementation
- Inline head script in `templates/base.html` resolves theme synchronously before first paint (avoiding flash of wrong theme) using server-provided `user_theme_preference` when authenticated or `localStorage['spendly_theme_preference']` when logged out, defaulting to `'dark'`.
- Switching themes in Profile or the Command Palette updates `<html data-theme-preference>`, `<html data-resolved-theme>`, `colorScheme`, `localStorage`, and persists asynchronously via `/api/profile/theme`.

### Navigation System
- **Top Utility Bar (`templates/base.html`):** Minimal sticky header featuring the `◈ Spendly` brand mark, `⌘K` Command Palette search trigger, and either Sign in / Get started pills or the user's Profile pill.
- **Floating Bottom Liquid Glass Dock (`#liquidDockShell`, `static/js/liquid_nav.js`):**
  - **Authenticated (4 tabs):** `Home` (`/dashboard`), `Expenses` (`/expenses`), `Analytics` (`/analytics`), `Profile` (`/profile`).
  - **Unauthenticated (5 tabs):** `Home` (`/`), `Sign in` (`/login`), `Join` (`/register`), `Terms` (`/terms`), `Privacy` (`/privacy`).

### Responsive Design & Interactive Components
- **Mobile Adaptation (`@media (max-width: 600px)` in `style.css`):** Transforms modals (except Command Palette) into slide-up bottom sheets with drag handles (`border-radius: 24px 24px 0 0`), compacts the top utility bar, and enables a floating action button (`#mobileFabAddExpense`) for quick expense entry.
- **Liquid Glass Interactive Elements:**
  - **Liquid Droplet Dock (`liquid_nav.js`):** Physics-based floating droplet indicator with mirrored lens strip (`#liquidDropletLensStrip`), pointer hold/drag tracking, rubber-band edge damping, velocity-scaled stretch, and smooth snap-to-tab navigation.
  - **Liquid Sliders (`liquid_controls.js`):** Reusable 1D horizontal and 2D multi-row spring-animated sliding pill controllers (`[data-liquid-slider]`) powering the period toolbar, category filter bar, expense modal category grid, recurring frequency selector, and inline theme switcher.
  - **Dynamic Spending Atmosphere Card (`spending_card.js`):** Animates 6 `@property`-registered radial gradient CSS slots (`--card-g1-*` through `--card-g6-*`), ambient glow, and sculpted orb highlights as filters or expenses change.
  - **Other Interactive Components:** SVG Donut/Daily/Weekly/Monthly charts with glass tooltips (`dashboard_charts.js`), 5-tier intensity monthly calendar (`recap_calendar.js`), `<canvas>` avatar cropper (`profile_editor.js`), and accessible Command Palette + Toast region (`main.js`).

---

## 8. Security

### Implemented Security Measures
- **Password Hashing:** Salted password hashing via `werkzeug.security.generate_password_hash` and `check_password_hash` (`routes/auth.py`, `routes/profile_api.py`).
- **Session & Cookie Hardening (`config.py`):**
  - `SESSION_COOKIE_HTTPONLY = True`, `SESSION_COOKIE_SAMESITE = "Lax"`, `PERMANENT_SESSION_LIFETIME = timedelta(days=7)`.
  - `SESSION_COOKIE_SECURE` defaults to `True` when `SPENDLY_ENV=production` / `FLASK_ENV=production`.
  - `session.clear()` executed on login (session fixation mitigation) and stale-user detection.
- **CSRF & Same-Origin Protection (`utils/security.py`, `static/js/main.js`):**
  - Cryptographic `secrets.token_urlsafe(32)` token stored in `session["_csrf_token"]` and compared with `hmac.compare_digest` on `POST`/`PUT`/`PATCH`/`DELETE`.
  - `_has_same_origin_headers()` verifies `Origin` (or `Referer` if `Origin` is absent) matches `request.host`.
  - Global `window.fetch` wrapper injects `X-CSRFToken` on same-origin mutating requests; login/register forms submit `csrf_token` hidden inputs.
- **Rate Limiting (`utils/security.py`):**
  - Thread-safe `SlidingWindowRateLimiter` protects:
    - `POST /login`: `15` attempts / `60s` per client IP.
    - `POST /register`: `10` attempts / `60s` per client IP.
    - Password updates (`/api/profile/password`): `10` attempts / `60s` per `user_id:ip`.
    - Account deletion (`/api/profile/delete`): `5` attempts / `300s` per `user_id:ip`.
- **SQL Injection & Authorization Controls (`database/db.py`, `routes/`):**
  - All SQL queries use `?` parameterized placeholders; `LIKE` searches escape `\`, `%`, `_`; `ORDER BY` uses fixed whitelist lookup (`EXPENSE_SORT_CLAUSES`).
  - All user-owned queries filter by `WHERE ... AND user_id = ?`.
- **Input, Payload & Upload Security (`config.py`, `utils/validators.py`, `utils/media.py`):**
  - `MAX_CONTENT_LENGTH = 6 MiB` globally; `5 MiB` binary cap for avatars and receipts.
  - Validates real binary magic bytes, structural markers, and dimensions (`<= 8192×8192`) for PNG/JPEG/WebP, rejecting spoofed MIME types/extensions.
  - Strict regex checks (`AVATAR_FILENAME_RE`, `RECEIPT_FILENAME_RE`), `os.path.basename()`, and `os.path.realpath()` prefix checks prevent path traversal; writes use `tempfile.mkstemp` + atomic `os.replace`.
  - Receipts are served privately only after `@login_required` and ownership check.
- **HTTP Security Headers & Error Handling (`utils/security.py`, `utils/logging_config.py`):**
  - Sets `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cache-Control: no-store` on `/api/*` and authenticated responses.
  - Custom `400`, `403`, `404`, `405`, `413`, `429`, `500`, and `Exception` handlers avoid leaking stack traces in responses; `mask_email()` masks PII in auth logs.
  - `ProxyFix` enabled in production (`app.py`) so `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Forwarded-Host` are honored behind reverse proxies.

### Missing / Incomplete Security Measures
- **CSP `'unsafe-inline'`:** `CONTENT_SECURITY_POLICY` allows `'unsafe-inline'` for both `script-src` and `style-src` due to inline `<script>` / `<style>` blocks in templates (`base.html`, `landing.html`).
- **Process-Local In-Memory Rate Limiter:** `SlidingWindowRateLimiter` stores attempts in Python process memory (`_events` dict); it resets on restart and would not synchronize across multiple Gunicorn workers or replicas (mitigated currently by running `workers = 1` in `gunicorn.conf.py`).
- **No Email Verification / Password Reset / MFA:** Account registration immediately creates active accounts without email verification, and there is no forgot-password reset flow or 2FA.
- **Public Avatar URLs by Filename:** `GET /avatars/<filename>` does not require authentication (though filenames use unguessable 128-bit random UUID hex suffixes and strict regex/path containment).
- **Hardcoded `ProxyFix(x_for=1, ...)` in Production:** Assumes exactly one trusted reverse proxy hop; multi-hop proxies or direct exposure without a proxy could allow `X-Forwarded-For` spoofing of rate-limit IPs.
- **Ephemeral `SECRET_KEY` Fallback:** If `SECRET_KEY` is omitted from environment variables, `config.py` generates a random runtime key (`secrets.token_hex(32)`), invalidating existing sessions/CSRF tokens on restarts.

---

## 9. Testing

### Framework & Configuration
- **Framework:** `pytest==8.3.5` with `pytest-flask==1.3.0`.
- **JS Execution Test:** `tests/test_liquid_nav.py` shells out to `node` (`vm` module) to run physics/drag-and-drop assertions against `static/js/liquid_controls.js` and `static/js/liquid_nav.js` (skipped if `node` is not installed).
- **Database Isolation:** All test suites monkeypatch `database.db.DB_PATH` (and upload directories where applicable) to pytest `tmp_path` SQLite files so the repository database is not used for test assertions.

### Existing Test Files (13 files, 119 collected & passing test cases)
| Test File | Test Function Count | Coverage Scope |
|---|---|---|
| `tests/test_auth.py` | 12 test functions (incl. parametrized) | Login flow, case-insensitive email login, bad passwords, session persistence, logout, stale session handling, protected route redirects |
| `tests/test_backend_hardening.py` | 6 test functions | Schema migrations (`v1`, `v2`), indexes, FK integrity, transaction rollback, auth rate limiting, password length bounds, CSRF enforcement, receipt security, upload validation, pagination |
| `tests/test_dashboard_architecture.py` | 6 test functions (incl. parametrized) | Minimalist `/dashboard` vs `/expenses` vs `/analytics` vs `/budgets` vs `/profile` separation and routing |
| `tests/test_edit_expense.py` | 6 test functions | Form & API editing, ownership checks, validation errors, legacy edit redirect |
| `tests/test_fintech_upgrades.py` | 6 test functions | Monthly budgets CRUD/thresholds, recurring expenses scheduling/materialization/pause/history, monthly recap & calendar intensity tiers |
| `tests/test_liquid_nav.py` | 6 test functions (incl. parametrized) | Floating Liquid Glass dock markup across public & authed pages, CSS/JS assets, and Node `vm` physics/gesture tests |
| `tests/test_profile.py` | 11 test functions (incl. parametrized) | Profile page rendering, summary/category/transaction APIs, multi-user isolation, stale session clearing |
| `tests/test_profile_edit_and_avatar.py` | 6 test functions (incl. parametrized) | Profile detail updates, PNG/JPEG/WebP avatar uploads, replace/delete cleanup, malformed/oversized file rejection, auth isolation |
| `tests/test_registration.py` | 6 test functions (incl. parametrized) | Registration form rendering, user creation, field validation, case-insensitive duplicate email handling, `IntegrityError` handling |
| `tests/test_spending_card.py` | 6 test functions | Spending Atmosphere Card proportional slot composition, all category color palettes, single-category dominance, period recalculation |
| `tests/test_theme.py` | 5 test functions | Dominant category theme resolution, income exclusion, period filtering theme updates, CSS theme coverage |
| `tests/test_ui_redesign.py` | 6 test functions | Dark-first defaults, theme switching, Liquid Glass dock & utility header, native grouped transaction lists, `prefers-reduced-motion`, weekly expense analytics |
| `tests/test_ux_and_expenses_api.py` | 8 test functions | Expense CRUD API, `LIKE` search & wildcard escaping, delete undo snapshot, day filtering, insights, scroll choreography, command palette & mobile polish |

### Executing the Test Suite
```bash
source .venv/bin/activate
pytest
```
- **Verified result on current `HEAD`:** `119 passed in 31.11s` (`.venv/bin/pytest -q`).

### Testing Limitations
- **Module-Import Side Effect:** Importing `app` in test files runs `create_app()` once against the default `database.db.DB_PATH` (`spendly.db`) before fixtures monkeypatch `DB_PATH` to `tmp_path` (causing `spendly.db` WAL/migration activity if not initialized).
- **Disabled Security Flags in Some Fixtures:** `test_backend_hardening.py` explicitly toggles `CSRF_ENABLED` and `RATE_LIMIT_ENABLED` off by default in its fixture and enables them selectively per test, because Flask `TESTING = True` disables both by default in `utils/security.py`.
- **No Live Browser E2E Suite:** Frontend CSS/HTML/DOM structure is tested via Jinja responses and Node `vm` simulation (`test_liquid_nav.py`), without Playwright/Selenium browser rendering tests.

---

## 10. Installation and Setup

### Prerequisites
- **Python 3.12** (`.python-version` specifies `3.12`)
- **pip** (bundled with Python venv)
- **Git**
- **Node.js** *(optional; needed only if running the JS physics assertions inside `tests/test_liquid_nav.py` without skipping)*

### 1. Clone the Repository
```bash
git clone https://github.com/pixelvector007/spendly.git
cd spendly
```

### 2. Create & Activate Virtual Environment
*(Note: The repository currently tracks a local `.venv` folder in git; on non-macOS systems or clean setups, create a fresh venv instead.)*
```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables
Inspected directly from `config.py`:
- `SECRET_KEY` — Cryptographic signing key for Flask sessions & CSRF tokens *(recommended in all environments; required for persistent sessions in production)*.
- `SPENDLY_ENV` *(or `FLASK_ENV`)* — Set to `production` for production mode (disables debug, sets `SESSION_COOKIE_SECURE=True`, enables structured logs and `ProxyFix`). Defaults to `development`.
- `FLASK_DEBUG` — `true` / `1` / `yes` / `on` to enable debug mode in non-production (`false` by default; forced `False` when `SPENDLY_ENV=production`).
- `SESSION_COOKIE_SECURE` — Override cookie `Secure` flag (`true` by default in production, `false` in development so `http://127.0.0.1` works locally).
- `PORT` — HTTP port (defaults to `5001` in `config.py` and `gunicorn.conf.py`).

Example local shell exports (generate your own random secret):
```bash
export SPENDLY_ENV=development
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
export PORT=5001
```

### 5. Database Initialization
No manual CLI migration command is needed: `create_app()` in `app.py` automatically runs `init_db()` (creates tables + runs `database/migrations.py` `v1` and `v2`) and `seed_db()` (seeds sample demo data only when `users` is empty) on application startup.

### 6. Run the Development Server
```bash
python app.py
```
Access the app at `http://127.0.0.1:5001`.

### 7. Run Production Server Locally (Gunicorn)
```bash
gunicorn app:app
```
Reads `gunicorn.conf.py` (`bind = 0.0.0.0:$PORT`, `worker_class = "gthread"`, `workers = 1`, `threads = 4`).

### 8. Run Tests
```bash
pytest
```

---

## 11. Project Structure

Excluded generated/local directories: `.venv/`, `__pycache__/`, `.pytest_cache/`, `.git/`, `spendly.db*`, `uploads/`, and `.DS_Store`.

```text
expense-tracker/
├── .python-version                 # Pins Python 3.12 for Railway / Railpack builds
├── .railwayignore                  # Excludes .venv, local SQLite DB/WAL files, uploads, and tests from Railway upload
├── .gitignore                      # Git ignore rules (venv/, expense_tracker.db, __pycache__/, .env, uploads/, etc.)
├── AGENTS.md                       # Repository guidance and conventions for coding agents
├── Procfile                        # Process entrypoint for production (`web: gunicorn app:app`)
├── app.py                          # Flask application factory, ProxyFix wiring, teardown, and dev entrypoint
├── config.py                       # Environment-driven configuration (SECRET_KEY, SPENDLY_ENV, cookies, upload limit)
├── gunicorn.conf.py                # Gunicorn server settings (0.0.0.0:$PORT, gthread, 1 worker, 4 threads)
├── requirements.txt                # Pinned Python dependencies (Flask, Werkzeug, Gunicorn, pytest, pytest-flask)
├── database/
│   ├── __init__.py                 # Database package marker
│   ├── db.py                       # SQLite connection lifecycle, DDL, seeding, parameterized queries & scheduler
│   └── migrations.py               # Idempotent versioned SQL migrations (v1 legacy columns, v2 performance indexes)
├── routes/
│   ├── __init__.py                 # Routes package marker
│   ├── analytics_api.py            # /api/profile/transactions, summary, categories, overview, and /api/recap
│   ├── auth.py                     # Landing, welcome, login, register, logout, terms, privacy routes
│   ├── budgets_api.py              # /api/budgets CRUD endpoints
│   ├── expenses_api.py             # /api/expenses CRUD, smart category suggestion, and receipt endpoints
│   ├── pages.py                    # Authenticated workspace pages & legacy HTML form handlers
│   ├── profile_api.py              # Profile update, theme, password, account deletion, and avatar serving/upload
│   └── shared.py                   # @login_required, request-cached auth lookup, global template context processor
├── services/
│   ├── __init__.py                 # Services package marker
│   ├── analytics_service.py        # Spending Card slot math, insights engine, timelines, recap calendar matrix
│   ├── budget_service.py           # Monthly budget spend tracking and status computation
│   ├── expense_service.py          # Transaction serialization and paginated listing service
│   └── recurring_service.py        # Recurring schedule formatting, auto-materialization wrapper, burn estimation
├── utils/
│   ├── __init__.py                 # Utils package marker
│   ├── formatting.py               # Initials, readable date formatting, avatar/receipt URL builders
│   ├── logging_config.py           # Email PII masking and environment-aware logging setup
│   ├── media.py                    # Strict binary image parser/validator (PNG/JPEG/WebP) and atomic file writes
│   ├── money.py                    # Exact Decimal currency arithmetic and INR formatting (₹, ₹k, ₹L)
│   ├── security.py                 # Sliding-window rate limiter, CSRF verification, headers, global error handlers
│   └── validators.py               # Form/JSON validation, period & month resolvers, keyword category classifier
├── templates/
│   ├── base.html                   # Shared layout, theme pre-paint script, top bar, Liquid Glass dock, command palette
│   ├── landing.html                # Public landing hero, interactive mockup, scroll story showcase, video modal
│   ├── login.html                  # Sign-in form
│   ├── register.html               # Registration form with client password strength indicator
│   ├── dashboard.html              # Home workspace (Spending Card, compact summary, latest 5 expenses)
│   ├── expenses.html               # Full searchable, filterable, paginated expense ledger
│   ├── analytics.html              # Insights, SVG charts (donut/daily/weekly/monthly), Monthly Recap & Calendar
│   ├── budgets.html                # Monthly budgets & recurring expense manager UI
│   ├── profile.html                # Account details, canvas avatar cropper, theme switcher, password & deletion
│   ├── terms.html                  # Terms and Conditions page
│   ├── privacy.html                # Privacy Policy page
│   └── partials/
│       ├── expenses_section.html   # Reusable date-grouped expense list, search, sort, category filters
│       ├── financial_modals.html   # Modals for expense detail/form, budgets, recurring rules/history, receipt lightbox
│       ├── financial_scripts.html  # JSON hydration tags and financial JS bundle imports
│       ├── macros.html             # Reusable SVG category_icon macro
│       └── period_toolbar.html     # Liquid slider time-period selector & custom date range inputs
├── static/
│   ├── css/
│   │   ├── style.css               # Global tokens (dark/light/category palettes), Liquid Glass surfaces, dock, modals
│   │   ├── landing.css             # Marketing landing page, hero mockup, and story showcase styles
│   │   ├── dashboard.css           # Minimalist Home dashboard, compact flow strip, and quick action styles
│   │   └── profile.css             # Workspace cards, Spending Card, charts, calendar, budgets, recurring, profile styles
│   └── js/
│       ├── main.js                 # CSRF fetch interceptor, theme sync, scroll choreography, toast system, ⌘K palette
│       ├── liquid_controls.js      # Spring-physics 1D/2D Liquid Slider controller (`SpendlyLiquidSlider`)
│       ├── liquid_nav.js           # Physics-driven draggable floating Liquid Glass dock (`SpendlyLiquidNav`)
│       ├── spending_card.js        # Dynamic radial mesh gradient card & orb controller
│       ├── dashboard_charts.js     # Interactive SVG donut, daily, weekly, monthly charts & tooltips
│       ├── expenses_manager.js     # Expense CRUD, search/filter/sort, receipts, undo delete, category suggestion
│       ├── budgets_manager.js      # Monthly budget CRUD, month stepping, and live bar updates
│       ├── recap_calendar.js       # Monthly recap metrics, intensity calendar grid, and day drilldown panel
│       ├── recurring_manager.js    # Recurring schedule CRUD, pause/resume, and occurrence history modal
│       └── profile_editor.js       # Profile details editing, canvas avatar cropper, password & account deletion
└── tests/                          # 13 pytest test suites covering auth, security, APIs, UI, budgets, and JS physics
```

*(Also present in the repository under `.agents/` are internal agent specs, plans, and skills used during incremental development.)*

---

## 12. Future Improvements

### Planned / Partially Integrated Features
- **Expose `/budgets` in Primary Navigation:** Add a `Budgets` item to the floating Liquid Glass dock (`templates/base.html`) and the Command Palette (`static/js/main.js`) so users can discover and navigate to the implemented `/budgets` workspace without typing the URL manually.
- **Replace Landing Video Modal Placeholder:** Update the embedded YouTube URL in `templates/landing.html` (`#howItWorksVideo`) with an actual Spendly product walkthrough video.
- **CSV / Data Export:** Add expense ledger export (CSV/JSON) for user backups (referenced as good user practice in `templates/terms.html`).

### Technical Improvements
- **Configurable `DB_PATH` & `UPLOAD_DIR` via Environment Variables:** Allow setting database and upload storage paths via `Config` / environment variables (e.g., to mount a persistent Railway Volume or separate test/prod paths cleanly).
- **PostgreSQL Support & Persistent Object Storage:** Abstract `database/db.py` to support PostgreSQL (plus S3-compatible storage for avatars/receipts) for multi-replica scaling without ephemeral container storage loss.
- **Avoid Import-Time DB Side Effects:** Move `init_db()` / `seed_db()` into an explicit Flask CLI command or opt-in startup hook when `TESTING` isn't active, preventing test collection from touching `spendly.db`.
- **Clean Up Repository Tracking & Outdated Docs:** Untrack `.venv/` and `spendly.db` from git, update `.gitignore` to ignore `.venv/`, `spendly.db*`, and `uploads/`, and align `AGENTS.md` with the current architecture (system fonts instead of Google Fonts, `spendly.db` instead of `expense_tracker.db`, and implemented routes).

### Performance Improvements
- **Exact Fixed-Point / Integer Paise Storage in SQLite:** Store monetary amounts as `INTEGER` paise (or `NUMERIC` text) in SQLite instead of `REAL` so SQL `SUM(amount)` aggregations avoid IEEE-754 floating-point drift before reaching `Decimal` serialization.
- **Client Asset Bundling / Minification:** Minify large CSS/JS files (`static/css/profile.css` at 5,239 lines; `static/js/expenses_manager.js` at 2,705 lines) and avoid polling recurring materialization on every `build_financial_overview()` call.

### Security Improvements
- **Remove `'unsafe-inline'` from CSP:** Move inline scripts in `templates/base.html` and `templates/landing.html` into external static JS files (or use per-request CSP nonces) so `script-src` and `style-src` can drop `'unsafe-inline'`.
- **Distributed Rate Limiting:** Back `SlidingWindowRateLimiter` with Redis or persistent storage so rate limits survive restarts and scale across multiple Gunicorn workers.
- **Email Verification & Password Reset Flow:** Add token-based email verification and secure password recovery.
- **Authenticated Avatar Serving (Optional):** Gate `/avatars/<filename>` behind `@login_required` or cache-control privacy rules if stricter avatar privacy is desired.

---

## 13. Known Limitations

1. **`/budgets` Route Is Unlinked in UI Navigation:** `routes/pages.py` implements `/budgets`, and `templates/budgets.html` + `budgets_manager.js` + `recurring_manager.js` work end-to-end, but neither the floating Liquid Glass dock (`templates/base.html`) nor `buildDefaultCommands()` in `static/js/main.js` links to `/budgets`. Users can only reach it by navigating directly to `/budgets`.
2. **Placeholder Landing Modal Video:** In `templates/landing.html` (line 272), the `"See how it works"` modal embeds a placeholder YouTube video (`dQw4w9WgXcQ`) rather than an actual Spendly product demo.
3. **Ephemeral SQLite & Local File Storage on Container Platforms:** `database/db.py` hardcodes `DB_PATH` to `spendly.db` in the project directory, and `utils/media.py` stores avatars/receipts under `uploads/`. On container platforms without an attached persistent volume (such as the default Railway deployment), runtime writes reset on container restarts or redeploys.
4. **Single-Process Constraints:** Because SQLite is file-based and `SlidingWindowRateLimiter` (`utils/security.py`) stores attempts in process-local memory, `gunicorn.conf.py` intentionally limits Gunicorn to `workers = 1` (`threads = 4`).
5. **SQLite `REAL` Column Storage:** SQLite schema columns `expenses.amount` and `budgets.amount_limit` are `REAL` (64-bit IEEE float), even though Python services convert values to `Decimal` (`utils/money.py`). Very large sums in SQL `SUM(amount)` occur in float before Python quantization.
6. **Repository Tracks `.venv/` and `spendly.db`:** Git history tracks `.venv/` (platform-specific macOS binaries) and `spendly.db`, while `.gitignore` ignores `venv/` and `expense_tracker.db` rather than `.venv/` and `spendly.db*`. (`.railwayignore` excludes `.venv/` and `spendly.db*` during Railway uploads.)
7. **Stale Project Documentation in `AGENTS.md`:** `AGENTS.md` reflects an early project scaffold (describing routes as stubs, Google Fonts, and `expense_tracker.db`) rather than the current multi-module application.

---

## 14. Additional Technical Notes

- **Auto-Generated Expense Titles:** When an expense `title` is omitted on creation/update, `generate_default_expense_title()` (`database/db.py`) builds a clean title from the first ~56 characters of `description` (word-boundary truncated and capitalized) or falls back to category-mapped titles (e.g., `"Food & Dining Expense"`, `"General Expense"`).
- **Idempotent Recurring Catch-Up Scheduler:** `process_due_recurring_expenses()` anchors monthly occurrences to `start_date`'s day-of-month (`anchor_day`), clamping shorter months (e.g., 31st -> Feb 28/29), advancing up to 366 missed steps per run without duplicating entries thanks to `INSERT OR IGNORE` and the partial unique index `idx_expenses_recurring_occ`. Deleting a recurring rule preserves all previously generated expenses by nulling `recurring_id` and `recurring_occurrence_date`.
- **Legacy `"Income"` Safety Filter:** All expense queries (`_build_expense_filters`) explicitly exclude rows where `LOWER(TRIM(category)) = 'income'` or `amount <= 0`, and validators reject `"income"` as an expense or budget category—preserving compatibility with older databases that previously mixed income rows into `expenses`.
- **Budget Overall Fallback Semantics (`services/budget_service.py`):** If no explicit overall monthly budget (`__total__`) is configured for a month, `build_budget_overview()` falls back to summing all category budget limits for that month (`Combined Category Budgets`) to compute an aggregate status indicator.
- **Backward Compatibility Exports (`app.py`):** `app.py` preserves `__all__` exports (`AVATAR_UPLOAD_DIR`, `RECEIPT_UPLOAD_DIR`, `_validate_avatar_image`, `get_user_by_email`, `login_required`, `session`, `suggest_expense_category`) so tests and external callers referencing module-level attributes continue working after the modular refactor into `routes/`, `services/`, and `utils/`.
- **Production Deployment Status:** Currently configured for Railway Railpack (`Procfile`, `gunicorn.conf.py`, `.python-version`, `.railwayignore`), with `SPENDLY_ENV=production`, `SECRET_KEY`, and `ProxyFix` enabled.
