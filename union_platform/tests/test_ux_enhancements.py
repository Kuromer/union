from datetime import date, timedelta
from django.core.files.uploadedfile import SimpleUploadedFile
import pytest
from apps.announcements.models import Announcement, AnnouncementRead
from apps.audit.models import AuditLog, ChangeRequest
from apps.meetings.models import Meeting


@pytest.mark.django_db
def test_seven_enhancements_end_to_end(users, teams, auth_client):
    pres = auth_client(users["president"])
    vp = auth_client(users["vp"])
    hr_mon = auth_client(users["hr_mon_dev"])
    head_hr = auth_client(users["head_hr"])
    head_dev = auth_client(users["head_dev"])
    mem_dev = auth_client(users["member_dev"])

    # 1. Auto-mark announcement as read on GET /announcements/
    ann = Announcement.objects.create(title="Auto Read Test", body="Body", scope=Announcement.Scope.ALL, created_by=users["president"])
    res_ann = mem_dev.get("/api/v1/announcements/")
    assert res_ann.status_code == 200
    assert AnnouncementRead.objects.filter(announcement=ann, user=users["member_dev"]).exists()

    # 2. Meetings filter + Minutes file upload & role-restricted view/download
    Meeting.objects.create(title="Union General", type=Meeting.Type.GENERAL, date=date.today(), start_time="12:00:00", created_by=users["head_hr"])
    m_team = Meeting.objects.create(title="Dev Sync", type=Meeting.Type.TEAM, team=teams["Dev"], date=date.today(), start_time="14:00:00", created_by=users["hr_mon_dev"])

    assert len(pres.get("/api/v1/meetings/?scope_filter=union").data["results"]) == 1
    assert len(pres.get(f"/api/v1/meetings/?team={teams['Dev'].id}").data["results"]) == 1

    pdf_file = SimpleUploadedFile("minutes.pdf", b"%PDF-1.4\n%%EOF", content_type="application/pdf")
    up = hr_mon.post(f"/api/v1/meetings/{m_team.id}/minutes/upload", {"file": pdf_file}, format="multipart")
    assert up.status_code == 200
    assert up.data["has_file"] is True

    # HR, Head HR, President, VP can view/download; Head cannot
    assert hr_mon.get(f"/api/v1/meetings/{m_team.id}/minutes/file").status_code == 200
    assert head_hr.get(f"/api/v1/meetings/{m_team.id}/minutes/file?download=1").status_code == 200
    assert pres.get(f"/api/v1/meetings/{m_team.id}/minutes/file").status_code == 200
    assert vp.get(f"/api/v1/meetings/{m_team.id}/minutes/file").status_code == 200
    assert head_dev.get(f"/api/v1/meetings/{m_team.id}/minutes/file").status_code == 403

    # 3. Monthly Budgets in Finance
    b_res = pres.post("/api/v1/finance/monthly-budgets/", {"month": "2026-11", "planned_budget": "1000.00", "notes": "Nov"}, format="json")
    assert b_res.status_code == 201
    pres.post("/api/v1/finance/transactions/", {"type": "OUT", "amount": "1500.00", "reason": "Supplies", "category": "SUPPLIES", "date": "2026-11-15"}, format="json")
    monthly = pres.get("/api/v1/finance/summary/monthly").data["results"]
    nov = next(r for r in monthly if r["month"] == "2026-11")
    assert nov["planned_budget"] == 1000.0
    assert nov["is_over_budget"] is True
    assert len(pres.get("/api/v1/finance/transactions/?month=2026-11").data["results"]) == 1

    # 4. ChangeRequest includes role & Arabic diff_rows
    cr_res = vp.post(
        "/api/v1/change-requests/",
        {"action": "CREATE", "target_model": "partnerships.Partner", "payload": {"name": "NewPartner", "start_date": str(date.today()), "end_date": str(date.today() + timedelta(days=30))}, "reason": "شراكة جديدة"},
        format="json",
    )
    assert cr_res.status_code == 201
    assert cr_res.data["requested_by_role"] == "نائب الرئيس"
    assert len(cr_res.data["diff_rows"]) >= 1

    # 5. AuditLog includes human-readable Arabic summary & labels
    AuditLog.objects.create(actor=users["president"], action="CREATE", model="tasks.Task", changes={"title": "مهمة تجريبية"})
    logs = pres.get("/api/v1/audit-logs/").data["results"]
    assert logs[0]["action_label"] == "إنشاء"
    assert logs[0]["model_label"] == "المهام"
    assert "summary_text" in logs[0]

    # 6. Profile enrolled_courses
    me_patch = mem_dev.patch(
        "/api/v1/me",
        {"enrolled_courses": [{"code": "CS301", "name": "هندسة البرمجيات", "hours": "3"}]},
        format="json",
    )
    assert me_patch.status_code == 200
    assert len(me_patch.data["enrolled_courses"]) == 1
    assert me_patch.data["enrolled_courses"][0]["name"] == "هندسة البرمجيات"


