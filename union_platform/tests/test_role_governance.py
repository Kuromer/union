from datetime import date, timedelta
from decimal import Decimal
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
import pytest
from apps.accounts.models import User
from apps.audit.models import ChangeRequest
from apps.events.models import Event
from apps.meetings.models import Meeting
from apps.partnerships.models import Partner
from apps.scoring.models import Criterion, HeadScore, ScoringPeriod
from apps.tasks.models import Task


@pytest.mark.django_db
def test_president_and_vp_boundaries_and_contracts(users, teams, auth_client):
    pres = auth_client(users["president"])
    vp = auth_client(users["vp"])
    head_hr = auth_client(users["head_hr"])
    head_dev = auth_client(users["head_dev"])
    mem_dev = auth_client(users["member_dev"])

    partner = Partner.objects.create(
        name="AlphaCorp",
        start_date=date.today(),
        end_date=date.today() + timedelta(days=60),
        contact_person="VIP Contact",
        agreement_notes="Full Contract Details",
        created_by=users["president"],
    )
    pdf = SimpleUploadedFile("deal.pdf", b"%PDF-1.4\n%%EOF", content_type="application/pdf")
    up = pres.post(f"/api/v1/partners/{partner.id}/contract-files", {"title": "Signed PDF", "file": pdf}, format="multipart")
    assert up.status_code == 201
    fid = up.data["id"]

    # President & VP both see Finance and Partnership private details + contract files
    assert pres.get("/api/v1/finance/summary").status_code == 200
    assert vp.get("/api/v1/finance/summary").status_code == 200
    assert vp.get(f"/api/v1/partners/{partner.id}/").data["contact_person"] == "VIP Contact"
    assert vp.get(f"/api/v1/partners/{partner.id}/contract-files").status_code == 200
    assert vp.get(f"/api/v1/partners/{partner.id}/contract-files/{fid}/download").status_code == 200

    # Other roles see Finance -> 403, Partner public -> 200 without contact_person, Contracts -> 404
    for client in (head_hr, head_dev, mem_dev):
        assert client.get("/api/v1/finance/summary").status_code == 403
        pub = client.get(f"/api/v1/partners/{partner.id}/")
        assert pub.status_code == 200
        assert "contact_person" not in pub.data
        assert client.get(f"/api/v1/partners/{partner.id}/contract-files").status_code == 404

    # Change requests page/list is strictly visible ONLY to PRESIDENT
    vp_cr = vp.post(
        "/api/v1/change-requests/",
        {
            "action": "CREATE",
            "target_model": "teams.Team",
            "payload": {"code": "SEC", "name": "Security Team"},
            "reason": "إنشاء تيم جديد",
        },
        format="json",
    )
    assert vp_cr.status_code == 201
    assert vp.get("/api/v1/change-requests/").status_code == 403
    assert head_hr.get("/api/v1/change-requests/").status_code == 403
    assert head_dev.get("/api/v1/change-requests/").status_code == 403
    assert pres.get("/api/v1/change-requests/").status_code == 200

    # President approves VP request -> Team is created
    assert pres.post(f"/api/v1/change-requests/{vp_cr.data['id']}/approve/", {}, format="json").status_code == 200


