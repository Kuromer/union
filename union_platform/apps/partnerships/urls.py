from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    PartnerContractFileDetailView,
    PartnerContractFileDownloadView,
    PartnerContractFilesView,
    PartnerViewSet,
)

router = OptionalSlashRouter()
router.register("partners", PartnerViewSet, basename="partner")

urlpatterns = [
    path("", include(router.urls)),
    path("partners/<uuid:partner_id>/contract-files", PartnerContractFilesView.as_view(), name="partner-contract-files"),
    path("partners/<uuid:partner_id>/contract-files/<uuid:file_id>", PartnerContractFileDetailView.as_view(), name="partner-contract-file-detail"),
    path("partners/<uuid:partner_id>/contract-files/<uuid:file_id>/download", PartnerContractFileDownloadView.as_view(), name="partner-contract-file-download"),
]
