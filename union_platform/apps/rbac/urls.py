from django.urls import path
from .views import RbacMatrixView

urlpatterns = [
    path("rbac/matrix", RbacMatrixView.as_view(), name="rbac-matrix"),
]
