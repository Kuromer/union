import csv
from decimal import Decimal
import django_filters
from django.db.models import Q, Sum
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.audit.services import log_action, model_diff
from apps.events.models import Event
from common.exceptions import ConflictError
from common.files import serve_protected_file
from .models import MonthlyBudget, Transaction
from .serializers import MonthlyBudgetSerializer, TransactionSerializer, VoidTransactionSerializer


class TransactionFilter(django_filters.FilterSet):
    from_date = django_filters.DateFilter(field_name="date", lookup_expr="gte")
    to_date = django_filters.DateFilter(field_name="date", lookup_expr="lte")
    month = django_filters.CharFilter(method="filter_month")
    standalone = django_filters.BooleanFilter(method="filter_standalone")

    class Meta:
        model = Transaction
        fields = ["type", "category", "event", "is_void"]

    def filter_month(self, queryset, name, value):
        parts = str(value).strip().split("-")
        if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
            return queryset.filter(date__year=int(parts[0]), date__month=int(parts[1]))
        return queryset

    def filter_standalone(self, queryset, name, value):
        if value is True:
            return queryset.filter(event__isnull=True)
        if value is False:
            return queryset.filter(event__isnull=False)
        return queryset


class TransactionViewSet(viewsets.ModelViewSet):
    queryset = Transaction.objects.select_related("event", "recorded_by", "voided_by").all()
    serializer_class = TransactionSerializer
    permission_map = {
        "list": "finance.view",
        "retrieve": "finance.view",
        "create": "finance.write",
        "update": "finance.write",
        "partial_update": "finance.write",
        "void": "finance.write",
        "attachment": "finance.view",
        "export": "finance.view",
    }
    http_method_names = ["get", "post", "patch", "head", "options"]
    filterset_class = TransactionFilter
    search_fields = ["reason", "event__title"]
    ordering_fields = ["date", "amount", "created_at"]

    def perform_create(self, serializer):
        tx = serializer.save(recorded_by=self.request.user, created_by=self.request.user)
        log_action(
            actor=self.request.user,
            action="CREATE",
            model="finance.Transaction",
            object_id=tx.pk,
            changes={"type": tx.type, "amount": str(tx.amount), "reason": tx.reason},
            request=self.request,
        )

    def perform_update(self, serializer):
        if serializer.instance.is_void:
            raise ConflictError("لا يمكن تعديل عملية مالية ملغاة.")
        before = model_diff.snapshot(serializer.instance)
        tx = serializer.save()
        after = model_diff.snapshot(tx)
        diff = model_diff.compute(before, after)
        if diff:
            log_action(
                actor=self.request.user,
                action="UPDATE",
                model="finance.Transaction",
                object_id=tx.pk,
                changes=diff,
                request=self.request,
            )

    @action(detail=True, methods=["post"])
    def void(self, request, pk=None):
        tx = self.get_object()
        if tx.is_void:
            raise ConflictError("العملية ملغاة بالفعل.")
        ser = VoidTransactionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        tx.is_void = True
        tx.void_reason = ser.validated_data["void_reason"]
        tx.voided_by = request.user
        tx.voided_at = timezone.now()
        tx.save(update_fields=["is_void", "void_reason", "voided_by", "voided_at", "updated_at"])
        log_action(
            actor=request.user,
            action="DELETE",
            model="finance.Transaction",
            object_id=tx.pk,
            changes={"is_void": True, "void_reason": tx.void_reason},
            request=request,
        )
        return Response(TransactionSerializer(tx).data)

    @action(detail=True, methods=["get"])
    def attachment(self, request, pk=None):
        tx = self.get_object()
        if not tx.attachment_path:
            return Response({"code": "NOT_FOUND", "detail": "لا يوجد مرفق لهذه العملية."}, status=status.HTTP_404_NOT_FOUND)
        return serve_protected_file(tx.attachment_path, download_name=tx.attachment_name or None)

    @action(detail=False, methods=["get"])
    def export(self, request):
        qs = self.filter_queryset(self.get_queryset())
        response = HttpResponse(content_type="text/csv; charset=utf-8-sig")
        response["Content-Disposition"] = 'attachment; filename="finance_transactions.csv"'
        writer = csv.writer(response)
        writer.writerow(["ID", "Date", "Type", "Amount", "Currency", "Category", "Reason", "Event", "Void"])
        for tx in qs:
            writer.writerow([
                str(tx.id),
                tx.date.isoformat(),
                tx.type,
                str(tx.amount),
                tx.currency,
                tx.category,
                tx.reason,
                tx.event.title if tx.event else "",
                "Yes" if tx.is_void else "No",
            ])
        log_action(actor=request.user, action="EXPORT", model="finance.Transaction", changes={"format": "csv"}, request=request)
        return response


class FinanceSummaryView(APIView):
    required_permission = "finance.view"

    def get(self, request):
        active_qs = Transaction.objects.filter(is_void=False)
        total_in = active_qs.filter(type=Transaction.Type.IN).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
        total_out = active_qs.filter(type=Transaction.Type.OUT).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
        balance = total_in - total_out
        monthly_budgets_sum = MonthlyBudget.objects.aggregate(s=Sum("planned_budget"))["s"] or Decimal("0.00")
        event_budgets_sum = Event.objects.exclude(status=Event.Status.CANCELLED).aggregate(s=Sum("budget_planned"))["s"] or Decimal("0.00")
        return Response(
            {
                "total_in": float(total_in),
                "total_out": float(total_out),
                "balance": float(balance),
                "overall_budgets_total": float(monthly_budgets_sum + event_budgets_sum),
                "currency": "EGP",
                "active_count": active_qs.count(),
                "void_count": Transaction.objects.filter(is_void=True).count(),
            }
        )


