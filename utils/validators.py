"""Input validation, normalization, date parsing, and category suggestion helpers."""

import calendar
from datetime import date, datetime, timedelta
from decimal import Decimal
import re
from typing import Any, Mapping, Optional, Tuple

from database.db import generate_default_expense_title
from utils.money import ZERO, quantize_money, to_decimal

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128
MAX_NAME_LENGTH = 100
MAX_EMAIL_LENGTH = 254

DUPLICATE_EMAIL_ERROR = "An account with this email already exists."
INVALID_LOGIN_ERROR = "Invalid email or password."
MISSING_LOGIN_FIELDS_ERROR = "Please enter your email and password."
ALLOWED_THEME_PREFERENCES = {"light", "dark", "system"}

MAX_EXPENSE_TITLE_LENGTH = 100
MAX_EXPENSE_AMOUNT = Decimal("100000000.00")
MAX_EXPENSE_CATEGORY_LENGTH = 40
MAX_EXPENSE_DESCRIPTION_LENGTH = 160
MAX_PAYMENT_METHOD_LENGTH = 40

MIN_VALID_DATE = date(1970, 1, 1)
MAX_FUTURE_DATE_OFFSET_DAYS = 366 * 5

OVERALL_BUDGET_KEY = "__total__"
MONTH_KEY_RE = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")
ALLOWED_RECURRING_FREQUENCIES = {"daily", "weekly", "monthly", "yearly"}

PREDEFINED_EXPENSE_CATEGORIES = [
    ("food", "Food & Dining"),
    ("transport", "Transportation"),
    ("shopping", "Shopping"),
    ("entertainment", "Entertainment"),
    ("education", "Education"),
    ("health", "Healthcare"),
    ("bills", "Bills & Utilities"),
    ("groceries", "Groceries"),
    ("travel", "Travel"),
    ("personal-care", "Personal Care"),
    ("other", "Other"),
]

PAYMENT_METHODS = [
    "UPI",
    "Credit Card",
    "Debit Card",
    "Cash",
    "Net Banking",
    "Wallet",
]

PAYMENT_METHOD_MAP = {
    "upi": "UPI",
    "card": "Card",
    "credit card": "Credit Card",
    "debit card": "Debit Card",
    "cash": "Cash",
    "net banking": "Net Banking",
    "netbanking": "Net Banking",
    "bank transfer": "Net Banking",
    "wallet": "Wallet",
    "other": "Other",
}

CATEGORY_KEY_MAP = {
    "food": "food",
    "food & dining": "food",
    "food and dining": "food",
    "dining": "food",
    "transport": "transport",
    "transportation": "transport",
    "bills": "bills",
    "bills & utilities": "bills",
    "bills and utilities": "bills",
    "utilities": "bills",
    "health": "health",
    "healthcare": "health",
    "entertainment": "entertainment",
    "shopping": "shopping",
    "education": "education",
    "groceries": "groceries",
    "grocery": "groceries",
    "travel": "travel",
    "personal care": "personal-care",
    "personal-care": "personal-care",
    "personal": "personal-care",
    "other": "other",
}

PERIOD_LABELS = {
    "all": "All time",
    "today": "Today",
    "yesterday": "Yesterday",
    "this-week": "This week",
    "last-week": "Last week",
    "this-month": "This month",
    "last-month": "Last month",
    "this-year": "This year",
    "custom": "Custom range",
}

