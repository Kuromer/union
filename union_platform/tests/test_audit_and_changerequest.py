from datetime import timedelta
from django.core.exceptions import ValidationError
from django.utils import timezone
import pytest
from apps.audit.models import AuditLog, ChangeRequest
from apps.tasks.models import Task


@pytest.mark.django_db
def test_vp_read_only_and_change_request_approval(users, teams, auth_client):
    vp_client = auth_client(users["vp"])
    pres_client = auth_client(users["president"])

    # Direct write by VP returns READ_ONLY_USE_CHANGE_REQUEST
    direct = vp_client.post(
        "/api/v1/tasks/",
        {"title": "VP Task", "team": str(teams["Dev"].id), "deadline": (timezone.now() + timedelta(days=3)).isoformat()},
        format="json",
    )
    assert direct.status_code == 403
    assert direct.data["code"] == "READ_ONLY_USE_CHANGE_REQUEST"

    # Cannot target User or RBAC via ChangeRequest
    bad_cr = vp_client.post(
        "/api/v1/change-requests/",
        {"action": "UPDATE", "target_model": "accounts.User", "target_object_id": str(users["member_dev"].id), "payload": {"role": "PRESIDENT"}, "reason": "test"},
        format="json",
    )
    assert bad_cr.status_code == 400

    # Valid ChangeRequest to create a Task
    cr_res = vp_client.post(
        "/api/v1/change-requests/",
        {
            "action": "CREATE",
            "target_model": "tasks.Task",
            "payload": {
                "title": "Task via VP CR",
                "team": str(teams["Dev"].id),
                "priority": "HIGH",
                "deadline": (timezone.now() + timedelta(days=5)).isoformat(),
            },
            "reason": "مهمة مقترحة من النائب",
        },
        format="json",
    )
    assert cr_res.status_code == 201
    cr_id = cr_res.data["id"]

    # President approves -> Task is created in transaction
    app_res = pres_client.post(f"/api/v1/change-requests/{cr_id}/approve", {}, format="json")
    assert app_res.status_code == 200
    assert app_res.data["status"] == ChangeRequest.Status.APPROVED
    assert Task.objects.filter(title="Task via VP CR").exists()

    # Optional reason: ChangeRequest & gated Head HR actions succeed with blank or omitted reason
    blank_cr = vp_client.post(
        "/api/v1/change-requests/",
        {
            "action": "CREATE",
            "target_model": "tasks.Task",
            "payload": {
                "title": "Task Without Reason",
                "team": str(teams["Dev"].id),
                "priority": "MEDIUM",
                "deadline": (timezone.now() + timedelta(days=5)).isoformat(),
            },
            "reason": "",
        },
        format="json",
    )
    assert blank_cr.status_code == 201
    assert blank_cr.data["reason"] == ""
    assert pres_client.post(f"/api/v1/change-requests/{blank_cr.data['id']}/approve", {}, format="json").status_code == 200
    assert Task.objects.filter(title="Task Without Reason").exists()

    head_hr_client = auth_client(users["head_hr"])
    blank_freeze = head_hr_client.post(
        f"/api/v1/users/{users['member_dev'].id}/freeze/",
        {"reason": ""},
        format="json",
    )
    assert blank_freeze.status_code == 202
    assert blank_freeze.data["change_request"]["reason"] == ""
    assert pres_client.post(f"/api/v1/change-requests/{blank_freeze.data['change_request']['id']}/approve/", {}, format="json").status_code == 200

    # AuditLog API exposes BOTH requester (مقدم الطلب) and executor (المنفذ)
    audit_rows = pres_client.get("/api/v1/audit-logs/").data["results"]
    approve_task_log = next(r for r in audit_rows if r["action"] == "APPROVE" and r["object_id"] == str(cr_id))
    assert approve_task_log["requested_by_name"] == users["vp"].full_name
    assert approve_task_log["executed_by_name"] == users["president"].full_name
    assert approve_task_log["execution_mode"] == "REQUESTED"
    assert approve_task_log["request_reason"] == "مهمة مقترحة من النائب"

    freeze_log = next(r for r in audit_rows if r["action"] == "FREEZE" and r["object_id"] == str(users["member_dev"].id))
    assert freeze_log["requested_by_name"] == users["head_hr"].full_name
    assert freeze_log["executed_by_name"] == users["president"].full_name
    assert freeze_log["execution_mode"] == "REQUESTED"


@pytest.mark.django_db
def test_audit_log_immutability_and_president_only_access(users, auth_client):
    log = AuditLog.objects.create(actor=users["president"], action="CREATE", model="tasks.Task", changes={"title": "X"})
    with pytest.raises(ValidationError):
        log.delete()
    with pytest.raises(ValidationError):
        log.model = "tampered"
        log.save()
    with pytest.raises(ValidationError):
        AuditLog.objects.all().delete()

    assert auth_client(users["vp"]).get("/api/v1/audit-logs/").status_code == 403
    assert auth_client(users["member_dev"]).get("/api/v1/audit-logs/").status_code == 403
    assert auth_client(users["president"]).get("/api/v1/audit-logs/").status_code == 200
