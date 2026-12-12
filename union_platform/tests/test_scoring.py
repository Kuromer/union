from datetime import date
from decimal import Decimal
import pytest
from apps.audit.models import AuditLog
from apps.scoring.models import Criterion, ScoringPeriod


@pytest.mark.django_db
def test_scoring_strict_isolation_and_totals(users, auth_client):
    pres = auth_client(users["president"])
    vp = auth_client(users["vp"])
    head_dev = auth_client(users["head_dev"])
    hr_mon = auth_client(users["hr_mon_dev"])
    head_hr = auth_client(users["head_hr"])
    member = auth_client(users["member_dev"])

    period = ScoringPeriod.objects.create(name="P1", start_date=date(2026, 11, 1), end_date=date(2026, 11, 30))
    hr_crit = Criterion.objects.create(name="Behavior", kind=Criterion.Kind.HR, max_points=Decimal("20.00"))
    head_crit = Criterion.objects.create(name="Quality", kind=Criterion.Kind.HEAD, max_points=Decimal("40.00"))

    # Head writes HeadScore (cannot exceed 40 or add bonus)
    over_40 = head_dev.post(
        "/api/v1/scoring/head/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(head_crit.id), "points": "45.00"}]},
        format="json",
    )
    assert over_40.status_code == 400
    assert head_dev.post(
        "/api/v1/scoring/head/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "bonus": "5.00", "items": [{"criterion": str(head_crit.id), "points": "35.00"}]},
        format="json",
    ).status_code == 400

    hs_res = head_dev.post(
        "/api/v1/scoring/head/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(head_crit.id), "points": "35.00"}]},
        format="json",
    )
    assert hs_res.status_code == 201
    hs_id = hs_res.data["id"]

    # HR Monitor cannot see DRAFT head score yet
    assert len(hr_mon.get("/api/v1/scoring/head/scores/").data["results"]) == 0

    # Head submits -> locked for Head, but team's HR Monitor CAN edit & add bonus
    assert head_dev.post(f"/api/v1/scoring/head/scores/{hs_id}/submit/", {}, format="json").status_code == 200
    assert head_dev.patch(f"/api/v1/scoring/head/scores/{hs_id}/", {"note": "edit"}, format="json").status_code == 409

    # HR Monitor sees submitted head score, edits it + adds bonus, & writes HR monthly behavior score (<= 20)
    assert len(hr_mon.get("/api/v1/scoring/head/scores/").data["results"]) == 1
    hr_edit_head = hr_mon.patch(
        f"/api/v1/scoring/head/scores/{hs_id}/",
        {"items": [{"criterion": str(head_crit.id), "points": "36.00"}], "bonus": "4.00", "note": "بونص"},
        format="json",
    )
    assert hr_edit_head.status_code == 200
    assert hr_edit_head.data["total"] == "40.00"

    assert hr_mon.post(
        "/api/v1/scoring/hr/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(hr_crit.id), "points": "25.00"}]},
        format="json",
    ).status_code == 400
    assert hr_mon.post(
        "/api/v1/scoring/hr/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(hr_crit.id), "points": "18.00"}]},
        format="json",
    ).status_code == 201

    # Strict role isolation on HR & Head endpoints (VP & Member blocked; President can inspect & edit)
    for forbidden_client in (vp, member):
        assert forbidden_client.get("/api/v1/scoring/hr/scores/").status_code == 403
        assert forbidden_client.get("/api/v1/scoring/head/scores/").status_code == 403
    assert head_dev.get("/api/v1/scoring/hr/scores/").status_code == 403
    assert head_dev.get("/api/v1/scoring/totals").status_code == 403
    assert hr_mon.get("/api/v1/scoring/totals").status_code == 403
    assert member.get("/api/v1/scoring/totals").status_code == 403

    # President can edit submitted HeadScore & keep bonus -> total = 38 + 4 = 42
    pres_edit = pres.patch(
        f"/api/v1/scoring/head/scores/{hs_id}/",
        {"items": [{"criterion": str(head_crit.id), "points": "38.00"}], "bonus": "4.00", "note": "تعديل الرئيس"},
        format="json",
    )
    assert pres_edit.status_code == 200
    assert pres_edit.data["total"] == "42.00"
    assert len(pres.get(f"/api/v1/scoring/hr/scores/?team={users['member_dev'].team_id}").data["results"]) == 1

    # Totals visible to President, VP, Head HR WITHOUT exposing HR/Head subtotals to VP (42 + 18 = 60)
    tot_res = pres.get(f"/api/v1/scoring/totals?period={period.id}&team={users['member_dev'].team_id}")
    assert tot_res.status_code == 200
    row = next(r for r in tot_res.data["results"] if r["member_id"] == str(users["member_dev"].id))
    assert row["total_score"] == 60.0
    assert row["is_complete"] is True
    assert "hr_total" not in row and "head_total" not in row

    assert vp.get(f"/api/v1/scoring/totals?period={period.id}").status_code == 200
    assert head_hr.get(f"/api/v1/scoring/totals?period={period.id}").status_code == 200

    # Audit log recorded READ_SENSITIVE without numeric values
    audit_entries = AuditLog.objects.filter(model__startswith="scoring.")
    assert audit_entries.exists()
    for entry in audit_entries:
        assert "18" not in str(entry.changes) and "38" not in str(entry.changes) and "42" not in str(entry.changes)


