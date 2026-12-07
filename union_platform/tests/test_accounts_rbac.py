import pytest
from apps.accounts.models import User
from apps.accounts.services import freeze_user
from tests.conftest import TEST_PASS


@pytest.mark.django_db
def test_login_logout_and_refresh_rotation(users):
    from rest_framework.test import APIClient
    client = APIClient()

    res = client.post("/api/v1/auth/login", {"username": "mem_dev_test", "password": TEST_PASS}, format="json")
    assert res.status_code == 200
    assert "access" in res.data and "refresh" in res.data

    res_refresh = client.post("/api/v1/auth/refresh", {"refresh": res.data["refresh"]}, format="json")
    assert res_refresh.status_code == 200
    assert "access" in res_refresh.data

    client.credentials(HTTP_AUTHORIZATION=f"Bearer {res_refresh.data['access']}")
    res_logout = client.post("/api/v1/auth/logout", {"refresh": res_refresh.data["refresh"]}, format="json")
    assert res_logout.status_code == 200


@pytest.mark.django_db
def test_frozen_user_cannot_login_or_use_existing_token(users, auth_client):
    member = users["member_dev"]
    client = auth_client(member)
    assert client.get("/api/v1/me").status_code == 200

    freeze_user(member, reason="تجميد تجريبي", by=users["president"])
    res_old = client.get("/api/v1/me")
    assert res_old.status_code == 403
    assert res_old.data["code"] == "ACCOUNT_FROZEN"

    from rest_framework.test import APIClient
    anon = APIClient()
    res_login = anon.post("/api/v1/auth/login", {"username": member.username, "password": TEST_PASS}, format="json")
    assert res_login.status_code == 403
    assert res_login.data["code"] == "ACCOUNT_FROZEN"


@pytest.mark.django_db
def test_must_change_password_blocks_other_endpoints(users, teams, auth_client):
    from rest_framework.test import APIClient

    pres = auth_client(users["president"])
    created = pres.post(
        "/api/v1/users/",
        {
            "username": "new_mem",
            "email": "new@union.test",
            "password": TEST_PASS,
            "full_name": "New Mem",
            "role": User.Role.MEMBER,
            "team": str(teams["Dev"].id),
        },
        format="json",
    )
    assert created.status_code == 201
    assert created.data["must_change_password"] is True

    anon = APIClient()
    login_res = anon.post("/api/v1/auth/login", {"username": "new_mem", "password": TEST_PASS}, format="json")
    assert login_res.status_code == 200
    assert login_res.data["user"]["must_change_password"] is True

    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_res.data['access']}")
    blocked = client.get("/api/v1/me")
    assert blocked.status_code == 403
    assert blocked.data["code"] == "PASSWORD_CHANGE_REQUIRED"

    # Cannot reuse initial password as new password
    same_pwd = client.post(
        "/api/v1/auth/change-password",
        {"old_password": TEST_PASS, "new_password": TEST_PASS},
        format="json",
    )
    assert same_pwd.status_code == 400

    changed = client.post(
        "/api/v1/auth/change-password",
        {"old_password": TEST_PASS, "new_password": "BrandNewStrong#2027!"},
        format="json",
    )
    assert changed.status_code == 200
    assert changed.data["user"]["must_change_password"] is False
    assert client.get("/api/v1/me").status_code == 200


@pytest.mark.django_db
def test_member_cannot_escalate_role_via_mass_assignment(users, auth_client):
    member = users["member_dev"]
    original_phone = member.phone
    client = auth_client(member)
    res = client.patch("/api/v1/me", {"role": "PRESIDENT", "phone": "01099999999"}, format="json")
    assert res.status_code == 400
    member.refresh_from_db()
    assert member.role == User.Role.MEMBER
    assert member.phone == original_phone

    # Non-President/VP cannot change phone; President & VP can change their own phone
    head_res = auth_client(users["head_dev"]).patch("/api/v1/me", {"phone": "01088888888"}, format="json")
    assert head_res.status_code == 400
    assert auth_client(users["president"]).patch("/api/v1/me", {"phone": "01011111111"}, format="json").status_code == 200
    assert auth_client(users["vp"]).patch("/api/v1/me", {"phone": "01022222222"}, format="json").status_code == 200


