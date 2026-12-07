from rest_framework import serializers
from .models import AuditLog, ChangeRequest

ACTION_LABELS = {
    "CREATE": "إنشاء",
    "UPDATE": "تعديل",
    "DELETE": "حذف / أرشفة",
    "READ_SENSITIVE": "اطلاع على سجل حساس",
    "LOGIN": "تسجيل دخول",
    "LOGIN_FAILED": "محاولة دخول فاشلة",
    "FREEZE": "تجميد حساب",
    "UNFREEZE": "فك تجميد حساب",
    "APPROVE": "موافقة واعتماد",
    "REJECT": "رفض",
    "EXPORT": "تصدير ملف",
}

MODEL_LABELS = {
    "accounts.User": "حسابات الأعضاء",
    "accounts.HRAssignment": "تعيينات مراقبي HR",
    "teams.Team": "التيمات",
    "rbac.RolePermission": "صلاحيات الأدوار",
    "tasks.Task": "المهام",
    "events.Event": "الفعاليات",
    "finance.Transaction": "المعاملات المالية",
    "finance.MonthlyBudget": "الميزانيات الشهرية",
    "partnerships.Partner": "الشراكات",
    "partnerships.PartnerContractFile": "ملفات عقود الشراكات",
    "meetings.Meeting": "الاجتماعات",
    "meetings.Minutes": "محاضر الاجتماعات",
    "attendance.AttendanceRecord": "الحضور والغياب",
    "announcements.Announcement": "الإعلانات",
    "scoring.ScoringPeriod": "فترات التقييم",
    "scoring.HRScore": "سكور الـ HR",
    "scoring.HeadScore": "سكور الهيد",
    "scoring.HRMonthlyReport": "التقارير الشهرية للـ HR",
    "scoring.Total": "المجموع النهائي للسكور",
    "scoring.Leaderboard": "لوحة ترتيب السكور",
    "scoring.MemberHistory": "تاريخ أداء عضو",
    "audit.ChangeRequest": "طلبات التعديل",
}

FIELD_LABELS = {
    "title": "العنوان",
    "body": "المحتوى",
    "description": "الوصف",
    "priority": "الأولوية",
    "deadline": "الموعد النهائي",
    "status": "الحالة",
    "team": "التيم",
    "budget_planned": "الميزانية المخططة",
    "location": "المكان",
    "start_datetime": "تاريخ البداية",
    "end_datetime": "تاريخ النهاية",
    "type": "النوع",
    "amount": "المبلغ",
    "currency": "العملة",
    "reason": "السبب",
    "category": "التصنيف",
    "date": "التاريخ",
    "name": "الاسم",
    "code": "الكود",
    "website": "الموقع الإلكتروني",
    "start_date": "تاريخ البداية",
    "end_date": "تاريخ النهاية",
    "contact_person": "مسؤول التواصل",
    "phone": "الهاتف",
    "email": "البريد الإلكتروني",
    "agreement_notes": "ملخص الاتفاق",
    "is_archived": "مؤرشف",
    "is_active": "نشط",
    "is_frozen": "مجمد",
    "role": "الدور",
    "full_name": "الاسم الكامل",
    "username": "اسم المستخدم",
    "password": "كلمة المرور",
    "enrolled_courses": "المواد المسجلة",
    "operation": "نوع العملية",
    "month": "الشهر",
    "planned_budget": "الميزانية المخططة",
}

OPERATION_LABELS = {
    "freeze": "تجميد الحساب",
    "unfreeze": "فك تجميد الحساب",
    "assign_team": "نقل وتغيير الدور داخل التيم",
    "deactivate": "تعطيل الحساب",
}


SKIP_SUMMARY_KEYS = {
    "requested_by_id",
    "requested_by_name",
    "requested_by_role",
    "change_request_id",
    "approved_from_cr",
    "target_object_id",
    "stripped_old_role_bindings",
    "by_system",
    "_hidden_from_president",
}


