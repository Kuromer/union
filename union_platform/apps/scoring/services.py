from calendar import monthrange
from datetime import date
from decimal import Decimal
from django.utils import timezone
from .models import Criterion, ScoringPeriod

ARABIC_MONTHS = {
    1: "يناير",
    2: "فبراير",
    3: "مارس",
    4: "أبريل",
    5: "مايو",
    6: "يونيو",
    7: "يوليو",
    8: "أغسطس",
    9: "سبتمبر",
    10: "أكتوبر",
    11: "نوفمبر",
    12: "ديسمبر",
}


def ensure_default_criteria():
    """Ensure baseline active HR behavior (20) and HEAD (40) scoring criteria exist."""
    if not Criterion.objects.filter(kind=Criterion.Kind.HEAD, is_active=True).exists():
        Criterion.objects.get_or_create(
            name="جودة تنفيذ المهام",
            kind=Criterion.Kind.HEAD,
            defaults={"max_points": Decimal("25.00"), "is_active": True},
        )
        Criterion.objects.get_or_create(
            name="الالتزام بالديدلاين",
            kind=Criterion.Kind.HEAD,
            defaults={"max_points": Decimal("15.00"), "is_active": True},
        )
    if not Criterion.objects.filter(kind=Criterion.Kind.HR, is_active=True).exists():
        Criterion.objects.get_or_create(
            name="الالتزام بالحضور",
            kind=Criterion.Kind.HR,
            defaults={"max_points": Decimal("10.00"), "is_active": True},
        )
        Criterion.objects.get_or_create(
            name="التعاون والسلوك",
            kind=Criterion.Kind.HR,
            defaults={"max_points": Decimal("10.00"), "is_active": True},
        )


def ensure_scoring_period_for_date(target_date: date):
    """Ensure a ScoringPeriod exists covering `target_date`'s real calendar month."""
    existing = ScoringPeriod.objects.filter(start_date__lte=target_date, end_date__gte=target_date).first()
    if existing:
        ensure_default_criteria()
        return existing

    start_d = date(target_date.year, target_date.month, 1)
    end_d = date(target_date.year, target_date.month, monthrange(target_date.year, target_date.month)[1])
    month_label = f"{ARABIC_MONTHS.get(target_date.month, target_date.strftime('%B'))} {target_date.year}"

    period, _ = ScoringPeriod.objects.get_or_create(
        name=month_label,
        defaults={
            "start_date": start_d,
            "end_date": end_d,
            "status": ScoringPeriod.Status.OPEN,
        },
    )
    ensure_default_criteria()
    return period


def ensure_current_scoring_period():
    """Automatically ensure a scoring period exists for the current real calendar month."""
    return ensure_scoring_period_for_date(timezone.localdate())