@pytest.mark.django_db
def test_strict_user_data_privacy_and_isolation(users, teams, auth_client):
    mem_dev = users["member_dev"]
    mem_dev.phone = "01055551234"
    mem_dev.enrolled_courses = [{"code": "CS101", "name": "Intro CS", "hours": "3"}]
    mem_dev.save()

    pres_c = auth_client(users["president"])
    vp_c = auth_client(users["vp"])
    head_dev_c = auth_client(users["head_dev"])
    vice_dev_c = auth_client(users["vice_dev"])
    head_pr_c = auth_client(users["head_pr"])
    mem_pr_c = auth_client(users["member_pr"])
    mem_dev_c = auth_client(mem_dev)
    hr_mon_c = auth_client(users["hr_mon_dev"])
    head_hr_c = auth_client(users["head_hr"])
    cons_dev_c = auth_client(users["consultant_dev"])

    # Members cannot view user lists or team details
    assert mem_dev_c.get("/api/v1/users/").status_code == 403
    assert mem_pr_c.get("/api/v1/users/").status_code == 403
    assert mem_dev_c.get(f"/api/v1/users/{users['head_dev'].id}/").status_code == 403

    # Head & Vice of Dev can inspect Dev member data, NOT PR member data
    dev_users = head_dev_c.get("/api/v1/users/").data["results"]
    dev_mem_row = next(u for u in dev_users if u["id"] == str(mem_dev.id))
    assert dev_mem_row["phone"] == "01055551234"
    assert len(dev_mem_row["enrolled_courses"]) == 1
    assert head_dev_c.get(f"/api/v1/users/{users['member_pr'].id}/").status_code == 404
    assert vice_dev_c.get(f"/api/v1/users/{users['member_pr'].id}/").status_code == 404

    vice_det = vice_dev_c.get(f"/api/v1/teams/{teams['Dev'].id}/details")
    assert vice_det.status_code == 200
    assert any(m.get("phone") == "01055551234" for m in vice_det.data["members"])

    # Cross-team Head cannot inspect Dev team details or Dev members
    assert head_pr_c.get(f"/api/v1/teams/{teams['Dev'].id}/details").status_code == 404

    # HR Monitor & Consultant cannot see personal phone/email/enrolled_courses
    for c in (hr_mon_c, cons_dev_c):
        rows = c.get("/api/v1/users/").data["results"]
        for row in rows:
            assert "phone" not in row
            assert "email" not in row
            assert "enrolled_courses" not in row
        det_rows = c.get(f"/api/v1/teams/{teams['Dev'].id}/details").data["members"]
        for m in det_rows:
            assert "phone" not in m
            assert "email" not in m
            assert "enrolled_courses" not in m

    # Head HR CAN see member phone numbers, while email/enrolled_courses stay excluded
    hr_users = head_hr_c.get("/api/v1/users/").data["results"]
    hr_mem_row = next(u for u in hr_users if u["id"] == str(mem_dev.id))
    assert hr_mem_row["phone"] == "01055551234"
    assert "email" not in hr_mem_row and "enrolled_courses" not in hr_mem_row
    hr_det_rows = head_hr_c.get(f"/api/v1/teams/{teams['Dev'].id}/details").data["members"]
    assert any(m.get("phone") == "01055551234" for m in hr_det_rows)
    assert all("email" not in m and "enrolled_courses" not in m for m in hr_det_rows)

    # President & VP can inspect full details across all teams
    assert pres_c.get(f"/api/v1/users/{mem_dev.id}/").data["phone"] == "01055551234"
    assert vp_c.get(f"/api/v1/users/{mem_dev.id}/").data["phone"] == "01055551234"