@pytest.mark.django_db
def test_meeting_details_endpoint(users, teams, auth_client):
    pres = auth_client(users["president"])
    hr_mon = auth_client(users["hr_mon_dev"])
    vice_dev = auth_client(users["vice_dev"])

    meeting = Meeting.objects.create(
        title="Dev Architecture Review",
        type=Meeting.Type.TEAM,
        team=teams["Dev"],
        date=date.today(),
        start_time="18:00:00",
        status=Meeting.Status.HELD,
        location="Room 204",
        created_by=users["head_dev"],
    )
    meeting.invited.add(users["head_dev"], users["member_dev"])

    bulk = hr_mon.post(
        f"/api/v1/meetings/{meeting.id}/attendance/bulk",
        {
            "records": [
                {"user": str(users["head_dev"].id), "status": "PRESENT", "excuse_reason": ""},
                {"user": str(users["member_dev"].id), "status": "ABSENT_EXCUSED", "excuse_reason": "امتحان عملي"},
            ]
        },
        format="json",
    )
    assert bulk.status_code in (200, 201)

    res = pres.get(f"/api/v1/meetings/{meeting.id}/details")
    assert res.status_code == 200
    assert res.data["meeting"]["title"] == "Dev Architecture Review"
    assert res.data["can_view_attendance"] is True
    assert len(res.data["attendance"]) == 2
    assert res.data["attendance_summary"]["present"] == 1
    assert res.data["attendance_summary"]["absent_excused"] == 1
    assert res.data["attendance_summary"]["absent_unexcused"] == 0
    assert res.data["attendance_summary"]["attendance_rate"] == 50
    excuses = [row["excuse_reason"] for row in res.data["attendance"] if row["excuse_reason"]]
    assert excuses == ["امتحان عملي"]

    # VICE sees the same team meeting details & attendance read-only as HEAD, without write control
    vice_res = vice_dev.get(f"/api/v1/meetings/{meeting.id}/details")
    assert vice_res.status_code == 200
    assert vice_res.data["can_view_attendance"] is True
    assert len(vice_res.data["attendance"]) == 2


