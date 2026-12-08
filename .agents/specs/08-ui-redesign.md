# Spec: UI and Visual Identity Redesign

## Overview
Step 08 completely redesigns Spendly’s UI and visual identity across both public and authenticated pages, taking inspiration from Apple’s iOS 26 Liquid Glass, Apple Wallet, and Apple Settings interfaces. It replaces the current Graphite+Emerald palette, redundant dual navigation (top navbar + bottom dock), HTML table transaction layout, and heavy visual cards with a cohesive dark-first charcoal and near-black aesthetic, a single restrained Apple System Blue accent (`#0A84FF`), subtle green/red financial indicators, an SF Pro-inspired system typography stack, a unified floating Liquid Glass navigation dock, a Wallet-style minimalist homepage (`/dashboard`), a native date-grouped transaction list (`/transactions`), and Apple Settings-style account/preferences views (`/profile`), while keeping all existing SQLite persistence, APIs, authentication, and CRUD capabilities intact.

## Depends on
- **Step 01 — Database Setup** (`.agents/specs/01-database-setup.md`): Existing SQLite schema and connection helpers in `database/db.py`.
- **Step 02 — Registration** (`.agents/specs/02-registration.md`): User registration flow and validation contract.
- **Step 03 — Login and Logout** (`.agents/specs/03-login-and-logout.md`): Authenticated Flask session and `login_required` guard.
- **Step 04 — Profile Page Design** (`.agents/specs/04-profile-page-design.md`): Profile layout and zero-hex / no-inline-style conventions.
- **Step 05 — Backend Routes for Profile Page** (`.agents/specs/05-backend-routes-for-profile-page.md`): Real database-backed profile and overview APIs.
- **Step 06 — Add Expense** (`.agents/specs/06-add-expense`) & **Step 07 — Edit Expense** (`.agents/specs/07-edit-expense`): Existing expense creation/editing validation and ownership enforcement.
- Existing dashboard, transactions, budgets, recurring expenses, analytics, receipts, and theme persistence routes already implemented in `app.py` and `database/db.py`.

## Routes
No new routes.

All existing page routes (`/`, `/welcome`, `/register`, `/login`, `/logout`, `/dashboard`, `/transactions`, `/budgets`, `/analytics`, `/profile`, `/terms`, `/privacy`, `/expenses/<int:id>/edit`) and JSON API endpoints (`/api/profile*`, `/api/budgets*`, `/api/recurring*`, `/api/recap`, `/api/expenses*`) remain unchanged in URL path, authentication requirements, and response contracts.

## Database changes
No database changes.

Verified against `database/db.py`: the `users` (`id`, `name`, `email`, `password_hash`, `profile_picture`, `theme_preference`, `created_at`), `expenses` (`id`, `user_id`, `title`, `amount`, `category`, `date`, `description`, `payment_method`, `receipt_filename`, `recurring_id`, `recurring_occurrence_date`, `created_at`, `updated_at`), `budgets`, and `recurring_expenses` tables already store all data needed for the redesigned UI, including persisted user theme preferences (`light`, `dark`, `system`).