def test_every_api_view_declares_permission_policy():
    from django.urls import get_resolver
    from rest_framework.views import APIView

    def walk_patterns(patterns):
        for p in patterns:
            if hasattr(p, "url_patterns"):
                yield from walk_patterns(p.url_patterns)
            else:
                cb = getattr(p, "callback", None)
                cls = getattr(cb, "cls", None) or getattr(cb, "view_class", None)
                if cls and issubclass(cls, APIView):
                    yield p.pattern, cls

    for pattern, cls in walk_patterns(get_resolver().url_patterns):
        mod = cls.__module__
        if not mod.startswith("apps.") and mod != "config.urls":
            continue
        has_policy = (
            getattr(cls, "allow_public", False)
            or getattr(cls, "allow_authenticated_only", False)
            or getattr(cls, "required_permission", None) is not None
            or isinstance(getattr(cls, "permission_map", None), dict)
        )
        assert has_policy, f"View {cls.__name__} ({pattern}) lacks RBAC permission declaration"


@pytest.mark.django_db
def test_verify_access_and_team_details_control(users, teams, auth_client):
    pres = auth_client(users["president"])
    mem_dev = auth_client(users["member_dev"])

    # Backend page-auth verification
    assert mem_dev.get("/api/v1/auth/verify-access?permission=task.view").status_code == 200
    assert mem_dev.get("/api/v1/auth/verify-access?permission=finance.view").status_code == 403
    assert pres.get("/api/v1/auth/verify-access?permission=finance.view").status_code == 200

    # President can inspect any team details & perform full CRUD on teams
    det = pres.get(f"/api/v1/teams/{teams['Dev'].id}/details")
    assert det.status_code == 200
    assert det.data["team"]["code"] == "Dev"
    assert len(det.data["members"]) >= 1

    # Member cannot open advanced team details
    assert mem_dev.get(f"/api/v1/teams/{teams['Dev'].id}/details").status_code == 403


@pytest.mark.django_db
def test_shiro_superuser_hidden_everywhere_and_logo_served(users, teams, auth_client):
    from datetime import date
    from apps.announcements.models import Announcement
    from apps.audit.models import AuditLog
    from apps.scoring.models import ScoringPeriod

    shiro = User.objects.create_superuser(
        username="shiro",
        email="medoalsalamone@gmail.com",
        password=TEST_PASS,
    )
    pres = auth_client(users["president"])
    head_hr = auth_client(users["head_hr"])

    # 1. Hidden from user lists and direct lookups
    for client in (pres, head_hr):
        listed = client.get("/api/v1/users/?search=shiro").data["results"]
        assert not any(u.get("username") == "shiro" or u["id"] == str(shiro.id) for u in listed)
        assert client.get(f"/api/v1/users/{shiro.id}/").status_code == 404

    # 2. Hidden from president dashboard active user count
    dash = pres.get("/api/v1/dashboards/president").data
    expected_platform_users = User.objects.platform_users().filter(is_active=True).count()
    assert dash["users_teams"]["active_users"] == expected_platform_users

    # 3. Hidden from scoring totals & leaderboard
    period = ScoringPeriod.objects.create(name="P-Shiro", start_date=date(2026, 12, 1), end_date=date(2026, 12, 31))
    totals = pres.get(f"/api/v1/scoring/totals?period={period.id}").data["results"]
    assert not any(r["member_id"] == str(shiro.id) for r in totals)

    # 4. Hidden from announcement readers
    ann = Announcement.objects.create(title="Check", body="Body", scope=Announcement.Scope.ALL, created_by=users["president"])
    readers = pres.get(f"/api/v1/announcements/{ann.id}/readers").data
    all_reader_ids = {r["id"] for r in readers["read"]} | {r["id"] for r in readers["unread"]}
    assert str(shiro.id) not in all_reader_ids

    # 5. Hidden from audit logs
    AuditLog.objects.create(actor=shiro, action="LOGIN", model="accounts.User", changes={"username": "shiro"})
    logs = pres.get("/api/v1/audit-logs/").data["results"]
    assert not any(str(l.get("actor")) == str(shiro.id) or l.get("changes", {}).get("username") == "shiro" for l in logs)

    # 6. Union logo served from /assets/union-logo.png
    from django.test import Client
    django_client = Client()
    logo_res = django_client.get("/assets/union-logo.png")
    assert logo_res.status_code == 200
    assert "image/png" in logo_res["Content-Type"]


