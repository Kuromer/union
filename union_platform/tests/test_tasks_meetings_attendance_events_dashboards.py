from datetime import date, time, timedelta
from decimal import Decimal
from django.utils import timezone
import pytest
from apps.announcements.models import Announcement, Notification
from apps.events.models import Event
from apps.meetings.models import Meeting
from apps.tasks.models import Task


@pytest.mark.django_db
def test_tasks_submissions_comments_and_calendar(users, teams, auth_client):
    head = auth_client(users["head_dev"])
    mem_dev = auth_client(users["member_dev"])
    mem_pr = auth_client(users["member_pr"])
    vp = auth_client(users["vp"])

    # Cross-team assignment by head must fail
    bad = head.post(
        "/api/v1/tasks/",
        {"title": "Cross", "deadline": (timezone.now() + timedelta(days=2)).isoformat(), "assignees": [str(users["member_pr"].id)]},
        format="json",
    )
    assert bad.status_code == 400

    # Valid task creation
    t_res = head.post(
        "/api/v1/tasks/",
        {"title": "Build API", "priority": "HIGH", "deadline": (timezone.now() + timedelta(days=2)).isoformat(), "assignees": [str(users["member_dev"].id)]},
        format="json",
    )
    assert t_res.status_code == 201
    task_id = t_res.data["id"]
    assign_id = t_res.data["assignments"][0]["id"]

    # PR member cannot see Dev task
    assert mem_pr.get(f"/api/v1/tasks/{task_id}/").status_code == 404
    assert mem_pr.get(f"/api/v1/tasks/{task_id}/comments").status_code == 404

    # Start -> Submit without link/file fails -> Submit with link succeeds -> Return without notes fails -> Return with notes -> Resubmit -> Accept
    assert mem_dev.post(f"/api/v1/assignments/{assign_id}/start", {}, format="json").status_code == 200
    assert mem_dev.post(f"/api/v1/assignments/{assign_id}/submit", {"note": "empty"}, format="json").status_code == 400
    sub1 = mem_dev.post(f"/api/v1/assignments/{assign_id}/submit", {"link": "https://github.com/org/repo/1"}, format="json")
    assert sub1.status_code == 201
    sub1_id = sub1.data["id"]

    assert head.post(f"/api/v1/submissions/{sub1_id}/return", {"notes": ""}, format="json").status_code == 400
    assert head.post(f"/api/v1/submissions/{sub1_id}/return", {"notes": "Need tests"}, format="json").status_code == 200

    sub2 = mem_dev.post(f"/api/v1/assignments/{assign_id}/submit", {"link": "https://github.com/org/repo/2"}, format="json")
    assert sub2.status_code == 201
    assert sub2.data["version"] == 2
    assert head.post(f"/api/v1/submissions/{sub2.data['id']}/accept", {}, format="json").status_code == 200

    # Cannot submit after ACCEPTED (409)
    assert mem_dev.post(f"/api/v1/assignments/{assign_id}/submit", {"link": "https://github.com/org/repo/3"}, format="json").status_code == 409

    # Comments: VP blocked, Member can comment & soft-delete shows placeholder
    assert vp.post(f"/api/v1/tasks/{task_id}/comments", {"body": "VP comment"}, format="json").status_code == 403
    c_res = mem_dev.post(f"/api/v1/tasks/{task_id}/comments", {"body": "Question?"}, format="json")
    assert c_res.status_code == 201
    assert mem_dev.delete(f"/api/v1/comments/{c_res.data['id']}").status_code == 204
    c_list = mem_dev.get(f"/api/v1/tasks/{task_id}/comments").data
    assert c_list[0]["body"] == "تم حذف هذا التعليق"

    # Calendar > 92 days returns 400
    assert mem_dev.get("/api/v1/calendar?from=2026-01-01&to=2026-06-01").status_code == 400
    assert mem_dev.get("/api/v1/calendar?from=2026-11-01&to=2026-12-31").status_code == 200