@pytest.mark.django_db
def test_head_hr_gated_user_actions_direct_scoring_and_monthly_reports(users, teams, auth_client):
    pres = auth_client(users["president"])
    vp = auth_client(users["vp"])
    head_hr = auth_client(users["head_hr"])
    head_dev = auth_client(users["head_dev"])
    mem_dev = auth_client(users["member_dev"])

    # 1. Head HR user management is ALWAYS gated through President approval (202 Accepted)
    freeze_res = head_hr.post(
        f"/api/v1/users/{users['member_dev'].id}/freeze/",
        {"reason": "غياب متكرر"},
        format="json",
    )
    assert freeze_res.status_code == 202
    assert freeze_res.data["pending_approval"] is True
    users["member_dev"].refresh_from_db()
    assert users["member_dev"].is_frozen is False  # Not executed yet!

    # President approves -> now member is frozen
    cr_id = freeze_res.data["change_request"]["id"]
    assert pres.post(f"/api/v1/change-requests/{cr_id}/approve/", {}, format="json").status_code == 200
    users["member_dev"].refresh_from_db()
    assert users["member_dev"].is_frozen is True

    # Unfreeze also gated for Head HR
    unfreeze_res = head_hr.post(f"/api/v1/users/{users['member_dev'].id}/unfreeze/", {}, format="json")
    assert unfreeze_res.status_code == 202
    assert pres.post(f"/api/v1/change-requests/{unfreeze_res.data['change_request']['id']}/approve/", {}, format="json").status_code == 200
    users["member_dev"].refresh_from_db()
    assert users["member_dev"].is_frozen is False

    # Head HR team transfer & role change gated by President approval
    transfer_res = head_hr.post(
        f"/api/v1/teams/{teams['OR'].id}/assign-member",
        {"user_id": str(users["member_pr"].id), "role": User.Role.VICE},
        format="json",
    )
    assert transfer_res.status_code == 202
    users["member_pr"].refresh_from_db()
    assert users["member_pr"].team_id == teams["PR"].id
    assert pres.post(f"/api/v1/change-requests/{transfer_res.data['change_request']['id']}/approve/", {}, format="json").status_code == 200
    users["member_pr"].refresh_from_db()
    assert users["member_pr"].team_id == teams["OR"].id
    assert users["member_pr"].role == User.Role.VICE

    # Head HR CANNOT touch CONSULTANT, PRESIDENT, or VICE_PRESIDENT
    for priv_key in ("consultant_dev", "president", "vp"):
        assert head_hr.post(f"/api/v1/users/{users[priv_key].id}/freeze/", {"reason": "test"}, format="json").status_code in (403, 404)
    assert head_hr.post(
        f"/api/v1/teams/{teams['Dev'].id}/assign-member",
        {"user_id": str(users["consultant_dev"].id), "role": User.Role.MEMBER},
        format="json",
    ).status_code == 403

    # 2. Head HR can edit member scores directly (both HR and Head scores) without ChangeRequest
    period = ScoringPeriod.objects.create(name="P-HR", start_date=date(2026, 12, 1), end_date=date(2026, 12, 31))
    head_crit = Criterion.objects.create(name="Commitment", kind=Criterion.Kind.HEAD, max_points=Decimal("40.00"))
    hs = HeadScore.objects.create(period=period, member=users["member_dev"], head=users["head_dev"], total=Decimal("20.00"))
    direct_edit = head_hr.patch(
        f"/api/v1/scoring/head/scores/{hs.id}/",
        {"items": [{"criterion": str(head_crit.id), "points": "33.00"}], "note": "تعديل مباشر من Head HR"},
        format="json",
    )
    assert direct_edit.status_code == 200
    assert direct_edit.data["total"] == "33.00"

    # 3. Head HR uploads monthly team & member status report file
    rep_pdf = SimpleUploadedFile("hr_monthly.pdf", b"%PDF-1.4\n%%EOF", content_type="application/pdf")
    up_rep = head_hr.post(
        "/api/v1/scoring/hr/reports/",
        {"period": str(period.id), "title": "تقرير حالة HR لشهر ديسمبر", "file": rep_pdf},
        format="multipart",
    )
    assert up_rep.status_code == 201
    rid = up_rep.data["id"]
    assert pres.get(f"/api/v1/scoring/hr/reports/{rid}/download").status_code == 200
    assert vp.get(f"/api/v1/scoring/hr/reports/{rid}/download").status_code == 200
    assert head_dev.get("/api/v1/scoring/hr/reports/").status_code == 403
    assert mem_dev.get("/api/v1/scoring/hr/reports/").status_code == 403