CATEGORY_SUGGESTION_KEYWORDS = {
    "Food & Dining": [
        (r"\b(?:dinner|lunch|breakfast|brunch|supper|cafe|coffee|latte|espresso|chai|tea|restaurant|dining|bistro|pizza|burger|biryani|sushi|pasta|zomato|swiggy|starbucks|mcdonald|kfc|dominos|bakery|dessert|ice\s*cream|snacks?|tiffin|canteen|mess|bar|pub)\b", 3),
        (r"\b(?:food|meal|eat|drinks?|beverage)\b", 2),
    ],
    "Transportation": [
        (r"\b(?:uber|ola|rapido|lyft|cab|taxi|auto|rickshaw|metro|subway|commute|petrol|diesel|fuel|parking|toll|fastag|bus|local\s*train|scooter|bike)\b", 4),
        (r"\b(?:ride|transit|transport|station)\b", 2),
    ],
    "Groceries": [
        (r"\b(?:grocer(?:y|ies)|supermarket|bigbasket|blinkit|zepto|instamart|dmart|vegetables?|fruits?|milk|dairy|bread|eggs?|rice|atta|pantry|kirana|market|produce)\b", 4),
        (r"\b(?:fresh|household\s+staples)\b", 2),
    ],
    "Shopping": [
        (r"\b(?:nike|adidas|puma|zara|h&m|uniqlo|amazon|flipkart|myntra|ajio|shoes?|sneakers?|clothes?|clothing|apparel|shirt|jeans|jacket|dress|watch|bag|backpack|electronics|headphones|laptop|phone|furniture|decor|mall)\b", 3),
        (r"\b(?:shop(?:ping)?|purchase|store|order|gift)\b", 2),
    ],
    "Entertainment": [
        (r"\b(?:netflix|spotify|prime\s*video|hotstar|disney|youtube|apple\s*music|cinema|movie|movies|theatre|imax|pvr|inox|concert|game|gaming|playstation|steam|bookmyshow|comedy|show|park)\b", 4),
        (r"\b(?:entertainment|party|weekend|streaming|club)\b", 2),
    ],
    "Education": [
        (r"\b(?:tuition|udemy|coursera|edx|textbooks?|stationery|notebook|exam|coaching|library|workshop|seminar|degree|scholarship|school|university)\b", 3),
        (r"\b(?:course|class|study|learn(?:ing)?|college|books?)\b", 1),
    ],
    "Healthcare": [
        (r"\b(?:pharmacy|medicine|medical|doctor|hospital|clinic|dental|dentist|checkup|lab\s*test|blood\s*test|vitamins?|health\s*care|healthcare|therapy|physio|prescription|1mg|pharmeasy|apollo|optician|glasses)\b", 4),
        (r"\b(?:health|tablet|painkiller|vaccine)\b", 2),
    ],
    "Bills & Utilities": [
        (r"\b(?:electricity|power\s*bill|water\s*bill|broadband|wifi|wi-fi|internet|fiber|jio|airtel|vodafone|mobile\s*recharge|recharge|postpaid|prepaid|gas\s*bill|lpg|cylinder|rent|maintenance|insurance|emi|tax|utility|utilities)\b", 3),
        (r"\b(?:bill|monthly|subscription|plan|plan\s*renewal)\b", 1),
    ],
    "Travel": [
        (r"\b(?:flight|airline|indigo|air\s*india|vistara|hotel|resort|airbnb|hostel|booking|luggage|visa|passport|vacation|holiday|trip|tour|makemytrip|goibibo|irctc|railway|intercity)\b", 4),
        (r"\b(?:travel|airport|getaway|stay)\b", 2),
    ],
    "Personal Care": [
        (r"\b(?:haircut|salon|barber|spa|massage|skincare|facial|manicure|pedicure|grooming|shampoo|cosmetics|makeup|perfume|nykaa|gym|fitness|yoga|pilates|wellness)\b", 4),
        (r"\b(?:personal\s*care|self\s*care|hygiene)\b", 2),
    ],
}

COMPILED_SUGGESTION_RULES = {
    category: [(re.compile(pattern, re.IGNORECASE), weight) for pattern, weight in rules]
    for category, rules in CATEGORY_SUGGESTION_KEYWORDS.items()
}


def normalize_theme_preference(raw_value: Any) -> str:
    """Normalize a requested theme preference into light, dark, or system."""
    cleaned = str(raw_value or "system").strip().lower()
    if cleaned in ALLOWED_THEME_PREFERENCES:
        return cleaned
    return "system"


def normalize_category_key(category_name: Optional[str]) -> str:
    """Map an expense category name to a canonical CSS theme key."""
    cleaned = (category_name or "").strip().lower()
    if not cleaned:
        return "default"
    return CATEGORY_KEY_MAP.get(cleaned, "other")


