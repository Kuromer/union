from django.core.cache import cache
from django.db.models import Q
from django.http import Http404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied, Throttled
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView
from common.exceptions import AccountFrozenError
from common.files import serve_protected_file
from common.mixins import AuditedViewSetMixin
from .models import HRAssignment, User
from .serializers import (
    ChangePasswordSerializer,
    FreezeUserSerializer,
    HRAssignmentSerializer,
    LoginSerializer,
    LogoutSerializer,
    MeSerializer,
    MeUpdateSerializer,
    ResetPasswordSerializer,
    UserAdminUpdateSerializer,
    UserCreateSerializer,
    UserFullSerializer,
    UserHRSerializer,
    UserHeadHRSerializer,
    UserMemberSerializer,
    UserTeamLeaderSerializer,
)
from .services import freeze_user, unfreeze_user


def _get_client_ip(request) -> str:
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff:
        return xff.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "unknown")


class LoginView(APIView):
    allow_public = True

    def post(self, request):
        from apps.audit.services import log_action

        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        username = serializer.validated_data["username"].strip()
        password = serializer.validated_data["password"]
        ip = _get_client_ip(request)

        lock_key = f"login_lock:{ip}:{username.lower()}"
        attempts_key = f"login_attempts:{ip}:{username.lower()}"

        if cache.get(lock_key):
            raise Throttled(detail="تم تجاوز الحد الأقصى لمحاولات الدخول. يرجى المحاولة بعد 15 دقيقة.")

        user = User.objects.filter(username=username).select_related("team").first()
        if not user or not user.check_password(password):
            attempts = (cache.get(attempts_key) or 0) + 1
            cache.set(attempts_key, attempts, timeout=60)
            if attempts >= 5:
                cache.set(lock_key, True, timeout=900)
            log_action(
                actor=None,
                action="LOGIN_FAILED",
                model="accounts.User",
                object_id=user.pk if user else None,
                changes={"username": username},
                request=request,
            )
            raise AuthenticationFailed("بيانات غير صحيحة.")

        if not user.is_active or user.is_frozen:
            raise AccountFrozenError()

        cache.delete(attempts_key)
        cache.delete(lock_key)

        refresh = RefreshToken.for_user(user)
        log_action(
            actor=user,
            action="LOGIN",
            model="accounts.User",
            object_id=user.pk,
            changes={"success": True},
            request=request,
        )
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": MeSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class UnionTokenRefreshView(TokenRefreshView):
    allow_public = True

    def post(self, request, *args, **kwargs):
        refresh_str = request.data.get("refresh")
        if refresh_str:
            try:
                token = RefreshToken(refresh_str)
                user = User.objects.filter(pk=token.get("user_id")).first()
                if not user or not user.is_active or user.is_frozen:
                    raise AccountFrozenError()
            except TokenError:
                pass
        return super().post(request, *args, **kwargs)


class LogoutView(APIView):
    allow_authenticated_only = True
    allow_when_password_change_required = True
    vp_write_allowed = True

    def post(self, request):
        from apps.audit.services import log_action

        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            token = RefreshToken(serializer.validated_data["refresh"])
            token.blacklist()
        except TokenError:
            return Response({"code": "INVALID_TOKEN", "detail": "التوكن غير صالح."}, status=status.HTTP_400_BAD_REQUEST)
        log_action(
            actor=request.user,
            action="UPDATE",
            model="accounts.User",
            object_id=request.user.pk,
            changes={"detail": "تسجيل خروج"},
            request=request,
        )
        return Response({"detail": "تم تسجيل الخروج بنجاح."}, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    allow_authenticated_only = True
    allow_when_password_change_required = True
    vp_write_allowed = True

    def post(self, request):
        from apps.audit.services import log_action

        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["old_password"]):
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "كلمة المرور القديمة غير صحيحة."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(serializer.validated_data["new_password"])
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password", "updated_at"])
        log_action(
            actor=user,
            action="UPDATE",
            model="accounts.User",
            object_id=user.pk,
            changes={"password": "تم التغيير"},
            request=request,
        )
        return Response(
            {"detail": "تم تغيير كلمة المرور بنجاح.", "user": MeSerializer(user).data},
            status=status.HTTP_200_OK,
        )