@pytest.mark.django_db
def test_head_vice_consultant_and_member_governance(users, teams, auth_client):
    pres = auth_client(users["president"])
    head_dev = auth_client(users["head_dev"])
    vice_dev = auth_client(users["vice_dev"])
    cons_dev = auth_client(users["consultant_dev"])
    mem_dev = auth_client(users["member_dev"])
    mem_pr = auth_client(users["member_pr"])

    # HEAD freezing own team member -> queued for President approval (202)
    h_freeze = head_dev.post(
        f"/api/v1/users/{users['member_dev'].id}/freeze/",
        {"reason": "تجاوزات"},
        format="json",
    )
    assert h_freeze.status_code == 202
    users["member_dev"].refresh_from_db()
    assert users["member_dev"].is_frozen is False

    # VICE reads same team info, tasks, meetings, attendance, scores as HEAD, but ZERO control
    assert vice_dev.get("/api/v1/tasks/").status_code == 200
    assert vice_dev.get("/api/v1/scoring/head/scores/").status_code == 200
    assert vice_dev.get("/api/v1/attendance/").status_code == 200
    assert vice_dev.post(
        "/api/v1/tasks/",
        {"title": "Illegal Vice Task", "deadline": (timezone.now() + timedelta(days=2)).isoformat()},
        format="json",
    ).status_code == 403
    assert vice_dev.post(
        f"/api/v1/users/{users['member_dev'].id}/freeze/",
        {"reason": "x"},
        format="json",
    ).status_code == 403

    # CONSULTANT has higher authority & absolute control within own team (direct freeze/unfreeze + tasks/meetings)
    c_freeze = cons_dev.post(
        f"/api/v1/users/{users['member_dev'].id}/freeze/",
        {"reason": "قرار الاستشاري"},
        format="json",
    )
    assert c_freeze.status_code == 200
    users["member_dev"].refresh_from_db()
    assert users["member_dev"].is_frozen is True
    assert cons_dev.post(f"/api/v1/users/{users['member_dev'].id}/unfreeze/", {}, format="json").status_code == 200
    users["member_dev"].refresh_from_db()
    assert users["member_dev"].is_frozen is False
    # Cross-team blocked for consultant
    assert cons_dev.post(f"/api/v1/users/{users['member_pr'].id}/freeze/", {"reason": "x"}, format="json").status_code == 404

    # MEMBER sees own team roster (NO profile fields), own team tasks/meetings/events ONLY
    roster_own = mem_dev.get(f"/api/v1/teams/{teams['Dev'].id}/roster")
    assert roster_own.status_code == 200
    assert len(roster_own.data["members"]) >= 2
    for row in roster_own.data["members"]:
        assert "phone" not in row and "email" not in row and "enrolled_courses" not in row
    assert mem_dev.get(f"/api/v1/teams/{teams['PR'].id}/roster").status_code == 404
    assert mem_dev.get("/api/v1/users/").status_code == 403
    assert mem_dev.get(f"/api/v1/teams/{teams['Dev'].id}/details").status_code == 403

    # Events scoped to member's team only; Meetings scoped to member's team (+ general)
    ev_pr = Event.objects.create(
        title="PR Private Gala",
        start_datetime=timezone.now() + timedelta(days=4),
        end_datetime=timezone.now() + timedelta(days=5),
        created_by=users["president"],
    )
    ev_pr.responsible_teams.add(teams["PR"])
    assert mem_dev.get(f"/api/v1/events/{ev_pr.id}/").status_code == 404
    assert mem_pr.get(f"/api/v1/events/{ev_pr.id}/").status_code == 200

    m_pr = Meeting.objects.create(
        title="PR Weekly",
        type=Meeting.Type.TEAM,
        team=teams["PR"],
        date=date.today(),
        start_time="15:00:00",
        created_by=users["head_hr"],
    )
    m_dev = Meeting.objects.create(
        title="Dev Weekly",
        type=Meeting.Type.TEAM,
        team=teams["Dev"],
        date=date.today(),
        start_time="16:00:00",
        created_by=users["head_dev"],
    )
    assert mem_dev.get(f"/api/v1/meetings/{m_pr.id}/").status_code == 404
    assert mem_dev.get(f"/api/v1/meetings/{m_dev.id}/").status_code == 200