def resolve_category_filter_aliases(category_or_key: Optional[str]) -> Tuple[Optional[str], Tuple[str, ...]]:
    """Resolve a category name or canonical key into matching lowercase category aliases for SQL filtering."""
    cleaned = (category_or_key or "").strip().lower()
    if not cleaned or cleaned == "all":
        return None, ()

    canonical_key = CATEGORY_KEY_MAP.get(cleaned)
    if canonical_key is None:
        return None, (cleaned,)

    if canonical_key == "other":
        non_other_aliases = tuple(
            sorted(alias for alias, mapped in CATEGORY_KEY_MAP.items() if mapped != "other")
        )
        return "other", non_other_aliases

    matching_aliases = tuple(
        sorted(alias for alias, mapped in CATEGORY_KEY_MAP.items() if mapped == canonical_key)
    )
    return canonical_key, matching_aliases


def parse_iso_date(raw_date: Any) -> Optional[date]:
    """Parse an ISO YYYY-MM-DD date string into a date object, or None."""
    value = str(raw_date or "").strip()
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        return None


def _validate_sane_date(date_obj: date) -> None:
    """Ensure transaction dates sit within realistic historical and near-future bounds."""
    max_date = date.today() + timedelta(days=MAX_FUTURE_DATE_OFFSET_DAYS)
    if date_obj < MIN_VALID_DATE or date_obj > max_date:
        raise ValueError("Please choose a realistic date between 1970 and 5 years from today.")


def resolve_month_key(raw_month: Optional[str] = None, today: Optional[date] = None) -> Tuple[str, str, str, str]:
    """Resolve a YYYY-MM month parameter into (month_key, start_iso, end_iso, month_label)."""
    ref_day = today or date.today()
    cleaned = str(raw_month or "").strip()
    match = MONTH_KEY_RE.match(cleaned)
    if match:
        year = int(match.group(1))
        month = int(match.group(2))
    else:
        year = ref_day.year
        month = ref_day.month

    last_day = calendar.monthrange(year, month)[1]
    start_d = date(year, month, 1)
    end_d = date(year, month, last_day)
    month_key = f"{year:04d}-{month:02d}"
    return month_key, start_d.isoformat(), end_d.isoformat(), start_d.strftime("%B %Y")


def resolve_period_range(
    period: Optional[str],
    start_date_raw: Optional[str] = None,
    end_date_raw: Optional[str] = None,
    today: Optional[date] = None,
) -> Tuple[str, Optional[str], Optional[str], str]:
    """Resolve a period selector into (normalized_period, start_iso, end_iso, label)."""
    ref_day = today or date.today()
    key = (period or "all").strip().lower()

    if key == "today":
        today_iso = ref_day.isoformat()
        return "today", today_iso, today_iso, PERIOD_LABELS["today"]

    if key == "yesterday":
        yesterday = ref_day - timedelta(days=1)
        yesterday_iso = yesterday.isoformat()
        return "yesterday", yesterday_iso, yesterday_iso, PERIOD_LABELS["yesterday"]

    if key == "this-week":
        week_start = ref_day - timedelta(days=ref_day.weekday())
        week_end = week_start + timedelta(days=6)
        return "this-week", week_start.isoformat(), week_end.isoformat(), PERIOD_LABELS["this-week"]

    if key == "last-week":
        this_week_start = ref_day - timedelta(days=ref_day.weekday())
        week_start = this_week_start - timedelta(days=7)
        week_end = week_start + timedelta(days=6)
        return "last-week", week_start.isoformat(), week_end.isoformat(), PERIOD_LABELS["last-week"]

    if key == "this-month":
        last_day = calendar.monthrange(ref_day.year, ref_day.month)[1]
        month_start = ref_day.replace(day=1)
        month_end = ref_day.replace(day=last_day)
        return "this-month", month_start.isoformat(), month_end.isoformat(), PERIOD_LABELS["this-month"]

    if key == "last-month":
        first_this_month = ref_day.replace(day=1)
        last_prev_month = first_this_month - timedelta(days=1)
        first_prev_month = last_prev_month.replace(day=1)
        return "last-month", first_prev_month.isoformat(), last_prev_month.isoformat(), PERIOD_LABELS["last-month"]

    if key == "this-year":
        year_start = ref_day.replace(month=1, day=1)
        year_end = ref_day.replace(month=12, day=31)
        return "this-year", year_start.isoformat(), year_end.isoformat(), PERIOD_LABELS["this-year"]

    if key == "custom":
        start_d = parse_iso_date(start_date_raw)
        end_d = parse_iso_date(end_date_raw)
        if start_d and end_d and start_d > end_d:
            start_d, end_d = end_d, start_d
        start_iso = start_d.isoformat() if start_d else None
        end_iso = end_d.isoformat() if end_d else None
        return "custom", start_iso, end_iso, PERIOD_LABELS["custom"]

    return "all", None, None, PERIOD_LABELS["all"]