class MeView(APIView):
    allow_authenticated_only = True
    vp_write_allowed = True

    def get(self, request):
        return Response(MeSerializer(request.user).data)

    def patch(self, request):
        from apps.audit.services import log_action

        serializer = MeUpdateSerializer(request.user, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_action(
            actor=request.user,
            action="UPDATE",
            model="accounts.User",
            object_id=request.user.pk,
            changes={"detail": "تحديث بيانات الملف الشخصي"},
            request=request,
        )
        return Response(MeSerializer(request.user).data)


class MeAvatarView(APIView):
    allow_authenticated_only = True

    def get(self, request):
        if not request.user.avatar_path:
            return Response({"code": "NOT_FOUND", "detail": "لا توجد صورة شخصية."}, status=status.HTTP_404_NOT_FOUND)
        return serve_protected_file(request.user.avatar_path, as_attachment=False)


class VerifyAccessView(APIView):
    """
    Backend verification endpoint called on page navigation to confirm:
    1) Authenticated session + not frozen/inactive + password changed
    2) Caller holds at least one of the requested RBAC permissions (if passed via ?permission=a,b)
    """

    allow_authenticated_only = True

    def get(self, request):
        from common.permissions import has_perm
        from rest_framework.exceptions import PermissionDenied

        perms_raw = (request.query_params.get("permission") or "").strip()
        if perms_raw:
            perms = [p.strip() for p in perms_raw.split(",") if p.strip()]
            if not any(has_perm(request.user, p) for p in perms):
                raise PermissionDenied("ليس لديك صلاحية للوصول إلى هذه الصفحة.")
        return Response({"authorized": True, "user": MeSerializer(request.user).data})


class UserViewSet(AuditedViewSetMixin, viewsets.ModelViewSet):
    queryset = User.objects.select_related("team", "frozen_by").all()
    permission_map = {
        "list": "user.view",
        "retrieve": "user.view",
        "courses": "user.view",
        "create": "user.create",
        "update": "user.edit",
        "partial_update": "user.edit",
        "freeze": "user.freeze",
        "unfreeze": "user.freeze",
        "deactivate": "user.freeze",
        "reset_password": "user.edit",
    }
    filterset_fields = ["role", "team", "is_active", "is_frozen"]
    search_fields = ["username", "full_name", "email"]
    ordering_fields = ["full_name", "created_at", "role"]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        qs = User.objects.platform_users().select_related("team", "frozen_by")
        if user.is_president_level or user.role in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
            return qs
        if user.role in {User.Role.HEAD, User.Role.VICE}:
            if not user.team_id:
                return qs.none()
            return qs.filter(team_id=user.team_id)
        if user.role == User.Role.CONSULTANT:
            if not user.team_id:
                return qs.none()
            return qs.filter(team_id=user.team_id)
        if user.role == User.Role.HR_MONITOR:
            monitored_ids = list(
                HRAssignment.objects.filter(hr_user=user, is_active=True).values_list(
                    "monitored_team_id", flat=True
                )
            )
            return qs.filter(Q(team_id__in=monitored_ids) | Q(team_id=user.team_id), is_active=True)
        return qs.none()

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action in {"update", "partial_update"}:
            return UserAdminUpdateSerializer
        user = self.request.user
        role = getattr(user, "role", None)
        if getattr(user, "is_president_level", False) or role == User.Role.VICE_PRESIDENT:
            return UserFullSerializer
        if role in {User.Role.HEAD, User.Role.VICE}:
            return UserTeamLeaderSerializer
        if role == User.Role.HEAD_HR:
            return UserHeadHRSerializer
        if role == User.Role.HR_MONITOR:
            return UserHRSerializer
        return UserMemberSerializer

    def _assert_manageable_target(self, actor, target, *, new_role=None, new_team_id=None):
        if actor.is_president_level:
            return
        privileged_for_hr = {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT}
        privileged_for_team = {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT, User.Role.HEAD_HR}
        if actor.role == User.Role.HEAD_HR:
            if (target and target.role in privileged_for_hr) or (new_role in privileged_for_hr):
                raise PermissionDenied("هيد الـ HR لا يمتلك صلاحية على الاستشاريين أو رئيس الاتحاد أو نائبه.")
            return
        if actor.role in {User.Role.CONSULTANT, User.Role.HEAD}:
            if target and target.team_id != actor.team_id:
                raise Http404()
            if (target and target.role in privileged_for_team) or (new_role in privileged_for_team):
                raise PermissionDenied("غير مسموح بالتعديل على هذا الدور.")
            if new_team_id is not None and str(new_team_id) != str(actor.team_id):
                raise PermissionDenied("نقل الأعضاء خارج التيم متاح لرئيس الاتحاد فقط.")
            if actor.role == User.Role.HEAD and new_role == User.Role.HEAD and (not target or target.role != User.Role.HEAD):
                raise PermissionDenied("ترقية عضو إلى Head تتم عبر رئيس الاتحاد أو الاستشاري.")
            return
        raise PermissionDenied("ليس لديك صلاحية لإدارة هذا الحساب.")

    def create(self, request, *args, **kwargs):
        from apps.audit.models import ChangeRequest
        from apps.audit.serializers import ChangeRequestSerializer
        from apps.audit.services import submit_change_request

        actor = request.user
        serializer = UserCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        req_role = v.get("role", User.Role.MEMBER)
        req_team = v.get("team")
        self._assert_manageable_target(
            actor,
            None,
            new_role=req_role,
            new_team_id=req_team.id if req_team else None,
        )

        if actor.role == User.Role.HEAD_HR:
            payload = {
                "username": v["username"],
                "email": v["email"],
                "password": request.data.get("password", ""),
                "full_name": v["full_name"],
                "phone": v.get("phone", ""),
                "role": req_role,
                "team": str(req_team.id) if req_team else None,
            }
            cr = submit_change_request(
                actor=actor,
                action=ChangeRequest.Action.CREATE,
                target_model="accounts.User",
                payload=payload,
                reason=(request.data.get("reason") or "").strip(),
            )
            return Response(
                {
                    "pending_approval": True,
                    "detail": "تم إرسال طلب إضافة العضو إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                    "change_request": ChangeRequestSerializer(cr).data,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(UserFullSerializer(serializer.instance).data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        from apps.audit.models import ChangeRequest
        from apps.audit.serializers import ChangeRequestSerializer
        from apps.audit.services import submit_change_request

        partial = kwargs.pop("partial", False)
        target = self.get_object()
        actor = request.user
        serializer = UserAdminUpdateSerializer(target, data=request.data, partial=partial, context={"request": request})
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        new_team = v.get("team", target.team)
        self._assert_manageable_target(
            actor,
            target,
            new_role=v.get("role"),
            new_team_id=new_team.id if new_team else None,
        )

        if actor.role == User.Role.HEAD_HR or (actor.role == User.Role.HEAD and v.get("is_active") is False):
            payload = {}
            for key in ("full_name", "email", "phone", "role", "is_active", "enrolled_courses"):
                if key in v:
                    payload[key] = v[key]
            if "team" in v:
                payload["team"] = str(v["team"].id) if v["team"] else None
            cr = submit_change_request(
                actor=actor,
                action=ChangeRequest.Action.UPDATE,
                target_model="accounts.User",
                target_object_id=target.pk,
                payload=payload,
                base_updated_at=target.updated_at,
                reason=(request.data.get("reason") or "").strip(),
            )
            return Response(
                {
                    "pending_approval": True,
                    "detail": "تم إرسال طلب التعديل إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                    "change_request": ChangeRequestSerializer(cr).data,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        self.perform_update(serializer)
        out_cls = UserFullSerializer if actor.is_president_level else UserHRSerializer
        return Response(out_cls(target).data)

    def perform_update(self, serializer):
        from apps.audit.services import log_action

        target = serializer.instance
        db_prev = User.objects.filter(pk=target.pk).values("role", "team_id", "enrolled_courses").first() or {}
        old_role = db_prev.get("role")
        old_team = str(db_prev.get("team_id")) if db_prev.get("team_id") else None
        old_courses = db_prev.get("enrolled_courses") or []
        updated = serializer.save()
        changes = {}
        if old_role != updated.role:
            changes["role"] = {"old": old_role, "new": updated.role}
        new_team = str(updated.team_id) if updated.team_id else None
        if old_team != new_team:
            changes["team"] = {"old": old_team, "new": new_team}
        if old_courses != (updated.enrolled_courses or []):
            changes["enrolled_courses"] = {"old": len(old_courses), "new": len(updated.enrolled_courses or [])}
        if not changes:
            changes = {"updated": True}
        log_action(
            actor=self.request.user,
            action="UPDATE",
            model="accounts.User",
            object_id=updated.pk,
            changes=changes,
            request=self.request,
        )

    @action(detail=True, methods=["post"])
    def freeze(self, request, pk=None):
        from apps.audit.models import ChangeRequest
        from apps.audit.serializers import ChangeRequestSerializer
        from apps.audit.services import submit_change_request

        target = self.get_object()
        if target.pk == request.user.pk:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "لا يمكنك تجميد حسابك الشخصي."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        self._assert_manageable_target(request.user, target)
        serializer = FreezeUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reason = (serializer.validated_data.get("reason") or "").strip()

        if request.user.role in {User.Role.HEAD_HR, User.Role.HEAD}:
            cr = submit_change_request(
                actor=request.user,
                action=ChangeRequest.Action.UPDATE,
                target_model="accounts.User",
                target_object_id=target.pk,
                payload={"operation": "freeze", "reason": reason},
                base_updated_at=target.updated_at,
                reason=reason,
            )
            return Response(
                {
                    "pending_approval": True,
                    "detail": "تم إرسال طلب التجميد إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                    "change_request": ChangeRequestSerializer(cr).data,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        freeze_user(target, reason=reason, by=request.user)
        out_cls = UserFullSerializer if request.user.is_president_level else UserHRSerializer
        return Response(out_cls(target).data)

    @action(detail=True, methods=["post"])
    def unfreeze(self, request, pk=None):
        from apps.audit.models import ChangeRequest
        from apps.audit.serializers import ChangeRequestSerializer
        from apps.audit.services import submit_change_request

        target = self.get_object()
        self._assert_manageable_target(request.user, target)
        if request.user.role == User.Role.HEAD:
            raise PermissionDenied("فك التجميد يتم عن طريق رئيس الاتحاد أو الاستشاري.")
        if request.user.role == User.Role.HEAD_HR:
            cr = submit_change_request(
                actor=request.user,
                action=ChangeRequest.Action.UPDATE,
                target_model="accounts.User",
                target_object_id=target.pk,
                payload={"operation": "unfreeze"},
                base_updated_at=target.updated_at,
                reason=(request.data.get("reason") or "").strip(),
            )
            return Response(
                {
                    "pending_approval": True,
                    "detail": "تم إرسال طلب فك التجميد إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                    "change_request": ChangeRequestSerializer(cr).data,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        unfreeze_user(target, by=request.user)
        out_cls = UserFullSerializer if request.user.is_president_level else UserHRSerializer
        return Response(out_cls(target).data)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        from apps.audit.models import ChangeRequest
        from apps.audit.serializers import ChangeRequestSerializer
        from apps.audit.services import log_action, submit_change_request
        from .services import blacklist_user_tokens

        target = self.get_object()
        if target.pk == request.user.pk:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "لا يمكنك تعطيل حسابك الشخصي."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        self._assert_manageable_target(request.user, target)

        if request.user.role in {User.Role.HEAD_HR, User.Role.HEAD}:
            cr = submit_change_request(
                actor=request.user,
                action=ChangeRequest.Action.DELETE,
                target_model="accounts.User",
                target_object_id=target.pk,
                payload={"operation": "deactivate"},
                base_updated_at=target.updated_at,
                reason=(request.data.get("reason") or "").strip(),
            )
            return Response(
                {
                    "pending_approval": True,
                    "detail": "تم إرسال طلب الحذف/التعطيل إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                    "change_request": ChangeRequestSerializer(cr).data,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        target.is_active = False
        target.save(update_fields=["is_active", "updated_at"])
        blacklist_user_tokens(target)
        log_action(
            actor=request.user,
            action="DELETE",
            model="accounts.User",
            object_id=target.pk,
            changes={"is_active": {"old": True, "new": False}},
            request=request,
        )
        out_cls = UserFullSerializer if request.user.is_president_level else UserHRSerializer
        return Response(out_cls(target).data)

    @action(detail=False, methods=["get"], url_path="courses")
    def courses(self, request):
        if not (request.user.is_president_level or request.user.role == User.Role.VICE_PRESIDENT):
            raise PermissionDenied("قسم المواد الدراسية متاح لرئيس الاتحاد ونائب الرئيس والإدارة العليا فقط.")

        users_qs = User.objects.platform_users().select_related("team", "frozen_by").order_by("full_name")
        users_data = UserFullSerializer(users_qs, many=True).data

        course_index = {}
        for u in users_data:
            for c in u.get("enrolled_courses") or []:
                name = str(c.get("name") or "").strip() if isinstance(c, dict) else str(c).strip()
                code = str(c.get("code") or "").strip() if isinstance(c, dict) else ""
                hours = str(c.get("hours") or "").strip() if isinstance(c, dict) else ""
                if not name:
                    continue
                key = f"{code.lower()}::{name.lower()}"
                if key not in course_index:
                    course_index[key] = {"key": key, "code": code, "name": name, "hours": hours, "users_count": 0}
                course_index[key]["users_count"] += 1

        courses_list = sorted(course_index.values(), key=lambda x: (x["name"], x["code"]))
        return Response({"courses": courses_list, "users": users_data})

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        from apps.audit.services import log_action

        target = self.get_object()
        if not request.user.is_president_level and request.user.role != User.Role.CONSULTANT:
            raise PermissionDenied("إعادة تعيين كلمة المرور المباشرة متاحة لرئيس الاتحاد والاستشاري فقط.")
        self._assert_manageable_target(request.user, target)
        serializer = ResetPasswordSerializer(
            data=request.data, context={"target_user": target}
        )
        serializer.is_valid(raise_exception=True)
        target.set_password(serializer.validated_data["temporary_password"])
        target.must_change_password = True
        target.save(update_fields=["password", "must_change_password", "updated_at"])
        log_action(
            actor=request.user,
            action="UPDATE",
            model="accounts.User",
            object_id=target.pk,
            changes={"password_reset": "تم التغيير"},
            request=request,
        )
        return Response({"detail": "تم تعيين كلمة المرور المؤقتة بنجاح."})


class HRAssignmentViewSet(AuditedViewSetMixin, viewsets.ModelViewSet):
    queryset = HRAssignment.objects.select_related("hr_user", "monitored_team").filter(hr_user__is_superuser=False)
    serializer_class = HRAssignmentSerializer
    vp_write_allowed = True
    permission_map = {
        "list": "user.view",
        "retrieve": "user.view",
        "create": "hr.assign",
        "update": "hr.assign",
        "partial_update": "hr.assign",
        "destroy": "hr.assign",
    }
    filterset_fields = ["hr_user", "monitored_team", "is_active"]
