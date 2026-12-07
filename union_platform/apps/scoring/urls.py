from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    CriterionViewSet,
    HRMonthlyReportViewSet,
    HRScoreViewSet,
    HeadScoreViewSet,
    LeaderboardView,
    MemberScoreHistoryView,
    ScoringPeriodViewSet,
    ScoringTotalsView,
)

router = OptionalSlashRouter()
router.register("periods", ScoringPeriodViewSet, basename="scoring-period")
router.register("criteria", CriterionViewSet, basename="scoring-criterion")
router.register("hr/scores", HRScoreViewSet, basename="hr-score")
router.register("hr/reports", HRMonthlyReportViewSet, basename="hr-report")
router.register("head/scores", HeadScoreViewSet, basename="head-score")

urlpatterns = [
    path("scoring/", include(router.urls)),
    path("scoring/totals", ScoringTotalsView.as_view(), name="scoring-totals"),
    path("scoring/leaderboard", LeaderboardView.as_view(), name="scoring-leaderboard"),
    path("scoring/members/<uuid:member_id>/history", MemberScoreHistoryView.as_view(), name="scoring-member-history"),
]