def _format_changes_summary(changes: dict) -> str:
    if not isinstance(changes, dict) or not changes:
        return "عملية مسجلة"
    parts = []
    for k, v in changes.items():
        if k in SKIP_SUMMARY_KEYS:
            continue
        if k == "after" and isinstance(v, dict):
            title = v.get("title") or v.get("name") or v.get("full_name") or v.get("username")
            return f"عنصر جديد: {title}" if title else "تم إنشاء عنصر جديد"
        if k == "after" and v == "created":
            return "تم الإنشاء"
        label = FIELD_LABELS.get(k, k)
        if isinstance(v, dict) and ("old" in v or "new" in v):
            parts.append(f"{label}: من «{v.get('old') or '-'}» إلى «{v.get('new') or '-'}»")
        elif k == "target_model":
            parts.append(f"القسم المستهدف: {MODEL_LABELS.get(str(v), v)}")
        elif k == "target_action":
            parts.append(f"الإجراء المطلوب: {ACTION_LABELS.get(str(v), v)}")
        elif k == "review_note":
            parts.append(f"ملاحظة المراجعة: {v}")
        elif k == "reason":
            if v:
                parts.append(f"السبب: {v}")
        elif k == "detail":
            parts.append(str(v))
        elif k == "status" and isinstance(v, str):
            parts.append(v)
        elif k == "username":
            parts.append(f"اسم المستخدم: {v}")
        elif k == "success":
            parts.append("دخول ناجح")
        elif k == "password" or k == "password_reset":
            parts.append("تم تحديث كلمة المرور")
        elif k == "is_void":
            parts.append("تم إلغاء المعاملة المالية")
        elif k == "void_reason":
            parts.append(f"سبب الإلغاء: {v}")
        elif k == "format":
            parts.append(f"صيغة التصدير: {str(v).upper()}")
        elif k == "override_reason":
            parts.append(f"سبب التعديل بعد الاعتماد: {v}")
        elif k == "file_uploaded":
            parts.append(f"رفع ملف: {v}")
        elif k == "deleted":
            parts.append("تم الحذف / التعطيل")
        else:
            parts.append(f"{label}: {v}")
    return " | ".join(parts) if parts else "عملية مسجلة"


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.full_name", read_only=True, default="النظام")
    actor_role = serializers.CharField(source="actor.get_role_display", read_only=True, default="نظام")
    executed_by_name = serializers.CharField(source="actor.full_name", read_only=True, default="النظام")
    executed_by_role = serializers.CharField(source="actor.get_role_display", read_only=True, default="نظام")
    requested_by_name = serializers.SerializerMethodField()
    requested_by_role = serializers.SerializerMethodField()
    execution_mode = serializers.SerializerMethodField()
    request_reason = serializers.SerializerMethodField()
    action_label = serializers.SerializerMethodField()
    model_label = serializers.SerializerMethodField()
    summary_text = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor",
            "actor_name",
            "actor_role",
            "executed_by_name",
            "executed_by_role",
            "requested_by_name",
            "requested_by_role",
            "execution_mode",
            "request_reason",
            "action",
            "action_label",
            "model",
            "model_label",
            "object_id",
            "changes",
            "summary_text",
            "ip_address",
            "user_agent",
            "created_at",
        ]
        read_only_fields = fields

    def _resolve_cr_info(self, obj):
        cache_attr = "_resolved_cr_info"
        cached = getattr(obj, cache_attr, None)
        if cached is not None:
            return cached
        ch = obj.changes if isinstance(obj.changes, dict) else {}
        req_name = ch.get("requested_by_name")
        req_role = ch.get("requested_by_role")
        reason = ch.get("reason") or ""
        if req_name:
            info = (req_name, req_role or "", reason)
            setattr(obj, cache_attr, info)
            return info

        cr_id = None
        if obj.model == "audit.ChangeRequest" and obj.object_id:
            cr_id = str(obj.object_id)
        else:
            cr_id = ch.get("change_request_id") or ch.get("approved_from_cr")
            if cr_id is not None:
                cr_id = str(cr_id)

        if cr_id:
            cr_map = self.context.get("cr_map") or {}
            cr = cr_map.get(cr_id)
            if cr is None and "cr_map" not in self.context:
                cr = ChangeRequest.objects.filter(pk=cr_id).select_related("requested_by").first()
            if cr and cr.requested_by_id:
                info = (cr.requested_by.full_name, cr.requested_by.get_role_display(), reason or cr.reason or "")
                setattr(obj, cache_attr, info)
                return info

        info = (None, None, reason)
        setattr(obj, cache_attr, info)
        return info

    def get_requested_by_name(self, obj):
        return self._resolve_cr_info(obj)[0]

    def get_requested_by_role(self, obj):
        return self._resolve_cr_info(obj)[1]

    def get_execution_mode(self, obj):
        return "REQUESTED" if self._resolve_cr_info(obj)[0] else "DIRECT"

    def get_request_reason(self, obj):
        return self._resolve_cr_info(obj)[2] or ""

    def get_action_label(self, obj):
        return ACTION_LABELS.get(obj.action, obj.action)

    def get_model_label(self, obj):
        return MODEL_LABELS.get(obj.model, obj.model)

    def get_summary_text(self, obj):
        return _format_changes_summary(obj.changes)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        is_super = bool(request and getattr(getattr(request, "user", None), "is_superuser", False))
        if not is_super:
            data["ip_address"] = None
            data["user_agent"] = ""
        return data