@pytest.mark.django_db
def test_latest_workflow_and_rules_enhancements(users, teams, auth_client):
    from datetime import datetime
    from django.utils import timezone
    from apps.accounts.models import HRAssignment, User
    from apps.events.models import Event
    from apps.scoring.models import Criterion, HeadScore, HRScore, ScoringPeriod
    from apps.tasks.models import TaskAssignment

    pres = auth_client(users["president"])

    # 1. Assign task to whole team automatically
    t_res = pres.post(
        "/api/v1/tasks/",
        {
            "title": "Whole Dev Sprint",
            "team": str(teams["Dev"].id),
            "deadline": (timezone.now() + timedelta(days=3)).isoformat(),
            "assign_whole_team": True,
        },
        format="json",
    )
    assert t_res.status_code == 201
    assigned_ids = {str(a["assignee"]) for a in t_res.data["assignments"]}
    assert str(users["member_dev"].id) in assigned_ids
    assert str(users["head_dev"].id) not in assigned_ids
    assert str(users["vice_dev"].id) not in assigned_ids
    assert str(users["consultant_dev"].id) not in assigned_ids
    assert str(users["hr_mon_dev"].id) not in assigned_ids

    # 2. Events free-text custom type + Finance starting budget edit
    ev_res = pres.post(
        "/api/v1/events/",
        {
            "title": "AI Hackathon",
            "type": "هاكاثون وتطوير",
            "start_datetime": (timezone.now() + timedelta(days=5)).isoformat(),
            "end_datetime": (timezone.now() + timedelta(days=6)).isoformat(),
            "budget_planned": "500.00",
        },
        format="json",
    )
    assert ev_res.status_code == 201
    assert ev_res.data["type"] == "هاكاثون وتطوير"

    bud_patch = pres.patch(
        f"/api/v1/finance/events/{ev_res.data['id']}/budget",
        {"budget_planned": "2500.00"},
        format="json",
    )
    assert bud_patch.status_code == 200
    assert bud_patch.data["budget_planned"] == 2500.0

    # 3. Finance rejects blank reason
    bad_tx = pres.post(
        "/api/v1/finance/transactions/",
        {"type": "OUT", "amount": "100.00", "reason": "", "date": str(date.today())},
        format="json",
    )
    assert bad_tx.status_code == 400

    # 4. Assign existing platform user (HR Monitor) to PR team as MEMBER -> strips old HRAssignment & old role bindings
    hr_mon = users["hr_mon_dev"]
    assert HRAssignment.objects.filter(hr_user=hr_mon).exists()
    assign_res = pres.post(
        f"/api/v1/teams/{teams['PR'].id}/assign-member",
        {"user_id": str(hr_mon.id), "role": User.Role.MEMBER},
        format="json",
    )
    assert assign_res.status_code == 200
    hr_mon.refresh_from_db()
    assert hr_mon.role == User.Role.MEMBER
    assert hr_mon.team_id == teams["PR"].id
    assert not HRAssignment.objects.filter(hr_user=hr_mon).exists()

    # 5. Scoring auto-creates current calendar month, excludes CONSULTANT, returns head_score & hr_score in leaderboard
    periods_res = pres.get("/api/v1/scoring/periods/")
    assert periods_res.status_code == 200
    assert len(periods_res.data["results"]) >= 1

    board = pres.get("/api/v1/scoring/leaderboard")
    assert board.status_code == 200
    board_member_ids = {r["member_id"] for r in board.data["results"]}
    assert str(users["consultant_dev"].id) not in board_member_ids
    assert "head_score" in board.data["results"][0]
    assert "hr_score" in board.data["results"][0]

    # Direct attempt to score CONSULTANT is rejected
    period_id = board.data["period"]["id"]
    hr_crit = Criterion.objects.filter(kind=Criterion.Kind.HR, is_active=True).first()
    cons_res = auth_client(users["head_hr"]).post(
        "/api/v1/scoring/hr/scores/",
        {
            "period": period_id,
            "member": str(users["consultant_dev"].id),
            "items": [{"criterion": str(hr_crit.id), "points": "10"}],
        },
        format="json",
    )
    assert cons_res.status_code == 400


