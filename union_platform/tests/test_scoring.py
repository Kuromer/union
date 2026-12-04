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
    hr_crit = Criterion.objects.create(name="Attendance", kind=Criterion.Kind.HR, max_points=Decimal("60.00"))
    head_crit = Criterion.objects.create(name="Quality", kind=Criterion.Kind.HEAD, max_points=Decimal("40.00"))

    # Head writes HeadScore (cannot exceed 40)
    over_40 = head_dev.post(
        "/api/v1/scoring/head/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(head_crit.id), "points": "45.00"}]},
        format="json",
    )
    assert over_40.status_code == 400

    hs_res = head_dev.post(
        "/api/v1/scoring/head/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(head_crit.id), "points": "35.00"}]},
        format="json",
    )
    assert hs_res.status_code == 201
    hs_id = hs_res.data["id"]

    # HR Monitor cannot see DRAFT head score yet
    assert len(hr_mon.get("/api/v1/scoring/head/scores/").data["results"]) == 0

    # Head submits -> locked
    assert head_dev.post(f"/api/v1/scoring/head/scores/{hs_id}/submit/", {}, format="json").status_code == 200
    assert head_dev.patch(f"/api/v1/scoring/head/scores/{hs_id}/", {"note": "edit"}, format="json").status_code == 409

    # HR Monitor sees submitted head score & writes HR score
    assert len(hr_mon.get("/api/v1/scoring/head/scores/").data["results"]) == 1
    assert hr_mon.post(
        "/api/v1/scoring/hr/scores/",
        {"period": str(period.id), "member": str(users["member_dev"].id), "items": [{"criterion": str(hr_crit.id), "points": "50.00"}]},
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

    # President can edit submitted HeadScore & filter by team
    pres_edit = pres.patch(
        f"/api/v1/scoring/head/scores/{hs_id}/",
        {"items": [{"criterion": str(head_crit.id), "points": "38.00"}], "note": "تعديل الرئيس"},
        format="json",
    )
    assert pres_edit.status_code == 200
    assert pres_edit.data["total"] == "38.00"
    assert len(pres.get(f"/api/v1/scoring/hr/scores/?team={users['member_dev'].team_id}").data["results"]) == 1

    # Totals visible to President, VP, Head HR WITHOUT exposing HR/Head subtotals to VP
    tot_res = pres.get(f"/api/v1/scoring/totals?period={period.id}&team={users['member_dev'].team_id}")
    assert tot_res.status_code == 200
    row = next(r for r in tot_res.data["results"] if r["member_id"] == str(users["member_dev"].id))
    assert row["total_score"] == 88.0
    assert row["is_complete"] is True
    assert "hr_total" not in row and "head_total" not in row

    assert vp.get(f"/api/v1/scoring/totals?period={period.id}").status_code == 200
    assert head_hr.get(f"/api/v1/scoring/totals?period={period.id}").status_code == 200

    # Audit log recorded READ_SENSITIVE without numeric values
    audit_entries = AuditLog.objects.filter(model__startswith="scoring.")
    assert audit_entries.exists()
    for entry in audit_entries:
        assert "50" not in str(entry.changes) and "35" not in str(entry.changes) and "85" not in str(entry.changes)
