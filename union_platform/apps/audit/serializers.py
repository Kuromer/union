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
    "scoring.ScoringPeriod": "فترات التقييم",
    "scoring.HRScore": "سكور الـ HR",
    "scoring.HeadScore": "سكور الهيد",
    "scoring.Total": "المجموع النهائي للسكور",
    "scoring.Leaderboard": "لوحة ترتيب السكور",
    "scoring.MemberHistory": "تاريخ أداء عضو",
    "audit.ChangeRequest": "طلبات التعديل",
}

FIELD_LABELS = {
    "title": "العنوان",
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
    "month": "الشهر",
    "planned_budget": "الميزانية المخططة",
}


def _format_changes_summary(changes: dict) -> str:
    if not isinstance(changes, dict) or not changes:
        return "عملية مسجلة"
    parts = []
    for k, v in changes.items():
        if k == "after" and isinstance(v, dict):
            title = v.get("title") or v.get("name") or v.get("full_name") or v.get("username")
            return f"عنصر جديد: {title}" if title else "تم إنشاء عنصر جديد"
        if k == "after" and v == "created":
            return "تم الإنشاء"
        label = FIELD_LABELS.get(k, k)
        if isinstance(v, dict) and ("old" in v or "new" in v):
            parts.append(f"{label}: من «{v.get('old') or '-'}» إلى «{v.get('new') or '-'}»")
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
    return " | ".join(parts)


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.full_name", read_only=True, default="النظام")
    actor_role = serializers.CharField(source="actor.get_role_display", read_only=True, default="نظام")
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

    def get_action_label(self, obj):
        return ACTION_LABELS.get(obj.action, obj.action)

    def get_model_label(self, obj):
        return MODEL_LABELS.get(obj.model, obj.model)

    def get_summary_text(self, obj):
        return _format_changes_summary(obj.changes)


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
    if target_model == "partnerships.Partner":
        from apps.partnerships.models import Partner
        from apps.partnerships.serializers import PartnerPresidentSerializer
        return Partner, PartnerPresidentSerializer
    raise serializers.ValidationError({"target_model": "الموديل المستهدف غير مسموح."})


class ChangeRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.CharField(source="requested_by.full_name", read_only=True)
    requested_by_role = serializers.CharField(source="requested_by.get_role_display", read_only=True)
    reviewed_by_name = serializers.CharField(source="reviewed_by.full_name", read_only=True, default=None)
    target_model_label = serializers.SerializerMethodField()
    action_label = serializers.CharField(source="get_action_display", read_only=True)
    diff = serializers.SerializerMethodField()
    diff_rows = serializers.SerializerMethodField()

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

    def get_target_model_label(self, obj):
        return MODEL_LABELS.get(obj.target_model, obj.target_model)

    def get_diff(self, obj):
        from apps.audit.services import model_diff

        if obj.action == ChangeRequest.Action.CREATE or not obj.target_object_id:
            return {"old": None, "new": obj.payload}
        model_cls, _ = _get_target_model_and_serializer(obj.target_model)
        target = model_cls.objects.filter(pk=obj.target_object_id).first()
        if not target:
            return {"old": None, "new": obj.payload}
        snap = model_diff.snapshot(target)
        comparison = {}
        for k, new_val in (obj.payload or {}).items():
            comparison[k] = {"old": snap.get(k), "new": new_val}
        return comparison

    def get_diff_rows(self, obj):
        from apps.audit.services import model_diff

        payload = obj.payload or {}
        if obj.action == ChangeRequest.Action.CREATE or not obj.target_object_id:
            return [
                {"field": k, "label": FIELD_LABELS.get(k, k), "old": "— (إنشاء جديد)", "new": str(v)}
                for k, v in payload.items()
            ]
        model_cls, _ = _get_target_model_and_serializer(obj.target_model)
        target = model_cls.objects.filter(pk=obj.target_object_id).first()
        snap = model_diff.snapshot(target) if target else {}
        if obj.action == ChangeRequest.Action.DELETE:
            return [{"field": "status", "label": "الإجراء", "old": "نشط", "new": "حذف / أرشفة / إلغاء"}]
        rows = []
        for k, new_val in payload.items():
            rows.append(
                {
                    "field": k,
                    "label": FIELD_LABELS.get(k, k),
                    "old": str(snap.get(k, "—")) if snap.get(k) not in (None, "") else "—",
                    "new": str(new_val) if new_val not in (None, "") else "—",
                }
            )
        return rows

    def validate(self, attrs):
        action = attrs.get("action")
        target_model = attrs.get("target_model")
        target_id = attrs.get("target_object_id")
        allowed = {code for code, _ in ChangeRequest.ALLOWED_MODELS}
        if target_model not in allowed:
            raise serializers.ValidationError({"target_model": "غير مسموح بطلب تعديل على هذا الموديل."})
        if action in {ChangeRequest.Action.UPDATE, ChangeRequest.Action.DELETE} and not target_id:
            raise serializers.ValidationError({"target_object_id": "معرف العنصر مطلوب للتعديل أو الحذف."})
        if action == ChangeRequest.Action.CREATE and target_id:
            raise serializers.ValidationError({"target_object_id": "لا يجب إرسال معرف عنصر عند الإنشاء."})
        if target_id:
            model_cls, _ = _get_target_model_and_serializer(target_model)
            obj = model_cls.objects.filter(pk=target_id).first()
            if not obj:
                raise serializers.ValidationError({"target_object_id": "العنصر المستهدف غير موجود."})
            if not attrs.get("base_updated_at") and hasattr(obj, "updated_at"):
                attrs["base_updated_at"] = obj.updated_at
        return attrs


class ChangeRequestRejectSerializer(serializers.Serializer):
    review_note = serializers.CharField(min_length=3)