class FinanceSummaryByEventView(APIView):
    required_permission = "finance.view"

    def get(self, request):
        events = Event.objects.all().order_by("-start_datetime")
        results = []
        for ev in events:
            txs = Transaction.objects.filter(event=ev, is_void=False)
            ev_in = txs.filter(type=Transaction.Type.IN).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
            ev_out = txs.filter(type=Transaction.Type.OUT).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
            planned = ev.budget_planned
            results.append(
                {
                    "event_id": str(ev.id),
                    "event_title": ev.title,
                    "event_status": ev.status,
                    "budget_planned": float(planned),
                    "actual_in": float(ev_in),
                    "actual_out": float(ev_out),
                    "net": float(planned + ev_in - ev_out),
                    "remaining_budget": float(planned - ev_out),
                    "is_over_budget": ev_out > planned if planned > Decimal("0.00") else False,
                }
            )
        return Response({"results": results})


class FinanceSummaryMonthlyView(APIView):
    required_permission = "finance.view"

    def get(self, request):
        rows = (
            Transaction.objects.filter(is_void=False)
            .annotate(month=TruncMonth("date"))
            .values("month")
            .annotate(
                total_in=Sum("amount", filter=Q(type=Transaction.Type.IN)),
                total_out=Sum("amount", filter=Q(type=Transaction.Type.OUT)),
            )
            .order_by("month")
        )
        tx_by_month = {}
        for r in rows:
            if r["month"]:
                key = r["month"].strftime("%Y-%m")
                tx_by_month[key] = (r["total_in"] or Decimal("0.00"), r["total_out"] or Decimal("0.00"))

        budgets_by_month = {b.month.strftime("%Y-%m"): b for b in MonthlyBudget.objects.all()}
        all_months = sorted(set(tx_by_month.keys()) | set(budgets_by_month.keys()), reverse=True)

        results = []
        for m_key in all_months:
            m_in, m_out = tx_by_month.get(m_key, (Decimal("0.00"), Decimal("0.00")))
            b_obj = budgets_by_month.get(m_key)
            planned = b_obj.planned_budget if b_obj else Decimal("0.00")
            results.append(
                {
                    "month": m_key,
                    "budget_id": str(b_obj.id) if b_obj else None,
                    "planned_budget": float(planned),
                    "notes": b_obj.notes if b_obj else "",
                    "total_in": float(m_in),
                    "total_out": float(m_out),
                    "net": float(m_in - m_out),
                    "net_with_budget": float(planned + m_in - m_out),
                    "remaining_budget": float(planned - m_out),
                    "is_over_budget": m_out > planned if planned > Decimal("0.00") else False,
                }
            )
        return Response({"results": results})


class FinanceEventBudgetUpdateView(APIView):
    required_permission = "finance.write"

    def patch(self, request, event_id):
        from django.shortcuts import get_object_or_404

        ev = get_object_or_404(Event, pk=event_id)
        try:
            raw = request.data.get("budget_planned")
            new_budget = Decimal(str(raw))
        except Exception:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "قيمة الميزانية المبدئية غير صالحة."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if new_budget < Decimal("0.00"):
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "الميزانية المبدئية لا يمكن أن تكون سالبة."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        old_budget = ev.budget_planned
        ev.budget_planned = new_budget
        ev.save(update_fields=["budget_planned", "updated_at"])
        log_action(
            actor=request.user,
            action="UPDATE",
            model="events.Event",
            object_id=ev.pk,
            changes={"budget_planned": {"old": str(old_budget), "new": str(new_budget)}},
            request=request,
        )
        return Response({"event_id": str(ev.id), "event_title": ev.title, "budget_planned": float(ev.budget_planned)})


class MonthlyBudgetViewSet(viewsets.ModelViewSet):
    queryset = MonthlyBudget.objects.all()
    serializer_class = MonthlyBudgetSerializer
    permission_map = {
        "list": "finance.view",
        "retrieve": "finance.view",
        "create": "finance.write",
        "update": "finance.write",
        "partial_update": "finance.write",
        "destroy": "finance.write",
    }

    def perform_create(self, serializer):
        budget = serializer.save(created_by=self.request.user)
        log_action(
            actor=self.request.user,
            action="CREATE",
            model="finance.MonthlyBudget",
            object_id=budget.pk,
            changes={"month": budget.month.strftime("%Y-%m"), "planned_budget": str(budget.planned_budget)},
            request=self.request,
        )

    def perform_update(self, serializer):
        budget = serializer.save()
        log_action(
            actor=self.request.user,
            action="UPDATE",
            model="finance.MonthlyBudget",
            object_id=budget.pk,
            changes={"month": budget.month.strftime("%Y-%m"), "planned_budget": str(budget.planned_budget)},
            request=self.request,
        )