## Templates
- **Create:** None
- **Modify:**
  - `templates/base.html` — Remove the traditional multi-link sticky top `.navbar` (`nav-shell` with duplicate `Home | Transactions | Budgets | Analytics` links, inline theme switcher buttons, and account dropdown) and replace it with:
    1. A minimal contextual top utility header (compact Spendly brand mark, current context/search trigger `⌘K`, and discreet sign-in/sign-up links when logged out — no traditional website navbar).
    2. A single unified floating Liquid Glass navigation dock (`#liquidDockShell` / `#liquidDock`) with sliding glass droplet (`#liquidDroplet`) across **Home** (`/dashboard`), **Transactions** (`/transactions`), **Budgets** (`/budgets`), **Analytics** (`/analytics`), and **Profile** (`/profile`) when authenticated (and Home, Sign in, Join, Terms, Privacy when logged out), adapting smoothly into an iOS-native bottom floating tab bar on mobile/tablet.
    3. Dark-first theme resolution in the pre-paint `<script>` (unauthenticated visitors without a stored choice default to `dark`; `light`, `dark`, and `system` remain supported when persisted via Profile).
    4. Remove Google Fonts `<link>` tags so typography uses the native SF Pro / system font stack cleanly with zero external font latency.
    5. Restyle `#commandPaletteModal`, `#spendlyToastRegion`, and `footer` to match the dark-first Liquid Glass system.
  - `templates/dashboard.html` — Redesign as an ultra-minimal Apple Wallet-inspired Home screen:
    - Compact greeting header + primary quick actions (`+ Expense`, `+ Income`) and clean period toolbar (`period_toolbar.html`).
    - Dominant **Total Balance** hero section with large tabular SF Pro display figure, restrained net surplus/deficit pill, and clean **Total Income** / **Total Expenses** summary pair.
    - **Recent Transactions** (strictly capped at the latest 5 entries) rendered as a clean native grouped list (matching the redesigned row component with category indicator, concise title/metadata, and tabular right-aligned amount + click/tap to open `#txDetailModal`), plus a quiet `"View all"` link to `/transactions`.
    - Remove `#categoryBreakdownSection` / `#monthlyTrendSvg` from `dashboard.html` so all charts live exclusively in `/analytics`. Keep monthly budgets completely off the homepage.
  - `templates/transactions.html` and `templates/partials/transactions_section.html` — Replace `<table class="profile-table">` with a native-feeling grouped transaction list (`.tx-grouped-list` / `.tx-date-group`) featuring:
    - Minimalistic date group separators (e.g., `Today`, `Yesterday`, or `MMM D, YYYY`).
    - Distinct squircle/circular category icon indicators (`category_icon` macro), clean title + secondary payment method / note / receipt metadata, and tabular amounts (restrained green for income, crisp white/neutral or restrained red for expenses).
    - Smooth row hover/tap states opening `#txDetailModal`, with quiet inline edit/delete triggers.
    - Liquid Glass search input, sort popover (`#txSortDropdown`), type segmented control (`All`, `Expenses`, `Income`), and category filter chips.
  - `templates/budgets.html` — Redesign Monthly Budgets and Recurring Expenses using clean Apple Wallet / Settings inset containers: overall monthly progress bar, concise category limit cards, restrained warning/exceeded callout, upcoming recurring strip, and clean recurring schedule rows with pause/resume, history, edit, and delete controls.
  - `templates/analytics.html` — Redesign the Spending Atmosphere visual, Insights pills, Donut/Daily/Monthly SVG charts, proportional category breakdown, and Monthly Recap & Calendar into the refined dark-first charcoal palette with muted category accents (removing flashy neon/purple-blue gradients while keeping full chart interactivity and day filtering).
  - `templates/profile.html` — Redesign in the Apple Settings inset grouped-list aesthetic: clean centered/compact profile header (avatar upload/crop trigger, name, email, member-since), grouped `Personal Information`, `Preferences & Appearance` (with Light / Dark / System sliding segmented control), `Account Security` (password update), and `Account Management` (Sign out & Delete Account). All profile/settings features stay inside `/profile`.
  - `templates/partials/period_toolbar.html` — Refine the sliding segmented period selector (`All Time`, `Today`, `This Week`, `This Month`, `Last Month`, `This Year`, `Custom Range`) and custom date range popover as compact Liquid Glass controls that scroll/adapt cleanly on narrow screens.
  - `templates/partials/financial_modals.html` — Restyle all dialogs (`#txDetailModal`, `#expenseFormModal`, `#budgetModal`, `#recurringModal`, `#recurringHistoryModal`, `#receiptLightboxModal`) and `#mobileFabAddExpense` as cohesive translucent Liquid Glass sheets/popovers with clear typography hierarchy, sliding selectors, and smooth open/close transitions.
  - `templates/landing.html`, `templates/login.html`, `templates/register.html`, `templates/terms.html`, `templates/privacy.html` — Redesign the landing page, auth flows, and legal pages to share the dark-first Apple aesthetic (clean charcoal hero, minimal interactive Liquid Glass product preview, focused glass auth forms with intact error/strength UX, and readable typography-first legal sections).

