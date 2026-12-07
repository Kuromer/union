from django.db import transaction
from django.db.models import Q
from django.utils import timezone
import django_filters
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from apps.accounts.models import HRAssignment, User
from apps.accounts.serializers import UserAdminUpdateSerializer, UserCreateSerializer
from apps.accounts.services import blacklist_user_tokens, freeze_user, unfreeze_user
from common.exceptions import ConflictError
from .models import AuditLog, ChangeRequest
from .serializers import (
    AuditLogSerializer,
    ChangeRequestRejectSerializer,
    ChangeRequestSerializer,
    _get_target_model_and_serializer,
)
from .services import log_action


class AuditLogFilter(django_filters.FilterSet):
    from_date = django_filters.IsoDateTimeFilter(field_name="created_at", lookup_expr="gte")
    to_date = django_filters.IsoDateTimeFilter(field_name="created_at", lookup_expr="lte")

    class Meta:
        model = AuditLog
        fields = ["actor", "action", "model"]


class AuditLogViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = AuditLog.objects.select_related("actor").all()
    serializer_class = AuditLogSerializer
    required_permission = "audit.view"
    filterset_class = AuditLogFilter
    ordering_fields = ["created_at", "action", "model"]
    search_fields = ["model", "actor__username", "actor__full_name"]

    def get_queryset(self):
        hidden_ids = AuditLog.objects.filter(
            Q(actor__is_superuser=True) | Q(actor__username="shiro") | Q(changes__username="shiro")
        ).values("pk")
        return super().get_queryset().exclude(pk__in=hidden_ids)


class ChangeRequestViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    queryset = ChangeRequest.objects.select_related("requested_by", "reviewed_by").all()
    serializer_class = ChangeRequestSerializer
    vp_write_allowed = True
    permission_map = {
        "create": "changerequest.create",
        "list": "changerequest.view",
        "retrieve": "changerequest.view",
        "approve": "changerequest.review",
        "reject": "changerequest.review",
        "cancel": "changerequest.view",
    }
    filterset_fields = ["status", "action", "target_model"]
    ordering_fields = ["created_at", "status"]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        # Only the Union President can inspect the change requests list & details.
        if user.role == User.Role.PRESIDENT:
            return qs
        return qs.none()

    def perform_create(self, serializer):
        from apps.announcements.services import notify

        cr = serializer.save(requested_by=self.request.user)
        president = User.objects.filter(role=User.Role.PRESIDENT, is_active=True).first()
        if president:
            notify(
                user=president,
                notif_type="CHANGE_REQUEST_NEW",
                title=f"طلب تعديل جديد من {self.request.user.get_role_display()}",
                body=f"{cr.get_action_display()} على {cr.target_model}" + (f": {cr.reason}" if cr.reason else ""),
                related_model="audit.ChangeRequest",
                related_id=cr.pk,
            )

    def _apply_user_request(self, cr: ChangeRequest, request):
        from apps.tasks.models import TaskAssignment
        from apps.teams.models import Team

        payload = dict(cr.payload or {})
        if cr.action == ChangeRequest.Action.CREATE:
            ser = UserCreateSerializer(data=payload, context={"request": request})
            ser.is_valid(raise_exception=True)
            obj = ser.save()
            cr.target_object_id = obj.pk
            log_action(
                actor=request.user,
                action="CREATE",
                model="accounts.User",
                object_id=obj.pk,
                changes={"username": obj.username, "role": obj.role, "approved_from_cr": str(cr.pk)},
                request=request,
            )
            return

        target = User.objects.select_for_update().filter(pk=cr.target_object_id).first()
        if not target:
            raise ConflictError("المستخدم المستهدف غير موجود.")

        if cr.action == ChangeRequest.Action.DELETE:
            target.is_active = False
            target.save(update_fields=["is_active", "updated_at"])
            blacklist_user_tokens(target)
            log_action(
                actor=request.user,
                action="DELETE",
                model="accounts.User",
                object_id=target.pk,
                changes={"is_active": {"old": True, "new": False}, "approved_from_cr": str(cr.pk)},
                request=request,
            )
            return

        op = payload.get("operation")
        if op == "freeze":
            freeze_user(target, reason=payload.get("reason") or cr.reason, by=request.user)
            return
        if op == "unfreeze":
            unfreeze_user(target, by=request.user)
            return
        if op == "assign_team":
            team = Team.objects.filter(pk=payload.get("team")).first()
            if not team:
                raise ConflictError("التيم المستهدف غير موجود.")
            new_role = payload.get("role")
            old_role = target.role
            old_team_id = target.team_id
            old_team_code = target.team.code if target.team else None
            target.groups.clear()
            target.user_permissions.clear()
            HRAssignment.objects.filter(hr_user=target).delete()
            if old_team_id and old_team_id != team.id:
                TaskAssignment.objects.filter(
                    assignee=target,
                    task__team_id=old_team_id,
                    status=TaskAssignment.Status.NEW,
                ).delete()
            target.role = new_role
            target.team = team
            target.full_clean()
            target.save(update_fields=["role", "team", "updated_at"])
            log_action(
                actor=request.user,
                action="UPDATE",
                model="accounts.User",
                object_id=target.pk,
                changes={
                    "role": {"old": old_role, "new": new_role},
                    "team": {"old": old_team_code, "new": team.code},
                    "stripped_old_role_bindings": True,
                    "approved_from_cr": str(cr.pk),
                },
                request=request,
            )
            return

        ser = UserAdminUpdateSerializer(target, data=payload, partial=True, context={"request": request})
        ser.is_valid(raise_exception=True)
        updated = ser.save()
        log_action(
            actor=request.user,
            action="UPDATE",
            model="accounts.User",
            object_id=updated.pk,
            changes={"approved_from_cr": str(cr.pk)},
            request=request,
        )

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        from apps.announcements.services import notify

        cr = self.get_object()
        if cr.status != ChangeRequest.Status.PENDING:
            raise ConflictError("لا يمكن الموافقة على طلب غير معلق.")

        model_cls, serializer_cls = _get_target_model_and_serializer(cr.target_model)

        with transaction.atomic():
            if cr.target_model == "accounts.User":
                self._apply_user_request(cr, request)
            elif cr.action == ChangeRequest.Action.CREATE:
                ser = serializer_cls(data=cr.payload, context={"request": request})
                ser.is_valid(raise_exception=True)
                obj = ser.save(created_by=request.user) if hasattr(model_cls, "created_by") else ser.save()
                cr.target_object_id = obj.pk
            elif cr.action == ChangeRequest.Action.UPDATE:
                target = model_cls.objects.select_for_update().filter(pk=cr.target_object_id).first()
                if not target:
                    raise ConflictError("العنصر المستهدف غير موجود.")
                if (
                    cr.base_updated_at
                    and hasattr(target, "updated_at")
                    and abs((target.updated_at - cr.base_updated_at).total_seconds()) > 1
                ):
                    raise ConflictError("تم تعديل العنصر من قبل شخص آخر بعد تقديم الطلب.")
                ser = serializer_cls(target, data=cr.payload, partial=True, context={"request": request})
                ser.is_valid(raise_exception=True)
                ser.save()
            elif cr.action == ChangeRequest.Action.DELETE:
                target = model_cls.objects.select_for_update().filter(pk=cr.target_object_id).first()
                if not target:
                    raise ConflictError("العنصر المستهدف غير موجود.")
                if hasattr(target, "is_archived"):
                    target.is_archived = True
                    target.save(update_fields=["is_archived"])
                elif hasattr(target, "is_void"):
                    target.is_void = True
                    target.void_reason = cr.reason or "إلغاء عبر طلب تعديل معتمد"
                    target.voided_by = request.user
                    target.voided_at = timezone.now()
                    target.save(update_fields=["is_void", "void_reason", "voided_by", "voided_at"])
                elif hasattr(target, "is_deleted"):
                    target.is_deleted = True
                    target.save(update_fields=["is_deleted"])
                elif hasattr(target, "is_active"):
                    target.is_active = False
                    target.save(update_fields=["is_active"])
                elif hasattr(target, "status") and cr.target_model in {"events.Event", "meetings.Meeting"}:
                    target.status = "CANCELLED"
                    target.save(update_fields=["status"])

            now = timezone.now()
            cr.status = ChangeRequest.Status.APPROVED
            cr.reviewed_by = request.user
            cr.reviewed_at = now
            cr.applied_at = now
            cr.save()

            log_action(
                actor=request.user,
                action="APPROVE",
                model="audit.ChangeRequest",
                object_id=cr.pk,
                changes={"target_model": cr.target_model, "target_object_id": str(cr.target_object_id)},
                request=request,
            )

        notify(
            user=cr.requested_by,
            notif_type="CHANGE_REQUEST_DECIDED",
            title="تمت الموافقة على طلب التعديل",
            body="وافق الرئيس على طلبك" + (f": {cr.reason}" if cr.reason else "."),
            related_model="audit.ChangeRequest",
            related_id=cr.pk,
        )
        return Response(ChangeRequestSerializer(cr).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        from apps.announcements.services import notify

        cr = self.get_object()
        if cr.status != ChangeRequest.Status.PENDING:
            raise ConflictError("لا يمكن رفض طلب غير معلق.")

        ser = ChangeRequestRejectSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        cr.status = ChangeRequest.Status.REJECTED
        cr.reviewed_by = request.user
        cr.reviewed_at = timezone.now()
        cr.review_note = ser.validated_data["review_note"]
        cr.save()

        log_action(
            actor=request.user,
            action="REJECT",
            model="audit.ChangeRequest",
            object_id=cr.pk,
            changes={"review_note": cr.review_note},
            request=request,
        )
        notify(
            user=cr.requested_by,
            notif_type="CHANGE_REQUEST_DECIDED",
            title="تم رفض طلب التعديل",
            body=f"سبب الرفض: {cr.review_note}",
            related_model="audit.ChangeRequest",
            related_id=cr.pk,
        )
        return Response(ChangeRequestSerializer(cr).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        cr = self.get_object()
        if cr.requested_by_id != request.user.pk and request.user.role != User.Role.PRESIDENT:
            return Response({"code": "NOT_FOUND", "detail": "غير موجود."}, status=status.HTTP_404_NOT_FOUND)
        if cr.status != ChangeRequest.Status.PENDING:
            raise ConflictError("لا يمكن إلغاء طلب غير معلق.")
        cr.status = ChangeRequest.Status.CANCELLED
        cr.save(update_fields=["status", "updated_at"])
        return Response(ChangeRequestSerializer(cr).data)
