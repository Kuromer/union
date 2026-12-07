from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import User
from apps.audit.services import log_action, log_read
from common.files import serve_protected_file
from common.mixins import AuditedViewSetMixin
from .models import Partner, PartnerContractFile
from .serializers import (
    PartnerContractFileSerializer,
    PartnerPresidentSerializer,
    PartnerPublicSerializer,
)


class PartnerViewSet(AuditedViewSetMixin, viewsets.ModelViewSet):
    queryset = Partner.objects.all()
    permission_map = {
        "list": "partner.view",
        "retrieve": "partner.view",
        "logo": "partner.view",
        "create": "partner.edit",
        "update": "partner.edit",
        "partial_update": "partner.edit",
        "destroy": "partner.edit",
        "archive": "partner.edit",
    }
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filterset_fields = ["is_archived"]
    search_fields = ["name", "description"]
    ordering_fields = ["start_date", "end_date", "name"]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.user.role not in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}:
            return qs.filter(is_archived=False)
        return qs

    def get_serializer_class(self):
        if getattr(self.request.user, "role", None) in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}:
            return PartnerPresidentSerializer
        return PartnerPublicSerializer

    def perform_create(self, serializer):
        partner = serializer.save(created_by=self.request.user)
        log_action(actor=self.request.user, action="CREATE", model="partnerships.Partner", object_id=partner.pk, changes={"name": partner.name}, request=self.request)

    def perform_destroy(self, instance):
        instance.is_archived = True
        instance.save(update_fields=["is_archived", "updated_at"])
        log_action(actor=self.request.user, action="DELETE", model="partnerships.Partner", object_id=instance.pk, changes={"is_archived": True}, request=self.request)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        partner = self.get_object()
        partner.is_archived = True
        partner.save(update_fields=["is_archived", "updated_at"])
        log_action(actor=request.user, action="DELETE", model="partnerships.Partner", object_id=partner.pk, changes={"is_archived": True}, request=request)
        return Response(PartnerPresidentSerializer(partner).data)

    @action(detail=True, methods=["get"])
    def logo(self, request, pk=None):
        partner = self.get_object()
        if not partner.logo_path:
            raise Http404("لا يوجد شعار.")
        return serve_protected_file(partner.logo_path, as_attachment=False)


class PartnerContractFilesView(APIView):
    permission_map = {
        "GET": "partner.view",
        "POST": "partner.edit",
    }

    def get(self, request, partner_id):
        if request.user.role not in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}:
            raise Http404()
        partner = get_object_or_404(Partner, pk=partner_id)
        files = partner.contract_files.select_related("uploaded_by").all()
        return Response(PartnerContractFileSerializer(files, many=True).data)

    def post(self, request, partner_id):
        if request.user.role != User.Role.PRESIDENT:
            raise Http404()
        partner = get_object_or_404(Partner, pk=partner_id)
        ser = PartnerContractFileSerializer(data=request.data, context={"request": request})
        ser.is_valid(raise_exception=True)
        contract_file = ser.save(partner=partner)
        log_action(
            actor=request.user,
            action="CREATE",
            model="partnerships.PartnerContractFile",
            object_id=contract_file.pk,
            changes={"partner": partner.name, "title": contract_file.title},
            request=request,
        )
        return Response(PartnerContractFileSerializer(contract_file).data, status=status.HTTP_201_CREATED)


class PartnerContractFileDetailView(APIView):
    permission_map = {
        "DELETE": "partner.edit",
    }

    def delete(self, request, partner_id, file_id):
        if request.user.role != User.Role.PRESIDENT:
            raise Http404()
        contract_file = get_object_or_404(PartnerContractFile, pk=file_id, partner_id=partner_id)
        log_action(
            actor=request.user,
            action="DELETE",
            model="partnerships.PartnerContractFile",
            object_id=contract_file.pk,
            changes={"title": contract_file.title},
            request=request,
        )
        contract_file.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PartnerContractFileDownloadView(APIView):
    required_permission = "partner.view"

    def get(self, request, partner_id, file_id):
        if request.user.role not in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}:
            raise Http404()
        contract_file = get_object_or_404(PartnerContractFile, pk=file_id, partner_id=partner_id)
        log_read(
            request.user,
            "partnerships.PartnerContractFile",
            object_id=contract_file.pk,
            detail=f"تحميل ملف عقد: {contract_file.title}",
            request=request,
        )
        return serve_protected_file(contract_file.file_path, download_name=contract_file.original_name or None)
