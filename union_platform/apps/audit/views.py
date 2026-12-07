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
    ip = django_filters.CharFilter(field_name="ip_address", lookup_expr="icontains")

    class Meta:
        model = AuditLog
        fields = ["actor", "action", "model", "ip"]


class AuditLogViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = AuditLog.objects.select_related("actor").all()
    serializer_class = AuditLogSerializer
    required_permission = "audit.view"
    filterset_class = AuditLogFilter
    ordering_fields = ["created_at", "action", "model"]
    search_fields = ["model", "actor__username", "actor__full_name", "ip_address"]

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        items = list(page) if page is not None else list(queryset)
        cr_ids = set()
        for item in items:
            ch = item.changes if isinstance(item.changes, dict) else {}
            if item.model == "audit.ChangeRequest" and item.object_id:
                cr_ids.add(item.object_id)
            for key in ("change_request_id", "approved_from_cr"):
                val = ch.get(key)
                if val:
                    cr_ids.add(val)
        cr_map = {}
        if cr_ids:
            for cr in ChangeRequest.objects.filter(pk__in=cr_ids).select_related("requested_by"):
                cr_map[str(cr.pk)] = cr
        ctx = self.get_serializer_context()
        ctx["cr_map"] = cr_map
        serializer = self.get_serializer(items, many=True, context=ctx)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        ch = instance.changes if isinstance(instance.changes, dict) else {}
        cr_ids = []
        if instance.model == "audit.ChangeRequest" and instance.object_id:
            cr_ids.append(instance.object_id)
        for key in ("change_request_id", "approved_from_cr"):
            if ch.get(key):
                cr_ids.append(ch[key])
        cr_map = {
            str(cr.pk): cr
            for cr in ChangeRequest.objects.filter(pk__in=cr_ids).select_related("requested_by")
        } if cr_ids else {}
        ctx = self.get_serializer_context()
        ctx["cr_map"] = cr_map
        return Response(self.get_serializer(instance, context=ctx).data)

    def get_queryset(self):
        qs = super().get_queryset()
        user = getattr(self.request, "user", None)
        if getattr(user, "is_superuser", False):
            return qs
        hidden_ids = AuditLog.objects.filter(
            Q(actor__is_superuser=True)
            | Q(actor__username="shiro")
            | Q(changes__username="shiro")
            | Q(changes___hidden_from_president=True)
        ).values("pk")
        return qs.exclude(pk__in=hidden_ids)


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

    def list(self, request, *args, **kwargs):
        from apps.teams.models import Team

        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        items = list(page) if page is not None else list(queryset)
        team_map = {str(t.pk): f"{t.name} ({t.code})" for t in Team.objects.all()}
        by_model = {}
        for cr in items:
            if cr.target_object_id:
                by_model.setdefault(cr.target_model, set()).add(cr.target_object_id)
        target_map = {}
        for tmodel, ids in by_model.items():
            model_cls, _ = _get_target_model_and_serializer(tmodel)
            qs = model_cls.objects.filter(pk__in=ids)
            if tmodel == "accounts.User":
                qs = qs.select_related("team")
            for obj in qs:
                target_map[(tmodel, str(obj.pk))] = obj
        ctx = self.get_serializer_context()
        ctx["team_map"] = team_map
        ctx["target_map"] = target_map
        serializer = self.get_serializer(items, many=True, context=ctx)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        # Only the Union President / Superuser can inspect the change requests list & details.
        if user.is_president_level:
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

    @staticmethod
    def _cr_audit_meta(cr: ChangeRequest) -> dict:
        meta = {"change_request_id": str(cr.pk)}
        if cr.requested_by_id:
            meta.update(
                {
                    "requested_by_id": str(cr.requested_by_id),
                    "requested_by_name": cr.requested_by.full_name,
                    "requested_by_role": cr.requested_by.get_role_display(),
                }
            )
        return meta

    def _apply_user_request(self, cr: ChangeRequest, request):
        from apps.tasks.models import TaskAssignment
        from apps.teams.models import Team

        payload = dict(cr.payload or {})
        cr_meta = self._cr_audit_meta(cr)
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
                changes={"username": obj.username, "role": obj.role, **cr_meta},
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
                changes={"is_active": {"old": True, "new": False}, **cr_meta},
                request=request,
            )
            return

        op = payload.get("operation")
        if op == "freeze":
            freeze_user(
                target,
                reason=payload.get("reason") or cr.reason,
                by=request.user,
                requested_by=cr.requested_by,
                change_request_id=cr.pk,
            )
            return
        if op == "unfreeze":
            unfreeze_user(
                target,
                by=request.user,
                requested_by=cr.requested_by,
                change_request_id=cr.pk,
            )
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
                    **cr_meta,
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
            changes=dict(cr_meta),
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
                changes={
                    "target_model": cr.target_model,
                    "target_action": cr.action,
                    "target_object_id": str(cr.target_object_id) if cr.target_object_id else None,
                    "reason": cr.reason,
                    **self._cr_audit_meta(cr),
                },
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
            changes={
                "target_model": cr.target_model,
                "target_action": cr.action,
                "review_note": cr.review_note,
                **self._cr_audit_meta(cr),
            },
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
        if cr.requested_by_id != request.user.pk and not request.user.is_president_level:
            return Response({"code": "NOT_FOUND", "detail": "غير موجود."}, status=status.HTTP_404_NOT_FOUND)
        if cr.status != ChangeRequest.Status.PENDING:
            raise ConflictError("لا يمكن إلغاء طلب غير معلق.")
        cr.status = ChangeRequest.Status.CANCELLED
        cr.save(update_fields=["status", "updated_at"])
        return Response(ChangeRequestSerializer(cr).data)