@pytest.mark.django_db
def test_meetings_arabic_pdf_and_attendance_three_strikes(users, teams, auth_client):
    hr_mon = auth_client(users["hr_mon_dev"])
    pres = auth_client(users["president"])
    member = users["member_dev"]

    # Create 3 past meetings for Dev
    m_ids = []
    for i in range(1, 4):
        res = hr_mon.post(
            "/api/v1/meetings/",
            {
                "title": f"اجتماع Dev رقم {i}",
                "type": "TEAM",
                "team": str(teams["Dev"].id),
                "date": str(date.today() - timedelta(days=i)),
                "start_time": "10:00:00",
                "status": "HELD",
                "invited": [str(member.id)],
            },
            format="json",
        )
        assert res.status_code == 201
        m_ids.append(res.data["id"])

    # Write minutes and finalize on m1 (requires attendance first if HELD!)
    assert hr_mon.put(
        f"/api/v1/meetings/{m_ids[0]}/minutes",
        {"agenda": ["البند الأول"], "discussion": "مناقشة عربية", "decisions": ["قرار أول"]},
        format="json",
    ).status_code == 200
    assert hr_mon.post(f"/api/v1/meetings/{m_ids[0]}/minutes/finalize", {}, format="json").status_code == 409

    # Strike 1 & Strike 2 -> Warning; Strike 3 -> Freeze!
    assert hr_mon.post(f"/api/v1/meetings/{m_ids[0]}/attendance/bulk", {"records": [{"user": str(member.id), "status": "ABSENT_UNEXCUSED"}]}, format="json").status_code == 201
    assert hr_mon.post(f"/api/v1/meetings/{m_ids[1]}/attendance/bulk", {"records": [{"user": str(member.id), "status": "ABSENT_UNEXCUSED"}]}, format="json").status_code == 201
    assert Notification.objects.filter(recipient=member, type="ABSENCE_WARNING").exists()
    member.refresh_from_db()
    assert member.is_frozen is False

    # Now finalize minutes & export Arabic PDF
    assert hr_mon.post(f"/api/v1/meetings/{m_ids[0]}/minutes/finalize", {}, format="json").status_code == 200
    pdf_res = hr_mon.get(f"/api/v1/meetings/{m_ids[0]}/minutes/pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")

    # Strike 3 freezes member
    assert hr_mon.post(f"/api/v1/meetings/{m_ids[2]}/attendance/bulk", {"records": [{"user": str(member.id), "status": "ABSENT_UNEXCUSED"}]}, format="json").status_code == 201
    member.refresh_from_db()
    assert member.is_frozen is True

    # Unfreeze resets absence_reset_at
    assert pres.post(f"/api/v1/users/{member.id}/unfreeze/", {}, format="json").status_code == 200
    member.refresh_from_db()
    assert member.is_frozen is False
    assert member.absence_reset_at is not None


@pytest.mark.django_db
def test_events_announcements_and_dashboards(users, teams, auth_client):
    pres = auth_client(users["president"])
    vp = auth_client(users["vp"])
    head_dev = auth_client(users["head_dev"])
    head_pr = auth_client(users["head_pr"])
    hr_mon = auth_client(users["hr_mon_dev"])
    vice_dev = auth_client(users["vice_dev"])
    mem_dev = auth_client(users["member_dev"])

    ev_res = pres.post(
        "/api/v1/events/",
        {
            "title": "CTF Event",
            "type": "CTF",
            "start_datetime": (timezone.now() + timedelta(days=5)).isoformat(),
            "end_datetime": (timezone.now() + timedelta(days=6)).isoformat(),
            "responsible_teams": [str(teams["Dev"].id)],
            "budget_planned": "5000.00",
        },
        format="json",
    )
    assert ev_res.status_code == 201
    ev_id = ev_res.data["id"]

    # Non-responsible Head cannot see or add checklist item to Dev-only event
    assert head_pr.post(f"/api/v1/events/{ev_id}/checklist", {"title": "Hack", "team": str(teams["PR"].id)}, format="json").status_code == 404
    assert head_dev.post(f"/api/v1/events/{ev_id}/checklist", {"title": "Hack", "team": str(teams["PR"].id)}, format="json").status_code == 400
    assert head_dev.post(f"/api/v1/events/{ev_id}/checklist", {"title": "Setup CTF"}, format="json").status_code == 201

    # Member sees event without budget
    mem_ev = mem_dev.get(f"/api/v1/events/{ev_id}/")
    assert mem_ev.status_code == 200
    assert "budget_planned" not in mem_ev.data
    assert mem_dev.get(f"/api/v1/events/{ev_id}/overview/").data["budget"] is None

    # Announcements team targeting
    pres.post("/api/v1/announcements/", {"title": "Dev Only", "body": "Hello Dev", "scope": "TEAMS", "teams": [str(teams["Dev"].id)]}, format="json")
    assert len(mem_dev.get("/api/v1/announcements/").data["results"]) == 1
    assert len(auth_client(users["member_pr"]).get("/api/v1/announcements/").data["results"]) == 0

    # Dashboards D1-D5
    pres_dash = pres.get("/api/v1/dashboards/president")
    assert pres_dash.status_code == 200
    for key in ("users_teams", "tasks", "attendance_summary", "meetings_summary", "events_summary", "partnerships_summary", "announcements_summary", "audit_summary"):
        assert key in pres_dash.data

    assert vp.get("/api/v1/dashboards/president").status_code == 403
    vp_dash = vp.get("/api/v1/dashboards/vice-president")
    assert vp_dash.status_code == 200
    for key in ("users_teams", "tasks", "attendance_summary", "meetings_summary", "events_summary", "partnerships_summary", "announcements_summary", "my_change_requests"):
        assert key in vp_dash.data
    assert "audit_summary" not in vp_dash.data and "frozen_accounts" not in vp_dash.data
    head_dash = head_dev.get(f"/api/v1/dashboards/head?team={teams['PR'].id}")
    assert head_dash.status_code == 200
    assert head_dash.data["team_code"] == "Dev"
    assert hr_mon.get("/api/v1/dashboards/hr").status_code == 200
    assert vice_dev.get("/api/v1/dashboards/vice").status_code == 200