@pytest.mark.django_db
def test_task_details_field_completion_and_auto_scoring(users, teams, auth_client):
    from django.utils import timezone
    from apps.tasks.models import Task, TaskAssignment

    pres = auth_client(users["president"])
    head_dev = auth_client(users["head_dev"])
    hr_mon = auth_client(users["hr_mon_dev"])
    mem_dev = auth_client(users["member_dev"])

    t1 = Task.objects.create(
        title="Field Booth Setup",
        team=teams["Dev"],
        deadline=timezone.now() + timedelta(days=2),
        created_by=users["head_dev"],
    )
    t2 = Task.objects.create(
        title="Field Booth Day 2",
        team=teams["Dev"],
        deadline=timezone.now() + timedelta(days=3),
        created_by=users["head_dev"],
    )
    a1 = TaskAssignment.objects.create(task=t1, assignee=users["member_dev"], created_by=users["head_dev"])
    a2 = TaskAssignment.objects.create(task=t1, assignee=users["vice_dev"], created_by=users["head_dev"])
    TaskAssignment.objects.create(task=t2, assignee=users["member_dev"], created_by=users["head_dev"])

    # Details endpoint: Head sees all 2 assignees + permissions; Member sees only own assignment
    det_head = head_dev.get(f"/api/v1/tasks/{t1.id}/details")
    assert det_head.status_code == 200
    assert len(det_head.data["task"]["assignments"]) == 2
    assert det_head.data["can_mark_completion"] is True
    assert det_head.data["can_rate_head"] is True

    det_mem = mem_dev.get(f"/api/v1/tasks/{t1.id}/details")
    assert det_mem.status_code == 200
    assert len(det_mem.data["task"]["assignments"]) == 1
    assert det_mem.data["task"]["assignments"][0]["assignee"] == users["member_dev"].id

    # Practical/field completion check-off by Head without file upload
    mark_res = head_dev.post(
        f"/api/v1/tasks/{t1.id}/mark-completion",
        {
            "records": [
                {"assignment_id": str(a1.id), "status": "ACCEPTED", "note": "حضر ميدانياً"},
                {"assignment_id": str(a2.id), "status": "RETURNED", "note": "لم يحضر"},
            ]
        },
        format="json",
    )
    assert mark_res.status_code == 200
    a1.refresh_from_db()
    a2.refresh_from_db()
    assert a1.status == TaskAssignment.Status.ACCEPTED and a1.accepted_at is not None
    assert a2.status == TaskAssignment.Status.RETURNED

    # Role-isolated scoring on tasks -> flows automatically into Head & HR columns in Scoring
    sh1 = head_dev.post(
        f"/api/v1/tasks/{t1.id}/score-head",
        {"records": [{"member": str(users["member_dev"].id), "points": "15.5", "note": "ممتاز"}]},
        format="json",
    )
    assert sh1.status_code == 200
    sh2 = head_dev.post(
        f"/api/v1/tasks/{t2.id}/score-head",
        {"records": [{"member": str(users["member_dev"].id), "points": "10", "note": "تعاون"}]},
        format="json",
    )
    assert sh2.status_code == 200

    # Head cannot score HR; HR monitors score HR (5 deadline + 5 quality)
    assert head_dev.post(f"/api/v1/tasks/{t1.id}/score-hr", {"records": [{"member": str(users["member_dev"].id), "deadline_points": "5", "quality_points": "5"}]}, format="json").status_code == 403
    shr1 = hr_mon.post(
        f"/api/v1/tasks/{t1.id}/score-hr",
        {"records": [{"member": str(users["member_dev"].id), "deadline_points": "5", "quality_points": "4", "note": "التزام"}]},
        format="json",
    )
    assert shr1.status_code == 200

    # Leaderboard automatically sums TaskScores into head_score & hr_score
    board = pres.get(f"/api/v1/scoring/leaderboard?team={teams['Dev'].id}")
    assert board.status_code == 200
    row = next(r for r in board.data["results"] if r["member_id"] == str(users["member_dev"].id))
    assert row["head_score"] == 25.5
    assert row["head_task_score"] == 25.5
    assert row["hr_score"] == 9.0
    assert row["hr_task_score"] == 9.0
    assert row["hr_deadline_score"] == 5.0
    assert row["hr_quality_score"] == 4.0
    assert row["total_score"] == 34.5
    assert row["is_complete"] is True