## Files to change
- `static/css/style.css` — Redefine `:root` and `html[data-resolved-theme="dark"]` / `html[data-resolved-theme="light"]` design tokens:
  - Dark-first near-black/charcoal canvas & surface steps (`#000000`, `#0B0B0D`, `#141416`, `#1C1C1E`, `#2C2C2E`), soft white/muted neutral ink (`#F5F5F7`, `#A1A1A6`, `#6E6E73`), hairline translucent borders, single Apple System Blue accent (`#0A84FF` / `#409CFF`), restrained financial green (`#30D158`) and red (`#FF453A`), and muted calibrated category colors.
  - SF Pro-first typography tokens (`-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif`) with `font-variant-numeric: tabular-nums` for financial figures.
  - Scoped Liquid Glass surface classes (applied strictly to floating dock, segmented controls, dropdowns/menus, modals/popovers, and floating action buttons — keeping content cards/lists flat, crisp, and legible).
  - Unified floating dock styles, minimal contextual top bar styles, command palette, toast, auth, legal, and `prefers-reduced-motion` rules.
- `static/css/dashboard.css` — Wallet-style homepage layout, date-grouped native transaction list styling (replacing `table` layout rules), budgets/recurring inset list styles, and analytics/calendar styling using CSS variables only (zero hex colors).
- `static/css/profile.css` — Apple Settings grouped row lists, profile header, avatar cropper, and modal sheet refinements using CSS variables only (zero hex colors).
- `static/css/landing.css` — Dark-first minimalist landing page hero, preview showcase, features, CTA, and video modal using CSS variables from `style.css` (zero hardcoded hex colors).
- `templates/base.html` — Unified floating Liquid Glass dock, minimal contextual top bar, dark-first hydration script, and native font stack.
- `templates/dashboard.html` — Minimalist Wallet homepage (Balance + Income/Expenses + Quick Actions + Recent 5 Transactions; no charts, no budgets).
- `templates/transactions.html` & `templates/partials/transactions_section.html` — Native date-grouped transaction list with category indicators, filter/sort Liquid Glass controls, and detail sheet trigger.
- `templates/budgets.html` — Redesigned Budgets & Recurring layout.
- `templates/analytics.html` — Redesigned Analytics, Spending Atmosphere, and Recap Calendar layout.
- `templates/profile.html` — Apple Settings-style Profile & Preferences layout.
- `templates/partials/period_toolbar.html` — Refined Liquid Glass sliding period selector.
- `templates/partials/financial_modals.html` — Liquid Glass modal sheets, forms, receipt viewer, and floating action button.
- `templates/landing.html`, `templates/login.html`, `templates/register.html`, `templates/terms.html`, `templates/privacy.html` — Redesigned public and auth views.
- `static/js/expenses_manager.js` — Update transaction DOM generation, filtering, and sorting (`renderTransactions`, `applyFilterAndSort`, `getRows`, `extractTxFromRow`) to manage date-grouped `.tx-date-group` containers and `.tx-row` items instead of `<tbody>`/`<tr>` table rows, and safely skip chart rendering on `/dashboard` when chart elements are absent.
- `static/js/dashboard_charts.js` & `static/js/spending_card.js` — Harmonize SVG chart colors and Spending Visual gradients with the new CSS variable tokens (`--accent`, `--success`, `--danger`, `--cat-*`) and guard optional DOM hooks on `/dashboard`.
- `static/js/liquid_nav.js`, `static/js/liquid_controls.js`, `static/js/main.js` — Refine floating dock positioning, sliding pill transitions, dropdown/modal animations, and reduced-motion guards after removing the top `.navbar`.
- `static/js/profile_editor.js`, `static/js/budgets_manager.js`, `static/js/recap_calendar.js`, `static/js/recurring_manager.js` — Align DOM selectors with updated Apple-style markup while preserving all existing behaviors.
- `app.py` — Update default unauthenticated `user_theme_preference` context or helper only if needed for dark-first rendering while preserving all existing routes, validation, SQL queries via `database/db.py`, and JSON API contracts.
- `tests/test_theme.py`, `tests/test_liquid_nav.py`, `tests/test_profile.py`, `tests/test_dashboard_architecture.py`, `tests/test_fintech_upgrades.py` — Update CSS/HTML selector assertions that previously checked for the removed top `.navbar` (`data-liquid-slider="nav"`), `#monthlyTrendSvg` on `/dashboard`, `<tr class="tx-row` table tags, or legacy Graphite+Emerald hex literals in `style.css`, while keeping all backend, security, auth, isolation, budget, recurring, receipt, and zero-hex/no-inline-style assertions passing.

