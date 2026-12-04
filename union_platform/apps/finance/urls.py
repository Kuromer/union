from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    FinanceEventBudgetUpdateView,
    FinanceSummaryByEventView,
    FinanceSummaryMonthlyView,
    FinanceSummaryView,
    MonthlyBudgetViewSet,
    TransactionViewSet,
)

router = OptionalSlashRouter()
router.register("transactions", TransactionViewSet, basename="finance-transaction")
router.register("monthly-budgets", MonthlyBudgetViewSet, basename="finance-monthly-budget")

urlpatterns = [
    path("finance/", include(router.urls)),
    path("finance/summary", FinanceSummaryView.as_view(), name="finance-summary"),
    path("finance/summary/by-event", FinanceSummaryByEventView.as_view(), name="finance-summary-by-event"),
    path("finance/summary/monthly", FinanceSummaryMonthlyView.as_view(), name="finance-summary-monthly"),
    path("finance/events/<uuid:event_id>/budget", FinanceEventBudgetUpdateView.as_view(), name="finance-event-budget"),
]