@pytest.mark.django_db
def test_django_admin_restricted_to_superuser_not_president(users):
    from django.contrib import admin
    from django.core.exceptions import ValidationError
    from django.test import RequestFactory
    from apps.accounts.models import User

    pres = users["president"]
    assert pres.is_staff is False
    assert pres.is_superuser is False

    # President cannot be made staff or superuser via model clean()
    pres.is_staff = True
    with pytest.raises(ValidationError):
        pres.full_clean()
    pres.refresh_from_db()

    # Even if forced, Django admin.site.has_permission blocks PRESIDENT
    rf = RequestFactory()
    req = rf.get("/admin/")
    req.user = pres
    assert admin.site.has_permission(req) is False

    # Dedicated superuser can access Django admin
    su = User.objects.create_superuser(
        username="shiro",
        email="medoalsalamone@gmail.com",
        password="mohamed1234",
    )
    req.user = su
    assert admin.site.has_permission(req) is True
    assert su.is_staff is True and su.is_superuser is True


@pytest.mark.django_db
def test_hr_assignment_permissions_and_swapping(auth_client, teams, users):
    from apps.accounts.models import HRAssignment, User
    from apps.rbac.services import seed_default_rbac

    seed_default_rbac()

    su = User.objects.create_superuser(
        username="shiro_hr_test",
        email="shiro_hr_test@union.local",
        password="StrongPassword#2026!",
    )
    hr_b = User.objects.create_user(
        username="noura_samir",
        email="noura.samir@union.local",
        password="StrongPassword#2026!",
        full_name="نورة سمير",
        role=User.Role.HR_MONITOR,
        team=teams["HR"],
        must_change_password=False,
    )

    # Non-authorized roles (CONSULTANT, HEAD, HR_MONITOR, MEMBER) cannot create/modify/delete HR assignments
    for key in ("consultant_dev", "head_dev", "hr_mon_dev", "member_dev"):
        c = auth_client(users[key])
        res = c.post(
            "/api/v1/hr-assignments/",
            {"hr_user": str(hr_b.id), "monitored_team": str(teams["PR"].id), "replace_active": True},
            format="json",
        )
        assert res.status_code == 403, f"Expected 403 for {key}, got {res.status_code}"

    # VICE_PRESIDENT can directly assign an HR monitor to PR team (vp_write_allowed=True + hr.assign)
    vp_c = auth_client(users["vp"])
    r1 = vp_c.post(
        "/api/v1/hr-assignments/",
        {
            "hr_user": str(hr_b.id),
            "monitored_team": str(teams["PR"].id),
            "replace_active": True,
            "replace_hr_previous": True,
        },
        format="json",
    )
    assert r1.status_code == 201, r1.data
    assert HRAssignment.objects.filter(hr_user=hr_b, monitored_team=teams["PR"], is_active=True).exists()

    # HEAD_HR can replace Dev's existing HR monitor and move hr_b from PR -> Dev in one atomic call
    head_hr_c = auth_client(users["head_hr"])
    r2 = head_hr_c.post(
        "/api/v1/hr-assignments/",
        {
            "hr_user": str(hr_b.id),
            "monitored_team": str(teams["Dev"].id),
            "replace_active": True,
            "replace_hr_previous": True,
        },
        format="json",
    )
    assert r2.status_code == 201, r2.data
    assert HRAssignment.objects.filter(hr_user=hr_b, monitored_team=teams["Dev"], is_active=True).exists()
    assert not HRAssignment.objects.filter(hr_user=hr_b, monitored_team=teams["PR"], is_active=True).exists()
    assert not HRAssignment.objects.filter(hr_user=users["hr_mon_dev"], monitored_team=teams["Dev"], is_active=True).exists()

    # PRESIDENT can PATCH an assignment back to hr_mon_dev on Dev
    pres_c = auth_client(users["president"])
    asgn_id = r2.data["id"]
    r3 = pres_c.patch(
        f"/api/v1/hr-assignments/{asgn_id}/",
        {"hr_user": str(users["hr_mon_dev"].id), "replace_active": True, "replace_hr_previous": True},
        format="json",
    )
    assert r3.status_code == 200, r3.data
    assert str(r3.data["hr_user"]) == str(users["hr_mon_dev"].id)

    # Superuser can DELETE an assignment cleanly
    su_c = auth_client(su)
    r4 = su_c.delete(f"/api/v1/hr-assignments/{asgn_id}/")
    assert r4.status_code == 204
    assert not HRAssignment.objects.filter(pk=asgn_id, is_active=True).exists()