def suggest_expense_category(title: str = "", description: str = "") -> Optional[str]:
    """Suggest the most likely predefined expense category based on title and description text."""
    combined = f"{title or ''} {description or ''}".strip()
    if not combined:
        return None

    best_category = None
    best_score = 0
    for category, rules in COMPILED_SUGGESTION_RULES.items():
        score = 0
        for regex, weight in rules:
            matches = regex.findall(combined)
            if matches:
                score += weight * len(matches)
        if score > best_score:
            best_score = score
            best_category = category

    return best_category if best_score > 0 else None


def validate_registration(name: str, email: str, password: str) -> Optional[str]:
    """Return a validation error message for registration fields, or None."""
    if not name:
        return "Please enter your full name."
    if len(name) > MAX_NAME_LENGTH:
        return f"Full name must be {MAX_NAME_LENGTH} characters or fewer."
    if not email or len(email) > MAX_EMAIL_LENGTH or not EMAIL_PATTERN.match(email):
        return "Please enter a valid email address."
    if len(password) < MIN_PASSWORD_LENGTH or not password.strip():
        return f"Password must be at least {MIN_PASSWORD_LENGTH} characters long."
    if len(password) > MAX_PASSWORD_LENGTH:
        return f"Password must be {MAX_PASSWORD_LENGTH} characters or fewer."
    return None


def _validate_positive_amount(raw_amount: Any, *, field_name: str = "amount") -> Decimal:
    """Parse and quantize a strictly positive finite financial amount cleanly."""
    try:
        raw_dec = to_decimal(raw_amount)
    except ValueError as exc:
        raise ValueError(f"Please enter a valid {field_name}.") from exc

    if raw_dec <= ZERO:
        raise ValueError("Amount must be greater than ₹0." if "budget" not in field_name else "Budget limit must be greater than ₹0.")
    if raw_dec > MAX_EXPENSE_AMOUNT:
        raise ValueError("Amount is too large." if "budget" not in field_name else "Budget limit is too large.")

    quantized = quantize_money(raw_dec)
    if quantized <= ZERO:
        raise ValueError("Amount must be at least ₹0.01.")
    return quantized


def validate_expense_payload(
    payload: Mapping[str, Any],
    *,
    existing: Optional[Mapping[str, Any]] = None,
    partial: bool = False,
) -> Tuple[float, str, str, str, str, Optional[str]]:
    """Validate and normalize expense creation/update payload using Decimal precision."""
    use_existing = partial and existing is not None
    existing_keys = existing.keys() if existing is not None else ()

    raw_amount = payload.get("amount") if (not use_existing or "amount" in payload) else existing["amount"]
    quantized_amount = _validate_positive_amount(raw_amount, field_name="expense amount")

    raw_category = (
        payload.get("category", "")
        if (not use_existing or "category" in payload)
        else existing["category"]
    )
    category = str(raw_category or "").strip()
    if not category:
        raise ValueError("Please select a category.")
    if category.lower() == "income":
        raise ValueError("Please select a valid expense category.")
    if len(category) > MAX_EXPENSE_CATEGORY_LENGTH:
        raise ValueError(f"Category must be {MAX_EXPENSE_CATEGORY_LENGTH} characters or fewer.")

    raw_date = payload.get("date", "") if (not use_existing or "date" in payload) else existing["date"]
    iso_date_obj = parse_iso_date(str(raw_date or ""))
    if iso_date_obj is None:
        raise ValueError("Please choose a valid date.")
    _validate_sane_date(iso_date_obj)

    raw_description = (
        payload.get("description", "")
        if (not use_existing or "description" in payload)
        else (existing["description"] or "")
    )
    description = str(raw_description or "").strip()
    if len(description) > MAX_EXPENSE_DESCRIPTION_LENGTH:
        raise ValueError(f"Description must be {MAX_EXPENSE_DESCRIPTION_LENGTH} characters or fewer.")

    if not use_existing or "title" in payload:
        raw_title = str(payload.get("title") or "").strip()
    else:
        raw_title = str((existing["title"] if "title" in existing_keys else "") or "").strip()

    if len(raw_title) > MAX_EXPENSE_TITLE_LENGTH:
        raise ValueError(f"Title must be {MAX_EXPENSE_TITLE_LENGTH} characters or fewer.")

    title = raw_title or generate_default_expense_title(description, category, max_length=MAX_EXPENSE_TITLE_LENGTH)

    if not use_existing or "payment_method" in payload:
        raw_payment = str(payload.get("payment_method") or "").strip()
    else:
        raw_payment = str((existing["payment_method"] if "payment_method" in existing_keys else "") or "").strip()

    if len(raw_payment) > MAX_PAYMENT_METHOD_LENGTH:
        raise ValueError(f"Payment method must be {MAX_PAYMENT_METHOD_LENGTH} characters or fewer.")

    if raw_payment:
        normalized_pm = PAYMENT_METHOD_MAP.get(raw_payment.lower())
        if normalized_pm is None:
            raise ValueError("Please select a valid payment method.")
        payment_method = normalized_pm
    else:
        payment_method = None

    return float(quantized_amount), category, iso_date_obj.isoformat(), description, title, payment_method