## Files to create
- `tests/test_ui_redesign.py` — Automated tests verifying dark-first palette tokens, scoped Liquid Glass CSS rules, unified floating dock navigation (Home, Transactions, Budgets, Analytics, Profile) without a traditional top navbar, minimalist Wallet homepage (balance + income/expenses + 5 recent transactions, no budgets or charts), date-grouped native transaction markup (no `<table>` layout on transactions), Apple Settings-style profile layout, zero hardcoded hex colors in modular CSS/templates, and `prefers-reduced-motion` support.

## New dependencies
No new dependencies.

## Rules for implementation
- No SQLAlchemy or ORMs — use raw `sqlite3` via `database/db.py` only.
- Parameterised queries only — never string-format values into SQL.
- Passwords hashed with werkzeug (`generate_password_hash` / `check_password_hash`).
- Use CSS variables — never hardcode hex values in `profile.css`, `dashboard.css`, `landing.css`, or any HTML template; define all palette tokens centrally in `static/css/style.css`.
- All templates extend `base.html`.
- No inline `style="..."` or `style='...'` attributes in HTML templates.
- Apply Liquid Glass effects selectively: only on navigation dock/bars, floating controls, segmented controls, interactive menus/dropdowns, modals/sheets/popovers, and floating action buttons; keep primary content surfaces (balance overview, transaction rows, forms, settings rows, legal copy) clean and solid/flat-tonal for high legibility.
- Use a dark-first near-black/charcoal palette with a single Apple System Blue accent (`--accent`) and restrained green/red strictly for positive/negative financial deltas — no purple/blue AI gradients or neon saturation.
- Respect `@media (prefers-reduced-motion: reduce)` and `SpendlyMotion.prefersReducedMotion()` across all CSS transitions and JS physics/animations so nothing flickers, jitters, or disappears.
- Preserve every existing feature: INR (`₹`) formatting, auth, profile photo upload/crop, password update, account deletion, expense/income CRUD, auto-category suggestion, payment method, receipts, monthly budgets, recurring expenses, recap calendar, period filters, search/sort, and `⌘K` command palette.

## Definition of done
- [ ] Running `python app.py` serves all existing routes (`/`, `/welcome`, `/login`, `/register`, `/dashboard`, `/transactions`, `/budgets`, `/analytics`, `/profile`, `/terms`, `/privacy`) with HTTP 200 (or expected auth redirect when logged out) and zero console or server errors.
- [ ] Unauthenticated and default views resolve to the new dark-first charcoal/near-black theme with Apple System Blue accent, restrained green/red indicators, and SF Pro system typography; switching between Dark, Light, and System in `/profile` updates the UI and persists across reloads.
- [ ] Navigation uses the unified floating Liquid Glass dock (`Home`, `Transactions`, `Budgets`, `Analytics`, `Profile` when logged in) with smooth sliding pill/droplet transitions and no traditional top multi-link navbar.
- [ ] `/dashboard` displays only Total Balance, Income/Expenses summary, Quick Actions (`Expense`, `Income`), period controls, and the 5 most recent transactions — no monthly budget cards, no charts, and no redundant stats.
- [ ] `/transactions` renders a native date-grouped transaction list (no `<table>` rows) with category indicators, clear INR amounts, minimalistic date separators, search/type/category/sort Liquid Glass controls, and working click-to-inspect detail/edit/delete modals.
- [ ] `/budgets`, `/analytics`, `/profile`, `/login`, `/register`, `/terms`, `/privacy`, and `/` follow the identical dark-first Apple design system, keeping profile/security/settings functionality strictly inside `/profile`.
- [ ] `static/css/profile.css`, `static/css/dashboard.css`, `static/css/landing.css`, and all Jinja templates contain zero hardcoded hex colors and zero inline `style=` attributes, and Liquid Glass blur/translucency is scoped to navigation, floating controls, segmented controls, menus, and modals.
- [ ] Desktop, laptop, tablet, and mobile viewports render cleanly without horizontal overflow, clipped floating bars, or overlapping modals, and reduced-motion preferences disable spring/transform motion cleanly.
- [ ] Running `pytest` passes the entire test suite (existing updated tests + `tests/test_ui_redesign.py`) with zero failures or skipped tests.
