from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    ChangePasswordView,
    HRAssignmentViewSet,
    LoginView,
    LogoutView,
    MeAvatarView,
    MeView,
    UnionTokenRefreshView,
    UserViewSet,
    VerifyAccessView,
)

router = OptionalSlashRouter()
router.register("users", UserViewSet, basename="user")
router.register("hr-assignments", HRAssignmentViewSet, basename="hr-assignment")

urlpatterns = [
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("auth/refresh", UnionTokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/logout", LogoutView.as_view(), name="auth-logout"),
    path("auth/change-password", ChangePasswordView.as_view(), name="auth-change-password"),
    path("auth/verify-access", VerifyAccessView.as_view(), name="auth-verify-access"),
    path("me", MeView.as_view(), name="me"),
    path("me/avatar", MeAvatarView.as_view(), name="me-avatar"),
    path("", include(router.urls)),
]