@pytest.mark.django_db
def test_hr_60_split_20_20_20_and_head_40_plus_bonus(users, teams, auth_client):
    from datetime import timedelta
    from django.utils import timezone
    from apps.tasks.models import Task, TaskAssignment

    pres = auth_client(users["president"])
    head_dev = auth_client(users["head_dev"])
    hr_mon = auth_client(users["hr_mon_dev"])
    mem = users["member_dev"]

    now = timezone.now()
    tasks = []
    for i in range(5):
        t = Task.objects.create(
            title=f"Sprint Task {i + 1}",
            team=teams["Dev"],
            deadline=now + timedelta(days=i + 1),
            created_by=users["head_dev"],
        )
        TaskAssignment.objects.create(task=t, assignee=mem, created_by=users["head_dev"])
        tasks.append(t)

    # Reject > 5 deadline or > 5 quality per task
    assert hr_mon.post(
        f"/api/v1/tasks/{tasks[0].id}/score-hr",
        {"records": [{"member": str(mem.id), "deadline_points": "6", "quality_points": "4"}]},
        format="json",
    ).status_code == 400

    # Score 4 tasks at 5 deadline + 5 quality = 20 deadline + 20 quality = 40 task points
    for i in range(4):
        res = hr_mon.post(
            f"/api/v1/tasks/{tasks[i].id}/score-hr",
            {"records": [{"member": str(mem.id), "deadline_points": "5", "quality_points": "5"}]},
            format="json",
        )
        assert res.status_code == 200

    # 5th task cannot exceed 20 monthly deadline or 20 monthly quality cap
    assert hr_mon.post(
        f"/api/v1/tasks/{tasks[4].id}/score-hr",
        {"records": [{"member": str(mem.id), "deadline_points": "1", "quality_points": "0"}]},
        format="json",
    ).status_code == 400
    assert hr_mon.post(
        f"/api/v1/tasks/{tasks[4].id}/score-hr",
        {"records": [{"member": str(mem.id), "deadline_points": "0", "quality_points": "1"}]},
        format="json",
    ).status_code == 400

    # HR adds 20 behavior points -> 60 HR total
    period = ScoringPeriod.objects.first()
    hr_crit = Criterion.objects.create(name="Behavior Split Test", kind=Criterion.Kind.HR, max_points=Decimal("20.00"))
    assert hr_mon.post(
        "/api/v1/scoring/hr/scores/",
        {"period": str(period.id), "member": str(mem.id), "items": [{"criterion": str(hr_crit.id), "points": "20.00"}]},
        format="json",
    ).status_code == 201

    # Head assigns 40 on tasks, HR can ALSO add bonus on task head score
    assert head_dev.post(
        f"/api/v1/tasks/{tasks[0].id}/score-head",
        {"records": [{"member": str(mem.id), "points": "40"}]},
        format="json",
    ).status_code == 200
    assert head_dev.post(
        f"/api/v1/tasks/{tasks[1].id}/score-head",
        {"records": [{"member": str(mem.id), "points": "1"}]},
        format="json",
    ).status_code == 400
    # HR Monitor can edit Head task score freely to give bonus (+5 -> 45)
    assert hr_mon.post(
        f"/api/v1/tasks/{tasks[0].id}/score-head",
        {"records": [{"member": str(mem.id), "points": "45", "note": "بونص تميز"}]},
        format="json",
    ).status_code == 200

    board = pres.get(f"/api/v1/scoring/leaderboard?period={period.id}&team={teams['Dev'].id}")
    row = next(r for r in board.data["results"] if r["member_id"] == str(mem.id))
    assert row["hr_direct_score"] == 20.0
    assert row["hr_deadline_score"] == 20.0
    assert row["hr_quality_score"] == 20.0
    assert row["hr_score"] == 60.0
    assert row["head_score"] == 45.0
    assert row["total_score"] == 105.0