def _get_target_model_and_serializer(target_model: str):
    if target_model == "tasks.Task":
        from apps.tasks.models import Task
        from apps.tasks.serializers import TaskWriteSerializer
        return Task, TaskWriteSerializer
    if target_model == "events.Event":
        from apps.events.models import Event
        from apps.events.serializers import EventSerializer
        return Event, EventSerializer
    if target_model == "finance.Transaction":
        from apps.finance.models import Transaction
        from apps.finance.serializers import TransactionSerializer
        return Transaction, TransactionSerializer
    if target_model == "finance.MonthlyBudget":
        from apps.finance.models import MonthlyBudget
        from apps.finance.serializers import MonthlyBudgetSerializer
        return MonthlyBudget, MonthlyBudgetSerializer
    if target_model == "partnerships.Partner":
        from apps.partnerships.models import Partner
        from apps.partnerships.serializers import PartnerPresidentSerializer
        return Partner, PartnerPresidentSerializer
    if target_model == "teams.Team":
        from apps.teams.models import Team
        from apps.teams.serializers import TeamSerializer
        return Team, TeamSerializer
    if target_model == "meetings.Meeting":
        from apps.meetings.models import Meeting
        from apps.meetings.serializers import MeetingSerializer
        return Meeting, MeetingSerializer
    if target_model == "announcements.Announcement":
        from apps.announcements.models import Announcement
        from apps.announcements.serializers import AnnouncementSerializer
        return Announcement, AnnouncementSerializer
    if target_model == "accounts.User":
        from apps.accounts.models import User
        from apps.accounts.serializers import UserAdminUpdateSerializer
        return User, UserAdminUpdateSerializer
    raise serializers.ValidationError({"target_model": "الموديل المستهدف غير مسموح."})


def _format_courses_val(val) -> str:
    if not isinstance(val, list) or not val:
        return "لا توجد مواد"
    parts = []
    for c in val:
        if isinstance(c, dict):
            name = str(c.get("name") or "").strip()
            code = str(c.get("code") or "").strip()
            hours = str(c.get("hours") or "").strip()
            label = f"{code} - {name}" if code and name else (name or code)
            if hours:
                label = f"{label} ({hours} س)"
            if label:
                parts.append(label)
        elif str(c).strip():
            parts.append(str(c).strip())
    return " · ".join(parts) if parts else "لا توجد مواد"