@pytest.mark.django_db
def test_shiro_superuser_dashboard_admin_and_audit_ip_isolation(users, teams, auth_client):
    from datetime import timedelta
    from django.utils import timezone
    from rest_framework.test import APIClient
    from apps.rbac.models import RolePermission

    shiro = User.objects.create_superuser(
        username="shiro",
        email="medoalsalamone@gmail.com",
        password=TEST_PASS,
    )

    # 1. Login via normal /api/v1/auth/login -> full ALL permissions & superuser flag
    shiro_login = APIClient().post(
        "/api/v1/auth/login",
        {"username": "shiro", "password": TEST_PASS},
        format="json",
        REMOTE_ADDR="10.20.30.40",
    )
    assert shiro_login.status_code == 200
    assert shiro_login.data["user"]["is_superuser"] is True
    assert shiro_login.data["user"]["permissions"]["rbac.view"] == "ALL"
    assert shiro_login.data["user"]["permissions"]["finance.write"] == "ALL"

    shiro_c = auth_client(shiro)
    pres_c = auth_client(users["president"])
    mem_c = auth_client(users["member_dev"])

    # 2. shiro can view & update RBAC matrix (President gets 403 on PATCH)
    matrix_res = shiro_c.get("/api/v1/rbac/matrix")
    assert matrix_res.status_code == 200
    sample_rp = next(r for r in matrix_res.data if r["role"] == User.Role.VICE and r["code"] == "task.view")
    assert pres_c.patch("/api/v1/rbac/matrix", {"id": sample_rp["id"], "scope": "NONE"}, format="json").status_code == 403
    upd_rp = shiro_c.patch(
        "/api/v1/rbac/matrix",
        {"id": sample_rp["id"], "scope": "ALL"},
        format="json",
        REMOTE_ADDR="10.20.30.40",
    )
    assert upd_rp.status_code == 200
    assert RolePermission.objects.get(pk=sample_rp["id"]).scope == "ALL"

    # 3. shiro acts on tasks; regular member acts from distinct IP
    created_task = shiro_c.post(
        "/api/v1/tasks/",
        {
            "title": "Superuser Admin Task",
            "team": str(teams["Dev"].id),
            "deadline": (timezone.now() + timedelta(days=3)).isoformat(),
            "assignees": [str(users["member_dev"].id)],
        },
        format="json",
        REMOTE_ADDR="10.20.30.40",
    )
    assert created_task.status_code == 201
    assign_id = created_task.data["assignments"][0]["id"]

    start_res = mem_c.post(f"/api/v1/assignments/{assign_id}/start", {}, format="json", REMOTE_ADDR="192.168.1.99")
    assert start_res.status_code == 200

    # 4. Separate dashboards: shiro sees superuser_panel, President does not
    shiro_dash = shiro_c.get("/api/v1/dashboards/president").data
    pres_dash = pres_c.get("/api/v1/dashboards/president").data
    assert "superuser_panel" in shiro_dash
    assert shiro_dash["superuser_panel"]["unique_ips_7d"] >= 2
    assert "superuser_panel" not in pres_dash

    # 5. President's AuditLog NEVER shows shiro's actions and hides IPs;
    #    shiro's AuditLog shows EVERY action including actor IPs
    pres_logs = pres_c.get("/api/v1/audit-logs/").data["results"]
    assert not any(
        str(r.get("actor")) == str(shiro.id)
        or r.get("model") == "rbac.RolePermission"
        or r.get("changes", {}).get("username") == "shiro"
        for r in pres_logs
    )
    assert all(r["ip_address"] is None for r in pres_logs)

    shiro_logs = shiro_c.get("/api/v1/audit-logs/").data["results"]
    mem_log = next(r for r in shiro_logs if str(r.get("actor")) == str(users["member_dev"].id))
    assert mem_log["ip_address"] == "192.168.1.99"
    ip_filtered = shiro_c.get("/api/v1/audit-logs/?ip=192.168.1").data["results"]
    assert any(r["id"] == mem_log["id"] for r in ip_filtered)
