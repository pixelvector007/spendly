# Spec: Backend Routes for Profile Page

## Overview
This feature connects the Spendly profile page (`GET /profile`) to real SQLite queries in `database/db.py`, replacing the temporary `SYNTHETIC_PROFILE_EXPENSES` data added during Step 4's UI-first build. Once implemented, each authenticated user sees their own account details, spending summary metrics (total spent, transaction count, top category), 5 most recent transactions, and full category breakdown computed directly from the `expenses` table in `spendly.db` (including the 8 seeded expenses for `demo@spendly.com` and clean empty states for newly registered users with no expenses yet).

## Depends on
- **Step 01 — Database Setup** (`.agents/specs/01-database-setup.md`): Requires `get_db()`, `init_db()`, `seed_db()`, and the `users` and `expenses` tables in `database/db.py`.
- **Step 02 — Registration** (`.agents/specs/02-registration.md`): Requires user creation in `users` so newly registered accounts can be tested with zero expenses.
- **Step 03 — Login and Logout** (`.agents/specs/03-login-and-logout.md`): Requires `session["user_id"]`, `login_required`, and `get_user_by_id()` in `database/db.py`.
- **Step 04 — Profile Page Design** (`.agents/specs/04-profile-page-design.md`): Requires `templates/profile.html`, `static/css/profile.css`, and the `/profile` route contract.

## Routes
- `GET /profile` — Query the authenticated user (`users`) and their personal expense summary, category breakdown, and 5 most recent expenses (`expenses` filtered by `user_id = session["user_id"]`) from SQLite and render `templates/profile.html`; redirect unauthenticated requests to `/login`, and clear stale sessions if the user no longer exists — logged-in only (existing route, updated from synthetic data to database-backed queries).

## Database changes
No database changes.

Verified against `database/db.py`: the `users` table (`id`, `name`, `email`, `password_hash`, `created_at`) and `expenses` table (`id`, `user_id`, `amount`, `category`, `date`, `description`, `created_at`, with `FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`) already contain all columns needed. Add parameterized query helper functions in `database/db.py` (for example `get_user_expense_summary(user_id)`, `get_user_category_breakdown(user_id)`, and `get_recent_expenses_by_user(user_id, limit=5)`) so all SQL stays out of `app.py`.

## Templates
- **Create:** None
- **Modify:**
  - `templates/profile.html` — Render clean server-side empty states when `recent_expenses` or `categories` is empty (e.g., for newly registered users with 0 expenses), while preserving all existing layout sections, CSS variable classes, and interactive filter/sort/modal hooks without adding any inline `style=` attributes or hardcoded hex colors.

## Files to change
- `database/db.py` — Add parameterized `SELECT` query helpers scoped by `user_id` to retrieve a user's recent expenses (ordered by `date DESC, id DESC`), aggregate totals/count, and per-category breakdown (ordered by total descending, then category name).
- `app.py` — Remove `SYNTHETIC_PROFILE_EXPENSES` and `_build_synthetic_profile_data()`, and update `profile()` (and helper functions such as `_build_profile_data(user_id)`) to assemble template context from the new `database/db.py` helpers.
- `templates/profile.html` — Handle empty `recent_expenses` and `categories` lists gracefully with accessible empty-state markup.
- `static/css/profile.css` — Style the empty-state message(s) if needed using existing CSS variables only (no hardcoded hex values).
- `tests/test_profile.py` — Update existing profile assertions from synthetic data (`₹3,800.00`) to real database-backed behavior: verify `demo@spendly.com` renders totals from the 8 seeded expenses (`₹7,069.00`, `8` transactions, top category `Shopping`), verify newly registered users with 0 expenses render `₹0.00`, `0` transactions, `"No expenses yet"`, and empty states, and verify strict per-user data isolation (`expenses` inserted for one user never appear on another user's `/profile`).

## Files to create
None.

## New dependencies
No new dependencies.

## Rules for implementation
- No SQLAlchemy or ORMs
- Parameterised queries only
- Passwords hashed with werkzeug
- Use CSS variables — never hardcode hex values
- All templates extend `base.html`
- Keep all SQL queries inside `database/db.py` rather than writing raw SQL in `app.py` or templates
- Scope every `expenses` query strictly with `WHERE user_id = ?` using `session["user_id"]` so users can never view another user's records
- Never include `style="..."` or `style='...'` attributes or hardcoded hex colors in `templates/profile.html` or `static/css/profile.css`
- Never expose `password_hash` in template context, session data, or rendered HTML
- Preserve `PRAGMA foreign_keys = ON` on every connection returned by `get_db()`

## Definition of done
- [ ] `SYNTHETIC_PROFILE_EXPENSES` is removed from `app.py` and `/profile` reads exclusively from `spendly.db` via `database/db.py`.
- [ ] Logging in as `demo@spendly.com` (`demo123`) and visiting `GET /profile` returns HTTP 200 and displays the real seeded totals (`₹7,069.00`, `8` transactions, top category `Shopping`), the 5 most recent seeded expenses ordered newest-first, and all 7 seeded categories in the breakdown.
- [ ] Registering a brand-new user, logging in, and visiting `GET /profile` returns HTTP 200 and displays `₹0.00` total spent, `0` transactions, `"No expenses yet"`, and clean empty states without errors or zero-division issues.
- [ ] Inserting expenses into `spendly.db` for User A changes `/profile` metrics and rows only for User A and does not affect User B's `/profile`.
- [ ] Visiting `GET /profile` while logged out still redirects to `/login`, and stale `session["user_id"]` values still clear the session and redirect to `/login`.
- [ ] `pytest` passes all tests in `tests/test_auth.py`, `tests/test_registration.py`, and `tests/test_profile.py` (including `test_profile_css_and_template_enforce_design_rules`).