def validate_budget_payload(payload: Mapping[str, Any]) -> Tuple[str, str, float]:
    """Validate and normalize a monthly budget payload, or raise ValueError."""
    raw_cat = str(payload.get("category", "")).strip()
    if not raw_cat:
        raise ValueError("Please select a category or choose Overall Monthly Budget.")
    if raw_cat.lower() in ("overall", "total", "all", "__total__"):
        category = OVERALL_BUDGET_KEY
    else:
        if raw_cat.lower() == "income":
            raise ValueError("Please select a valid expense category.")
        category = raw_cat
    if len(category) > MAX_EXPENSE_CATEGORY_LENGTH:
        raise ValueError(f"Category must be {MAX_EXPENSE_CATEGORY_LENGTH} characters or fewer.")

    raw_month = str(payload.get("month", "")).strip()
    if raw_month:
        if not MONTH_KEY_RE.match(raw_month):
            raise ValueError("Please choose a valid month (YYYY-MM).")
        month_key = raw_month
    else:
        month_key = date.today().strftime("%Y-%m")

    quantized_limit = _validate_positive_amount(payload.get("amount_limit"), field_name="budget limit")
    return category, month_key, float(quantized_limit)


def validate_recurring_payload(
    payload: Mapping[str, Any],
    *,
    existing: Optional[Mapping[str, Any]] = None,
) -> Tuple[float, str, str, str, str]:
    """Validate recurring expense fields and normalize amount, category, description, frequency, and next date."""
    raw_amount = payload.get("amount", existing["amount"] if existing else None)
    quantized_amount = _validate_positive_amount(raw_amount, field_name="recurring amount")

    category = str(payload.get("category", existing["category"] if existing else "")).strip()
    if not category:
        raise ValueError("Please select a category.")
    if category.lower() == "income":
        raise ValueError("Please select a valid expense category.")
    if len(category) > MAX_EXPENSE_CATEGORY_LENGTH:
        raise ValueError(f"Category must be {MAX_EXPENSE_CATEGORY_LENGTH} characters or fewer.")

    description = str(payload.get("description", existing["description"] if existing else "")).strip()
    if not description:
        description = category
    if len(description) > MAX_EXPENSE_DESCRIPTION_LENGTH:
        raise ValueError(f"Description must be {MAX_EXPENSE_DESCRIPTION_LENGTH} characters or fewer.")

    frequency = str(payload.get("frequency", existing["frequency"] if existing else "monthly")).strip().lower()
    if frequency not in ALLOWED_RECURRING_FREQUENCIES:
        raise ValueError("Frequency must be daily, weekly, monthly, or yearly.")

    date_field = "next_run_date" if existing is not None else "start_date"
    raw_date = payload.get(date_field) or payload.get("start_date") or payload.get("next_run_date")
    if raw_date is None and existing is not None:
        iso_date_obj = parse_iso_date(existing["next_run_date"])
    else:
        iso_date_obj = parse_iso_date(str(raw_date or ""))
    if iso_date_obj is None:
        raise ValueError("Please select a valid date.")
    _validate_sane_date(iso_date_obj)

    return float(quantized_amount), category, description, frequency, iso_date_obj.isoformat()