def _safe_display_val(field: str, val, team_map: dict | None = None):
    if val in (None, ""):
        return "بدون تيم" if field == "team" else "—"
    if field == "password":
        return "••••••••"
    if field == "operation":
        return OPERATION_LABELS.get(str(val), str(val))
    if field == "team":
        if team_map is not None and str(val) in team_map:
            return team_map[str(val)]
        from apps.teams.models import Team
        t = Team.objects.filter(pk=val).first()
        return f"{t.name} ({t.code})" if t else str(val)
    if field == "role":
        from apps.accounts.models import User
        try:
            return User.Role(str(val)).label
        except ValueError:
            return str(val)
    if field == "enrolled_courses":
        return _format_courses_val(val)
    if isinstance(val, bool):
        return "نعم" if val else "لا"
    return str(val)


class ChangeRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.CharField(source="requested_by.full_name", read_only=True)
    requested_by_role = serializers.CharField(source="requested_by.get_role_display", read_only=True)
    reviewed_by_name = serializers.CharField(source="reviewed_by.full_name", read_only=True, default=None)
    target_model_label = serializers.SerializerMethodField()
    action_label = serializers.CharField(source="get_action_display", read_only=True)
    diff = serializers.SerializerMethodField()
    diff_rows = serializers.SerializerMethodField()
    payload = serializers.JSONField(default=dict)
    reason = serializers.CharField(required=False, allow_blank=True, default="")

    class Meta:
        model = ChangeRequest
        fields = [
            "id",
            "requested_by",
            "requested_by_name",
            "requested_by_role",
            "action",
            "action_label",
            "target_model",
            "target_model_label",
            "target_object_id",
            "payload",
            "base_updated_at",
            "reason",
            "status",
            "reviewed_by",
            "reviewed_by_name",
            "reviewed_at",
            "review_note",
            "applied_at",
            "created_at",
            "diff",
            "diff_rows",
        ]
        read_only_fields = [
            "id",
            "requested_by",
            "status",
            "reviewed_by",
            "reviewed_at",
            "review_note",
            "applied_at",
            "created_at",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if isinstance(data.get("payload"), dict) and "password" in data["payload"]:
            masked = dict(data["payload"])
            masked["password"] = "••••••••"
            data["payload"] = masked
        return data

    def get_target_model_label(self, obj):
        return MODEL_LABELS.get(obj.target_model, obj.target_model)

    def _resolve_target(self, obj):
        if not obj.target_object_id:
            return None
        target_map = self.context.get("target_map")
        if target_map is not None:
            return target_map.get((obj.target_model, str(obj.target_object_id)))
        model_cls, _ = _get_target_model_and_serializer(obj.target_model)
        qs = model_cls.objects.filter(pk=obj.target_object_id)
        if obj.target_model == "accounts.User":
            qs = qs.select_related("team")
        return qs.first()

    def get_diff(self, obj):
        from apps.audit.services import model_diff

        payload = {
            k: ("••••••••" if k == "password" else v)
            for k, v in (obj.payload or {}).items()
        }
        if obj.action == ChangeRequest.Action.CREATE or not obj.target_object_id:
            return {"old": None, "new": payload}
        target = self._resolve_target(obj)
        if not target:
            return {"old": None, "new": payload}
        snap = model_diff.snapshot(target)
        comparison = {}
        for k, new_val in payload.items():
            comparison[k] = {"old": snap.get(k), "new": new_val}
        return comparison

    def get_diff_rows(self, obj):
        from apps.audit.services import model_diff
        from apps.teams.models import Team

        team_map = self.context.get("team_map")
        if team_map is None:
            team_map = {str(t.pk): f"{t.name} ({t.code})" for t in Team.objects.all()}
        payload = obj.payload or {}
        if obj.action == ChangeRequest.Action.CREATE or not obj.target_object_id:
            return [
                {
                    "field": k,
                    "label": FIELD_LABELS.get(k, k),
                    "old": "— (إنشاء جديد)",
                    "new": _safe_display_val(k, v, team_map=team_map),
                }
                for k, v in payload.items()
            ]
        target = self._resolve_target(obj)
        snap = model_diff.snapshot(target) if target else {}

        if obj.action == ChangeRequest.Action.DELETE:
            if obj.target_model == "accounts.User" and target is not None:
                team_label = f"{target.team.name} ({target.team.code})" if target.team else "بدون تيم"
                return [
                    {"field": "full_name", "label": "العضو المستهدف", "old": target.full_name, "new": "حذف / تعطيل الحساب"},
                    {"field": "role", "label": "الدور", "old": target.get_role_display(), "new": "معطل"},
                    {"field": "team", "label": "التيم", "old": team_label, "new": "—"},
                ]
            item_name = getattr(target, "title", None) or getattr(target, "name", None) or "العنصر المستهدف"
            return [{"field": "status", "label": "الإجراء", "old": str(item_name), "new": "حذف / تعطيل / أرشفة"}]

        rows = []
        if obj.target_model == "accounts.User" and target is not None:
            team_label = f"{target.team.name} ({target.team.code})" if target.team else "بدون تيم"
            rows.append(
                {
                    "field": "target_user",
                    "label": "العضو المستهدف",
                    "old": f"{target.full_name} ({target.get_role_display()})",
                    "new": f"التيم الحالي: {team_label}",
                }
            )
        for k, new_val in payload.items():
            old_raw = snap.get("team_id") if k == "team" and "team" not in snap else snap.get(k)
            rows.append(
                {
                    "field": k,
                    "label": FIELD_LABELS.get(k, k),
                    "old": _safe_display_val(k, old_raw, team_map=team_map) if old_raw not in (None, "") else ("بدون تيم" if k == "team" else "—"),
                    "new": _safe_display_val(k, new_val, team_map=team_map) if new_val not in (None, "") else ("بدون تيم" if k == "team" else "—"),
                }
            )
        return rows

    def validate(self, attrs):
        from apps.accounts.models import User

        action = attrs.get("action")
        target_model = attrs.get("target_model")
        target_id = attrs.get("target_object_id")
        payload = attrs.get("payload") or {}
        attrs["reason"] = (attrs.get("reason") or "").strip()
        request = self.context.get("request")
        actor = getattr(request, "user", None)

        allowed = {code for code, _ in ChangeRequest.ALLOWED_MODELS}
        if target_model not in allowed:
            raise serializers.ValidationError({"target_model": "غير مسموح بطلب تعديل على هذا الموديل."})
        if action in {ChangeRequest.Action.UPDATE, ChangeRequest.Action.DELETE} and not target_id:
            raise serializers.ValidationError({"target_object_id": "معرف العنصر مطلوب للتعديل أو الحذف."})
        if action == ChangeRequest.Action.CREATE and target_id:
            raise serializers.ValidationError({"target_object_id": "لا يجب إرسال معرف عنصر عند الإنشاء."})

        target_obj = None
        if target_id:
            model_cls, _ = _get_target_model_and_serializer(target_model)
            target_obj = model_cls.objects.filter(pk=target_id).first()
            if not target_obj or (target_model == "accounts.User" and (target_obj.is_superuser or target_obj.username == "shiro")):
                raise serializers.ValidationError({"target_object_id": "العنصر المستهدف غير موجود."})
            if not attrs.get("base_updated_at") and hasattr(target_obj, "updated_at"):
                attrs["base_updated_at"] = target_obj.updated_at

        # Strict security guards on accounts.User requests
        if target_model == "accounts.User":
            from apps.accounts.serializers import normalize_enrolled_courses

            is_vp_courses_only = (
                actor
                and actor.role == User.Role.VICE_PRESIDENT
                and action == ChangeRequest.Action.UPDATE
                and set(payload.keys()) == {"enrolled_courses"}
            )
            if payload.get("is_superuser") or payload.get("is_staff"):
                raise serializers.ValidationError({"payload": "غير مسموح بتعديل صلاحيات الإدارة العليا."})
            requested_role = payload.get("role")
            if requested_role in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}:
                raise serializers.ValidationError({"payload": "لا يمكن تعيين أو ترقية هذا الدور عبر طلبات التعديل."})
            if not is_vp_courses_only and target_obj is not None and getattr(target_obj, "role", None) in {
                User.Role.PRESIDENT,
                User.Role.VICE_PRESIDENT,
            }:
                raise serializers.ValidationError({"target_object_id": "لا يمكن تعديل حساب رئيس الاتحاد أو نائبه عبر الطلبات."})

            if "enrolled_courses" in payload:
                payload["enrolled_courses"] = normalize_enrolled_courses(payload["enrolled_courses"])

            if actor and actor.role == User.Role.VICE_PRESIDENT:
                from apps.accounts.serializers import UserAdminUpdateSerializer, UserCreateSerializer
                from apps.teams.models import Team

                op = payload.get("operation")
                if action == ChangeRequest.Action.CREATE:
                    ser = UserCreateSerializer(data=payload, context={"request": request})
                    ser.is_valid(raise_exception=True)
                elif action == ChangeRequest.Action.UPDATE:
                    if op in {"freeze", "unfreeze"}:
                        pass
                    elif op == "assign_team":
                        if not payload.get("team") or not Team.objects.filter(pk=payload.get("team")).exists():
                            raise serializers.ValidationError({"payload": "التيم المستهدف غير موجود."})
                        if payload.get("role") not in {c[0] for c in User.Role.choices} or payload.get("role") in {
                            User.Role.PRESIDENT,
                            User.Role.VICE_PRESIDENT,
                        }:
                            raise serializers.ValidationError({"payload": "الدور المحدد غير صالح."})
                    else:
                        allowed_keys = {"full_name", "email", "phone", "role", "team", "is_active", "enrolled_courses"}
                        unknown = set(payload.keys()) - allowed_keys
                        if unknown:
                            raise serializers.ValidationError({"payload": f"حقول غير مدعومة في طلب التعديل: {', '.join(sorted(unknown))}"})
                        if not is_vp_courses_only:
                            check_copy = User(
                                pk=target_obj.pk,
                                username=target_obj.username,
                                email=target_obj.email,
                                full_name=target_obj.full_name,
                                phone=target_obj.phone,
                                role=target_obj.role,
                                team=target_obj.team,
                                is_active=target_obj.is_active,
                            )
                            ser = UserAdminUpdateSerializer(check_copy, data=payload, partial=True, context={"request": request})
                            ser.is_valid(raise_exception=True)
                elif action != ChangeRequest.Action.DELETE:
                    raise serializers.ValidationError({"action": "إجراء غير صالح."})
            elif actor and actor.role == User.Role.HEAD_HR:
                if requested_role == User.Role.CONSULTANT or getattr(target_obj, "role", None) == User.Role.CONSULTANT:
                    raise serializers.ValidationError({"payload": "هيد الـ HR لا يمتلك صلاحية على الاستشاريين."})
            elif actor and actor.role == User.Role.HEAD:
                op = payload.get("operation")
                if not (action == ChangeRequest.Action.DELETE or (action == ChangeRequest.Action.UPDATE and op == "freeze")):
                    raise serializers.ValidationError({"action": "طلب الهيد على الأعضاء مقتصر على التجميد أو الحذف/التعطيل."})
                if target_obj is None or target_obj.team_id != actor.team_id or target_obj.pk == actor.pk:
                    raise serializers.ValidationError({"target_object_id": "يمكنك طلب هذا الإجراء لأعضاء تيمك فقط."})
                if target_obj.role in {User.Role.CONSULTANT, User.Role.HEAD_HR, User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}:
                    raise serializers.ValidationError({"target_object_id": "غير مسموح باتخاذ هذا الإجراء ضد هذا الدور."})
            elif actor and not actor.is_president_level:
                raise serializers.ValidationError({"target_model": "غير مصرح بتقديم هذا الطلب."})
        elif actor and actor.role in {User.Role.HEAD_HR, User.Role.HEAD}:
            raise serializers.ValidationError({"target_model": "طلبات التعديل لهذا الدور مقتصرة على إدارة الأعضاء."})

        return attrs


class ChangeRequestRejectSerializer(serializers.Serializer):
    review_note = serializers.CharField(min_length=3)