@pytest.mark.django_db
def test_vp_user_management_requires_president_approval(auth_client, teams, users):
    from apps.accounts.models import User

    vp = auth_client(users["vp"])
    pres = auth_client(users["president"])

    # Direct write on /users/ still blocked for VP
    assert vp.patch(
        f"/api/v1/users/{users['member_dev'].id}/",
        {"full_name": "Direct Bypass"},
        format="json",
    ).status_code == 403

    # Cannot target PRESIDENT or escalate to PRESIDENT/VICE_PRESIDENT
    assert vp.post(
        "/api/v1/change-requests/",
        {
            "action": "UPDATE",
            "target_model": "accounts.User",
            "target_object_id": str(users["president"].id),
            "payload": {"full_name": "Nope"},
        },
        format="json",
    ).status_code == 400

    # 1. VP requests creating a new member -> pending until President approves
    cr_create = vp.post(
        "/api/v1/change-requests/",
        {
            "action": "CREATE",
            "target_model": "accounts.User",
            "payload": {
                "username": "vp_new_member",
                "email": "vp_new_member@union.local",
                "password": "TempPass#2026!",
                "full_name": "عضو مقترح من النائب",
                "phone": "01012345678",
                "role": User.Role.MEMBER,
                "team": str(teams["Dev"].id),
            },
            "reason": "تعيين عضو جديد",
        },
        format="json",
    )
    assert cr_create.status_code == 201, cr_create.data
    assert not User.objects.filter(username="vp_new_member").exists()
    assert pres.post(f"/api/v1/change-requests/{cr_create.data['id']}/approve/", {}, format="json").status_code == 200
    created_u = User.objects.get(username="vp_new_member")
    assert created_u.must_change_password is True
    assert created_u.team_id == teams["Dev"].id

    # 2. VP requests updating the user + freezing + unfreezing + team transfer + deactivating -> all gated
    cr_edit = vp.post(
        "/api/v1/change-requests/",
        {
            "action": "UPDATE",
            "target_model": "accounts.User",
            "target_object_id": str(created_u.id),
            "payload": {"full_name": "اسم محدث من النائب", "team": str(teams["PR"].id), "role": User.Role.VICE},
            "reason": "",
        },
        format="json",
    )
    assert cr_edit.status_code == 201, cr_edit.data
    created_u.refresh_from_db()
    assert created_u.full_name == "عضو مقترح من النائب"
    assert pres.post(f"/api/v1/change-requests/{cr_edit.data['id']}/approve/", {}, format="json").status_code == 200
    created_u.refresh_from_db()
    assert created_u.full_name == "اسم محدث من النائب"
    assert created_u.team_id == teams["PR"].id
    assert created_u.role == User.Role.VICE

    cr_freeze = vp.post(
        "/api/v1/change-requests/",
        {
            "action": "UPDATE",
            "target_model": "accounts.User",
            "target_object_id": str(created_u.id),
            "payload": {"operation": "freeze", "reason": "عدم تفاعل"},
            "reason": "عدم تفاعل",
        },
        format="json",
    )
    assert cr_freeze.status_code == 201
    created_u.refresh_from_db()
    assert created_u.is_frozen is False
    assert pres.post(f"/api/v1/change-requests/{cr_freeze.data['id']}/approve/", {}, format="json").status_code == 200
    created_u.refresh_from_db()
    assert created_u.is_frozen is True

    cr_del = vp.post(
        "/api/v1/change-requests/",
        {
            "action": "DELETE",
            "target_model": "accounts.User",
            "target_object_id": str(created_u.id),
            "payload": {},
            "reason": "إنهاء العضوية",
        },
        format="json",
    )
    assert cr_del.status_code == 201
    created_u.refresh_from_db()
    assert created_u.is_active is True
    assert pres.post(f"/api/v1/change-requests/{cr_del.data['id']}/approve/", {}, format="json").status_code == 200
    created_u.refresh_from_db()
    assert created_u.is_active is False






