import pytest
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken
from apps.accounts.models import HRAssignment, User
from apps.rbac.services import seed_default_rbac
from apps.teams.models import Team

TEST_PASS = "UnionStrong#2026!"


@pytest.fixture(autouse=True)
def clear_cache_before_each():
    cache.clear()


@pytest.fixture
def seed_rbac(db):
    seed_default_rbac()


@pytest.fixture
def teams(db):
    return {
        "PR": Team.objects.create(code="PR", name="Public Relations"),
        "HR": Team.objects.create(code="HR", name="Human Resources"),
        "Dev": Team.objects.create(code="Dev", name="Development"),
        "OR": Team.objects.create(code="OR", name="Organization"),
    }


def _make_user(username, role, team=None, must_change=False):
    u = User(
        username=username,
        email=f"{username}@union.test",
        full_name=username.replace("_", " ").title(),
        role=role,
        team=team,
        must_change_password=must_change,
    )
    u.set_password(TEST_PASS)
    u.full_clean()
    u.save()
    return u


@pytest.fixture
def users(db, seed_rbac, teams):
    president = _make_user("pres_test", User.Role.PRESIDENT, None)
    vp = _make_user("vp_test", User.Role.VICE_PRESIDENT, None)
    head_hr = _make_user("head_hr_test", User.Role.HEAD_HR, teams["HR"])
    head_dev = _make_user("head_dev_test", User.Role.HEAD, teams["Dev"])
    head_pr = _make_user("head_pr_test", User.Role.HEAD, teams["PR"])
    consultant_dev = _make_user("cons_dev_test", User.Role.CONSULTANT, teams["Dev"])
    vice_dev = _make_user("vice_dev_test", User.Role.VICE, teams["Dev"])
    hr_mon_dev = _make_user("hrmon_dev_test", User.Role.HR_MONITOR, teams["HR"])
    member_dev = _make_user("mem_dev_test", User.Role.MEMBER, teams["Dev"])
    member_pr = _make_user("mem_pr_test", User.Role.MEMBER, teams["PR"])

    HRAssignment.objects.create(hr_user=hr_mon_dev, monitored_team=teams["Dev"], created_by=president)

    return {
        "president": president,
        "vp": vp,
        "head_hr": head_hr,
        "head_dev": head_dev,
        "head_pr": head_pr,
        "consultant_dev": consultant_dev,
        "vice_dev": vice_dev,
        "hr_mon_dev": hr_mon_dev,
        "member_dev": member_dev,
        "member_pr": member_pr,
    }


@pytest.fixture
def auth_client():
    def _client(user):
        client = APIClient()
        token = str(RefreshToken.for_user(user).access_token)
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return client
    return _client
