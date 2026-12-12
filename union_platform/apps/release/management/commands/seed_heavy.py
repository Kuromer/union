from datetime import date, time, timedelta
from decimal import Decimal
import random
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.conf import settings
from django.utils import timezone


COURSE_POOL = [
    {"code": "CS101", "name": "مقدمة في علوم الحاسب", "hours": "3"},
    {"code": "CS102", "name": "البرمجة الهيكلية", "hours": "3"},
    {"code": "CS201", "name": "هياكل البيانات والخوارزميات", "hours": "3"},
    {"code": "CS202", "name": "البرمجة كائنية التوجه", "hours": "3"},
    {"code": "CS204", "name": "تنظيم وهندسة الحاسبات", "hours": "3"},
    {"code": "CS301", "name": "هندسة البرمجيات", "hours": "3"},
    {"code": "CS302", "name": "نظم التشغيل", "hours": "3"},
    {"code": "CS305", "name": "قواعد البيانات", "hours": "3"},
    {"code": "CS310", "name": "شبكات الحاسب", "hours": "3"},
    {"code": "CS315", "name": "أمن المعلومات والشبكات", "hours": "3"},
    {"code": "AI201", "name": "مقدمة في الذكاء الاصطناعي", "hours": "3"},
    {"code": "AI305", "name": "تعلم الآلة", "hours": "3"},
    {"code": "IS201", "name": "تحليل وتصميم النظم", "hours": "3"},
    {"code": "IS304", "name": "نظم المعلومات الإدارية", "hours": "3"},
    {"code": "IT210", "name": "تطوير تطبيقات الويب", "hours": "3"},
    {"code": "IT320", "name": "الحوسبة السحابية", "hours": "3"},
    {"code": "MA101", "name": "الرياضيات المتقطعة", "hours": "3"},
    {"code": "MA202", "name": "الإحصاء والاحتمالات", "hours": "3"},
]

FIRST_NAMES = [
    "أحمد", "محمد", "يوسف", "عمر", "كريم", "محمود", "مصطفى", "خالد", "طارق", "زياد",
    "سارة", "مريم", "نور", "ندى", "هاجر", "سلمى", "يارا", "دينا", "فرح", "ملك",
]
LAST_NAMES = [
    "المنصور", "الشريف", "السيد", "حسن", "إبراهيم", "عادل", "جمال", "فاروق", "رشاد", "سالم",
    "توفيق", "صلاح", "بدوي", "كمال", "زكي", "نصار", "ماهر", "وهبة", "حمدي", "فتحي",
]
SAMPLE_IPS = [
    "192.168.1.14", "192.168.1.25", "192.168.1.48", "10.0.5.12", "10.0.5.87",
    "172.16.2.19", "172.16.2.54", "41.44.12.90", "41.45.88.103", "156.204.19.77",
]


class Command(BaseCommand):
    help = "Populate heavy multi-thousand-row dataset across all modules to benchmark & verify performance (DEBUG=True only)."

    def add_arguments(self, parser):
        parser.add_argument("--scale", type=int, default=1, help="Scaling multiplier (default=1 -> ~12,000+ records).")

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("أمر seed_heavy ممنوع في بيئة الإنتاج (DEBUG=False).")

        scale = max(1, min(10, int(options.get("scale") or 1)))
        rng = random.Random(20261207)

        from apps.accounts.models import HRAssignment, User
        from apps.announcements.models import Announcement, AnnouncementRead, Notification
        from apps.attendance.models import AttendanceRecord
        from apps.audit.models import AuditLog, ChangeRequest
        from apps.events.models import Event, EventChecklistItem, EventLogisticsItem
        from apps.finance.models import MonthlyBudget, Transaction
        from apps.meetings.models import Meeting, Minutes
        from apps.partnerships.models import Partner
        from apps.rbac.services import seed_default_rbac
        from apps.scoring.models import Criterion, HRScore, HRScoreItem, HeadScore, HeadScoreItem, ScoringPeriod, TaskScore
        from apps.tasks.models import Task, TaskAssignment, TaskComment, TaskStatusHistory, TaskSubmission, SubmissionReview
        from apps.teams.models import Team

        seed_default_rbac()

        with transaction.atomic():
            # 1. Ensure teams (PR, HR, Dev, Media, OR)
            teams_spec = [
                ("PR", "العلاقات العامة", "فريق العلاقات العامة والتواصل الخارجي والشراكات"),
                ("HR", "الموارد البشرية", "فريق الموارد البشرية ومتابعة الأداء والحضور"),
                ("Dev", "التطوير التقني", "فريق البرمجة والأنظمة والأمن السيبراني"),
                ("Media", "الإعلام والتصميم", "فريق التصوير والمونتاج والتصميم وصناعة المحتوى"),
                ("OR", "التنظيم واللوجستيات", "فريق التنظيم والفعاليات والتجهيزات"),
            ]
            teams = {}
            for code, name, desc in teams_spec:
                t, _ = Team.objects.get_or_create(code=code, defaults={"name": name, "description": desc})
                teams[code] = t
            team_list = list(teams.values())

            president = User.objects.filter(role=User.Role.PRESIDENT, is_active=True).first()
            vp = User.objects.filter(role=User.Role.VICE_PRESIDENT, is_active=True).first()
            head_hr = User.objects.filter(role=User.Role.HEAD_HR, is_active=True).first()
            if not president:
                president, _ = User.objects.get_or_create(
                    username="president",
                    defaults={
                        "email": "president@union.local",
                        "full_name": "أحمد المنصور (رئيس الاتحاد)",
                        "role": User.Role.PRESIDENT,
                        "password": make_password("DemoPass#2026!"),
                        "must_change_password": False,
                    },
                )
            if not vp:
                vp, _ = User.objects.get_or_create(
                    username="vp",
                    defaults={
                        "email": "vp@union.local",
                        "full_name": "سارة الشريف (نائب الرئيس)",
                        "role": User.Role.VICE_PRESIDENT,
                        "password": make_password("DemoPass#2026!"),
                        "must_change_password": False,
                    },
                )
            if not head_hr:
                head_hr, _ = User.objects.get_or_create(
                    username="head_hr",
                    defaults={
                        "email": "head_hr@union.local",
                        "full_name": "ندى خالد (Head HR)",
                        "role": User.Role.HEAD_HR,
                        "team": teams["HR"],
                        "password": make_password("DemoPass#2026!"),
                        "must_change_password": False,
                    },
                )

            # Ensure every team has a Head & HR monitor
            leaders_by_team = {}
            hr_monitors_by_team = {}
            shared_pwd = make_password("HeavyDemo#2026")
            for code, t in teams.items():
                head = User.objects.filter(team=t, role=User.Role.HEAD, is_active=True).first()
                if not head and code != "HR":
                    head, _ = User.objects.get_or_create(
                        username=f"head_{code.lower()}",
                        defaults={
                            "email": f"head_{code.lower()}@union.local",
                            "full_name": f"هيد {code}",
                            "role": User.Role.HEAD,
                            "team": t,
                            "password": shared_pwd,
                            "must_change_password": False,
                        },
                    )
                leaders_by_team[t.id] = head or head_hr

                hr_asgn = HRAssignment.objects.filter(monitored_team=t, is_active=True).select_related("hr_user").first()
                hr_mon = hr_asgn.hr_user if hr_asgn else None
                if not hr_mon:
                    hr_profiles = {
                        "PR": ("salma_tarek", "salma.tarek@union.local", "سلمى طارق"),
                        "HR": ("mariam_adel", "mariam.adel@union.local", "مريم عادل"),
                        "Dev": ("karim_salah", "karim.salah@union.local", "كريم صلاح"),
                        "Media": ("yasmin_hassan", "yasmin.hassan@union.local", "ياسمين حسن"),
                        "OR": ("ziad_gamal", "ziad.gamal@union.local", "زياد جمال"),
                    }
                    hr_uname, hr_email, hr_name = hr_profiles.get(
                        code, (f"hr_member_{code.lower()}", f"hr_member_{code.lower()}@union.local", f"نور {code}")
                    )
                    hr_mon, _ = User.objects.get_or_create(
                        username=hr_uname,
                        defaults={
                            "email": hr_email,
                            "full_name": hr_name,
                            "role": User.Role.HR_MONITOR,
                            "team": teams["HR"],
                            "password": shared_pwd,
                            "must_change_password": False,
                        },
                    )
                    HRAssignment.objects.get_or_create(
                        monitored_team=t,
                        is_active=True,
                        defaults={"hr_user": hr_mon, "created_by": president},
                    )
                hr_monitors_by_team[t.id] = hr_mon

            # 2. Bulk Users (50 per team * scale = 250 * scale new members)
            existing_usernames = set(User.objects.values_list("username", flat=True))
            existing_emails = set(User.objects.values_list("email", flat=True))
            now = timezone.now()
            today = timezone.localdate()

            new_users = []
            target_members_per_team = 50 * scale
            batch_idx = 0
            for t in team_list:
                for i in range(1, target_members_per_team + 1):
                    batch_idx += 1
                    uname = f"stress_{t.code.lower()}_{i}_{scale}"
                    email = f"{uname}@union.local"
                    if uname in existing_usernames or email in existing_emails:
                        continue
                    fname = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)} ({t.code} #{i})"
                    phone = f"01{rng.choice(['0', '1', '2', '5'])}{rng.randint(10000000, 99999999)}"
                    courses = rng.sample(COURSE_POOL, k=rng.randint(2, 4))
                    is_frozen = (i % 25 == 0)
                    new_users.append(
                        User(
                            username=uname,
                            email=email,
                            full_name=fname,
                            phone=phone,
                            enrolled_courses=courses,
                            role=User.Role.MEMBER,
                            team=t,
                            password=shared_pwd,
                            is_active=True,
                            is_frozen=is_frozen,
                            frozen_reason="غياب متكرر (بيانات اختبارية)" if is_frozen else "",
                            frozen_at=(now - timedelta(days=rng.randint(1, 20))) if is_frozen else None,
                            frozen_by=president if is_frozen else None,
                            must_change_password=False,
                            created_by=president,
                        )
                    )
                    existing_usernames.add(uname)
                    existing_emails.add(email)

            if new_users:
                User.objects.bulk_create(new_users, batch_size=200)

            all_platform_users = list(User.objects.platform_users().filter(is_active=True).select_related("team"))
            active_members_by_team = {}
            for u in all_platform_users:
                if u.team_id and not u.is_frozen and u.role == User.Role.MEMBER:
                    active_members_by_team.setdefault(u.team_id, []).append(u)

            # Give existing users courses & phones if blank
            updated_existing = []
            for u in all_platform_users:
                if not u.enrolled_courses or not u.phone:
                    if not u.enrolled_courses:
                        u.enrolled_courses = rng.sample(COURSE_POOL, k=rng.randint(2, 4))
                    if not u.phone:
                        u.phone = f"01{rng.choice(['0', '1', '2', '5'])}{rng.randint(10000000, 99999999)}"
                    updated_existing.append(u)
            if updated_existing:
                User.objects.bulk_update(updated_existing, ["enrolled_courses", "phone"], batch_size=200)

            # 3. Bulk Events + Checklist + Logistics
            ev_count = 30 * scale
            new_events = []
            for idx in range(ev_count):
                offset_days = rng.randint(-60, 45)
                ev_type = rng.choice(["مسابقة تقنية", "ورشة عمل", "هاكاثون", "ندوة تعريفية", "مؤتمر طلابي"])
                ev_status = Event.Status.DONE if offset_days < -2 else rng.choice([Event.Status.PLANNING, Event.Status.DRAFT])
                t = rng.choice(team_list)
                new_events.append(
                    Event(
                        title=f"فعالية الاتحاد الكبرى #{idx + 1} — {t.code}",
                        description="فعالية موسعة لاختبار ضغط البيانات وتجهيزات التيمات.",
                        type=ev_type,
                        start_datetime=now + timedelta(days=offset_days),
                        end_datetime=now + timedelta(days=offset_days, hours=5),
                        location=rng.choice(["المدرج الكبير", "معمل الشبكات", "قاعة المؤتمرات", "أونلاين"]),
                        status=ev_status,
                        lead=leaders_by_team.get(t.id, president),
                        budget_planned=Decimal(str(rng.randint(2000, 25000))),
                        created_by=president,
                    )
                )
            created_events = Event.objects.bulk_create(new_events, batch_size=100)
            for ev in created_events:
                ev.responsible_teams.set(rng.sample(team_list, k=rng.randint(1, 3)))

            cl_items = []
            lg_items = []
            for ev in created_events:
                ev_teams = list(ev.responsible_teams.all()) or [team_list[0]]
                for c_idx in range(4):
                    tm = rng.choice(ev_teams)
                    done = ev.status == Event.Status.DONE or (c_idx % 2 == 0)
                    cl_items.append(
                        EventChecklistItem(
                            event=ev,
                            title=f"تجهيز البند #{c_idx + 1} للفعالية",
                            team=tm,
                            is_done=done,
                            done_by=leaders_by_team.get(tm.id) if done else None,
                            done_at=now if done else None,
                            created_by=president,
                        )
                    )
                for l_idx in range(2):
                    tm = rng.choice(ev_teams)
                    lg_items.append(
                        EventLogisticsItem(
                            event=ev,
                            team=tm,
                            name=f"مستلزم لوجستي #{l_idx + 1}",
                            quantity=rng.randint(1, 20),
                            estimated_cost=Decimal(str(rng.randint(300, 4000))),
                            actual_cost=Decimal(str(rng.randint(250, 3800))),
                            supplier="مورد معتمد",
                            status=rng.choice([EventLogisticsItem.Status.NEEDED, EventLogisticsItem.Status.ORDERED, EventLogisticsItem.Status.READY]),
                            created_by=president,
                        )
                    )
            EventChecklistItem.objects.bulk_create(cl_items, batch_size=200)
            EventLogisticsItem.objects.bulk_create(lg_items, batch_size=200)

            # 4. Bulk Tasks (400 * scale) + Assignments (~1600) + Submissions + Reviews + History + Comments
            task_count = 400 * scale
            new_tasks = []
            for idx in range(task_count):
                t = rng.choice(team_list)
                head = leaders_by_team.get(t.id, president)
                dl_days = rng.randint(-15, 30)
                new_tasks.append(
                    Task(
                        title=f"[{t.code}] مهمة تشغيلية رقم {idx + 1}",
                        description=f"تنفيذ وتسليم متطلبات المهمة #{idx + 1} ومتابعتها مع قيادة تيم {t.code}.",
                        team=t,
                        priority=rng.choice([Task.Priority.LOW, Task.Priority.MEDIUM, Task.Priority.HIGH, Task.Priority.URGENT]),
                        deadline=now + timedelta(days=dl_days),
                        event=rng.choice(created_events) if idx % 3 == 0 else None,
                        is_archived=(idx % 20 == 0),
                        created_by=head,
                    )
                )
            created_tasks = Task.objects.bulk_create(new_tasks, batch_size=200)

            assignments = []
            for task in created_tasks:
                pool = active_members_by_team.get(task.team_id, [])
                if not pool:
                    continue
                chosen = rng.sample(pool, k=min(len(pool), rng.randint(3, 5)))
                for mem in chosen:
                    st = rng.choice([
                        TaskAssignment.Status.NEW,
                        TaskAssignment.Status.IN_PROGRESS,
                        TaskAssignment.Status.SUBMITTED,
                        TaskAssignment.Status.RETURNED,
                        TaskAssignment.Status.ACCEPTED,
                    ])
                    assignments.append(
                        TaskAssignment(
                            task=task,
                            assignee=mem,
                            status=st,
                            accepted_at=(now - timedelta(days=1)) if st == TaskAssignment.Status.ACCEPTED else None,
                            created_by=task.created_by,
                        )
                    )
            created_assigns = TaskAssignment.objects.bulk_create(assignments, batch_size=300)

            submissions = []
            histories = []
            comments = []
            for idx, a in enumerate(created_assigns):
                histories.append(
                    TaskStatusHistory(
                        assignment=a,
                        from_status="",
                        to_status=a.status,
                        changed_by=a.assignee,
                        created_by=a.assignee,
                    )
                )
                if a.status in {TaskAssignment.Status.SUBMITTED, TaskAssignment.Status.RETURNED, TaskAssignment.Status.ACCEPTED}:
                    submissions.append(
                        TaskSubmission(
                            assignment=a,
                            version=1,
                            link=f"https://example.com/work/{idx}",
                            note="تم رفع المخرجات ومراجعتها.",
                            is_late=(idx % 7 == 0),
                            created_by=a.assignee,
                        )
                    )
            for idx, task in enumerate(created_tasks):
                comments.append(
                    TaskComment(
                        task=task,
                        author=task.created_by or president,
                        body=f"يرجى متابعة تنفيذ المهمة #{idx + 1} ورفع التحديثات أولاً بأول.",
                        created_by=task.created_by or president,
                    )
                )
            created_subs = TaskSubmission.objects.bulk_create(submissions, batch_size=300)
            TaskStatusHistory.objects.bulk_create(histories, batch_size=300)
            TaskComment.objects.bulk_create(comments, batch_size=300)

            reviews = []
            for sub in created_subs:
                if sub.assignment.status in {TaskAssignment.Status.ACCEPTED, TaskAssignment.Status.RETURNED}:
                    reviews.append(
                        SubmissionReview(
                            submission=sub,
                            reviewer=president,
                            decision=SubmissionReview.Decision.ACCEPTED if sub.assignment.status == TaskAssignment.Status.ACCEPTED else SubmissionReview.Decision.RETURNED,
                            notes="تمت المراجعة والتدقيق.",
                            created_by=president,
                        )
                    )
            SubmissionReview.objects.bulk_create(reviews, batch_size=300)

            # 5. Meetings + Minutes + Attendance
            new_meetings = []
            for idx in range(60 * scale):
                m_type = Meeting.Type.GENERAL if idx % 6 == 0 else (Meeting.Type.EXEC if idx % 10 == 0 else Meeting.Type.TEAM)
                t = None if m_type != Meeting.Type.TEAM else rng.choice(team_list)
                d_off = rng.randint(-45, 20)
                st = Meeting.Status.HELD if d_off < 0 else Meeting.Status.PLANNED
                new_meetings.append(
                    Meeting(
                        title=f"اجتماع المتابعة الدورية #{idx + 1}" + (f" ({t.code})" if t else " (الاتحاد)"),
                        type=m_type,
                        team=t,
                        event=rng.choice(created_events) if idx % 4 == 0 else None,
                        date=today + timedelta(days=d_off),
                        start_time=time(rng.randint(10, 19), 0),
                        end_time=time(20, 30),
                        location=rng.choice(["قاعة 104", "المدرج الأوسط", "Google Meet", "مقر الاتحاد"]),
                        status=st,
                        created_by=head_hr,
                    )
                )
            created_meetings = Meeting.objects.bulk_create(new_meetings, batch_size=100)

            minutes_list = []
            att_records = []
            seen_att = set()
            for idx, m in enumerate(created_meetings):
                pool = active_members_by_team.get(m.team_id, []) if m.team_id else all_platform_users[:25]
                invited = rng.sample(pool, k=min(len(pool), rng.randint(10, 22))) if pool else []
                if invited:
                    m.invited.set(invited)
                if m.status == Meeting.Status.HELD:
                    minutes_list.append(
                        Minutes(
                            meeting=m,
                            agenda=["متابعة التكليفات", "مراجعة خطة التيم"],
                            discussion="تمت مناقشة سير العمل والنقاط المفتوحة.",
                            decisions=["اعتماد خطة الأسبوع القادم"],
                            action_items=[{"task": "تحديث التقرير", "owner_name": "مسؤول التيم", "due_date": str(today + timedelta(days=3))}],
                            status=Minutes.Status.FINAL if idx % 2 == 0 else Minutes.Status.DRAFT,
                            written_by=hr_monitors_by_team.get(m.team_id, head_hr) if m.team_id else head_hr,
                            finalized_at=now if idx % 2 == 0 else None,
                            created_by=head_hr,
                        )
                    )
                    rec_by = hr_monitors_by_team.get(m.team_id, head_hr) if m.team_id else head_hr
                    for mem in invited:
                        k = (mem.pk, m.pk)
                        if k in seen_att:
                            continue
                        seen_att.add(k)
                        st = rng.choices(
                            [AttendanceRecord.Status.PRESENT, AttendanceRecord.Status.ABSENT_EXCUSED, AttendanceRecord.Status.ABSENT_UNEXCUSED],
                            weights=[75, 15, 10],
                        )[0]
                        att_records.append(
                            AttendanceRecord(
                                user=mem,
                                meeting=m,
                                status=st,
                                excuse_reason="ظرف دراسي" if st == AttendanceRecord.Status.ABSENT_EXCUSED else "",
                                recorded_by=rec_by,
                                created_by=rec_by,
                            )
                        )
            Minutes.objects.bulk_create(minutes_list, batch_size=100)
            AttendanceRecord.objects.bulk_create(att_records, batch_size=300)

            # 6. Scoring Periods + HRScore + HeadScore + TaskScore
            periods_spec = [
                ("أغسطس 2026", date(2026, 8, 1), date(2026, 8, 31), ScoringPeriod.Status.CLOSED),
                ("سبتمبر 2026", date(2026, 9, 1), date(2026, 9, 30), ScoringPeriod.Status.CLOSED),
                ("أكتوبر 2026", date(2026, 10, 1), date(2026, 10, 31), ScoringPeriod.Status.CLOSED),
                ("نوفمبر 2026", date(2026, 11, 1), date(2026, 11, 30), ScoringPeriod.Status.CLOSED),
                ("ديسمبر 2026", date(2026, 12, 1), date(2026, 12, 31), ScoringPeriod.Status.OPEN),
            ]
            periods = []
            for p_name, s_dt, e_dt, p_st in periods_spec:
                p_obj, _ = ScoringPeriod.objects.get_or_create(
                    name=p_name,
                    defaults={"start_date": s_dt, "end_date": e_dt, "status": p_st, "created_by": president},
                )
                periods.append(p_obj)
            open_period = periods[-1]

            hr_c1, _ = Criterion.objects.get_or_create(name="الالتزام بالحضور", kind=Criterion.Kind.HR, defaults={"max_points": Decimal("10.00"), "created_by": president})
            hr_c2, _ = Criterion.objects.get_or_create(name="التعاون والسلوك", kind=Criterion.Kind.HR, defaults={"max_points": Decimal("10.00"), "created_by": president})
            hd_c1, _ = Criterion.objects.get_or_create(name="جودة تنفيذ المهام", kind=Criterion.Kind.HEAD, defaults={"max_points": Decimal("25.00"), "created_by": president})
            hd_c2, _ = Criterion.objects.get_or_create(name="الالتزام بالديدلاين", kind=Criterion.Kind.HEAD, defaults={"max_points": Decimal("15.00"), "created_by": president})

            existing_hr_pairs = set(HRScore.objects.values_list("period_id", "member_id"))
            existing_hd_pairs = set(HeadScore.objects.values_list("period_id", "member_id"))
            scorable = [u for u in all_platform_users if u.role not in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT} and u.team_id]

            hr_objs = []
            hd_objs = []
            for p in periods:
                for mem in scorable:
                    mon = hr_monitors_by_team.get(mem.team_id, head_hr)
                    head = leaders_by_team.get(mem.team_id, president)
                    if (p.pk, mem.pk) not in existing_hr_pairs:
                        p1 = Decimal(str(rng.randint(6, 10)))
                        p2 = Decimal(str(rng.randint(6, 10)))
                        hr_objs.append(
                            HRScore(period=p, member=mem, monitor=mon, total=p1 + p2, note="تقييم دوري", created_by=mon)
                        )
                        existing_hr_pairs.add((p.pk, mem.pk))
                    if head.pk != mem.pk and (p.pk, mem.pk) not in existing_hd_pairs:
                        q1 = Decimal(str(rng.randint(14, 25)))
                        q2 = Decimal(str(rng.randint(8, 15)))
                        hd_objs.append(
                            HeadScore(
                                period=p,
                                member=mem,
                                head=head,
                                total=q1 + q2,
                                status=HeadScore.Status.SUBMITTED if (p.status == ScoringPeriod.Status.CLOSED or rng.random() > 0.2) else HeadScore.Status.DRAFT,
                                submitted_at=now,
                                created_by=head,
                            )
                        )
                        existing_hd_pairs.add((p.pk, mem.pk))

            created_hrs = HRScore.objects.bulk_create(hr_objs, batch_size=300)
            created_hds = HeadScore.objects.bulk_create(hd_objs, batch_size=300)

            hr_items = []
            for s in created_hrs:
                half = (s.total / Decimal("2")).quantize(Decimal("0.01"))
                hr_items.append(HRScoreItem(hr_score=s, criterion=hr_c1, points=half, created_by=s.monitor))
                hr_items.append(HRScoreItem(hr_score=s, criterion=hr_c2, points=s.total - half, created_by=s.monitor))
            HRScoreItem.objects.bulk_create(hr_items, batch_size=400)

            hd_items = []
            for s in created_hds:
                q1 = min(Decimal("25.00"), s.total)
                q2 = s.total - q1
                hd_items.append(HeadScoreItem(head_score=s, criterion=hd_c1, points=q1, created_by=s.head))
                hd_items.append(HeadScoreItem(head_score=s, criterion=hd_c2, points=q2, created_by=s.head))
            HeadScoreItem.objects.bulk_create(hd_items, batch_size=400)

            # TaskScores
            existing_ts = set(TaskScore.objects.values_list("task_id", "member_id", "kind"))
            ts_objs = []
            for a in created_assigns[:500 * scale]:
                head = leaders_by_team.get(a.task.team_id, president)
                mon = hr_monitors_by_team.get(a.task.team_id, head_hr)
                for kind, evl in ((Criterion.Kind.HEAD, head), (Criterion.Kind.HR, mon)):
                    if (a.task_id, a.assignee_id, kind) not in existing_ts:
                        dl_p = Decimal(str(rng.randint(3, 5))) if kind == Criterion.Kind.HR else Decimal("0.00")
                        ql_p = Decimal(str(rng.randint(3, 5))) if kind == Criterion.Kind.HR else Decimal("0.00")
                        ts_pts = (dl_p + ql_p) if kind == Criterion.Kind.HR else Decimal(str(rng.randint(2, 6)))
                        ts_objs.append(
                            TaskScore(
                                task=a.task,
                                period=open_period,
                                member=a.assignee,
                                evaluator=evl,
                                kind=kind,
                                deadline_points=dl_p,
                                quality_points=ql_p,
                                points=ts_pts,
                                note="تقييم مهمة",
                                created_by=evl,
                            )
                        )
                        existing_ts.add((a.task_id, a.assignee_id, kind))
            TaskScore.objects.bulk_create(ts_objs, batch_size=300)

            # 7. Finance (12 MonthlyBudgets + 320 * scale Transactions)
            existing_months = set(MonthlyBudget.objects.values_list("month", flat=True))
            budgets = []
            for m_num in range(1, 13):
                m_dt = date(2026, m_num, 1)
                if m_dt not in existing_months:
                    budgets.append(
                        MonthlyBudget(
                            month=m_dt,
                            planned_budget=Decimal(str(rng.randint(8000, 30000))),
                            notes=f"ميزانية شهر {m_num}/2026",
                            created_by=president,
                        )
                    )
            MonthlyBudget.objects.bulk_create(budgets)

            tx_objs = []
            cats = [c for c, _ in Transaction.Category.choices]
            for idx in range(320 * scale):
                tx_type = Transaction.Type.IN if idx % 3 == 0 else Transaction.Type.OUT
                tx_objs.append(
                    Transaction(
                        type=tx_type,
                        amount=Decimal(str(rng.randint(150, 8500))),
                        reason=f"بند مالي تشغيلي #{idx + 1}",
                        category=rng.choice(cats),
                        event=rng.choice(created_events) if idx % 2 == 0 else None,
                        date=today - timedelta(days=rng.randint(0, 240)),
                        recorded_by=president,
                        is_void=(idx % 25 == 0),
                        void_reason="ملغاة تجريبياً" if idx % 25 == 0 else "",
                        created_by=president,
                    )
                )
            Transaction.objects.bulk_create(tx_objs, batch_size=300)

            # 8. Partners
            partners = []
            for idx in range(24 * scale):
                s_off = rng.randint(-150, 20)
                e_off = rng.randint(5, 180)
                partners.append(
                    Partner(
                        name=f"شريك مؤسسي #{idx + 1}",
                        description="شريك استراتيجي لدعم فعاليات وتدريبات الاتحاد.",
                        website=f"https://partner{idx + 1}.example.com",
                        start_date=today + timedelta(days=s_off),
                        end_date=today + timedelta(days=e_off),
                        contact_person=f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}",
                        phone=f"010{rng.randint(10000000, 99999999)}",
                        email=f"contact{idx + 1}@partner.example.com",
                        agreement_notes="بنود الاتفاقية والرعاية السنوية.",
                        is_archived=(idx % 12 == 0),
                        created_by=president,
                    )
                )
            Partner.objects.bulk_create(partners, batch_size=100)

            # 9. Announcements + Reads + Notifications
            anns = []
            for idx in range(80 * scale):
                anns.append(
                    Announcement(
                        title=f"تعميم وإعلان إداري رقم {idx + 1}",
                        body="نود تذكير جميع الأعضاء بمواعيد التسليم والالتزام بخطة العمل الخاصة بكل تيم.",
                        scope=Announcement.Scope.ALL if idx % 2 == 0 else Announcement.Scope.TEAMS,
                        priority=Announcement.Priority.IMPORTANT if idx % 4 == 0 else Announcement.Priority.NORMAL,
                        is_pinned=(idx < 2),
                        created_by=president,
                    )
                )
            created_anns = Announcement.objects.bulk_create(anns, batch_size=100)
            reads = []
            sample_readers = all_platform_users[:60]
            for a in created_anns:
                if a.scope == Announcement.Scope.TEAMS:
                    a.teams.set(rng.sample(team_list, k=rng.randint(1, 2)))
                for u in rng.sample(sample_readers, k=min(len(sample_readers), 25)):
                    reads.append(AnnouncementRead(announcement=a, user=u, created_by=u))
            AnnouncementRead.objects.bulk_create(reads, batch_size=400, ignore_conflicts=True)

            notifs = []
            for idx in range(1000 * scale):
                rec = rng.choice(all_platform_users)
                notifs.append(
                    Notification(
                        recipient=rec,
                        type=rng.choice([Notification.Type.TASK_ASSIGNED, Notification.Type.ANNOUNCEMENT, Notification.Type.TASK_COMMENT]),
                        title=f"تنبيه منصة #{idx + 1}",
                        body="إشعار لاختبار الأداء والبحث.",
                        is_read=(idx % 3 != 0),
                        created_by=president,
                    )
                )
            Notification.objects.bulk_create(notifs, batch_size=400)

            # 10. ChangeRequests + Bulk AuditLogs with realistic IPs
            crs = []
            for idx in range(40 * scale):
                st = rng.choice([ChangeRequest.Status.PENDING, ChangeRequest.Status.APPROVED, ChangeRequest.Status.REJECTED])
                t = rng.choice(created_tasks)
                crs.append(
                    ChangeRequest(
                        requested_by=vp,
                        action=ChangeRequest.Action.UPDATE,
                        target_model="tasks.Task",
                        target_object_id=t.pk,
                        payload={"priority": Task.Priority.HIGH},
                        reason=f"طلب تعديل أولوية المهمة #{idx + 1}" if idx % 3 != 0 else "",
                        status=st,
                        reviewed_by=president if st != ChangeRequest.Status.PENDING else None,
                        reviewed_at=now if st != ChangeRequest.Status.PENDING else None,
                        applied_at=now if st == ChangeRequest.Status.APPROVED else None,
                    )
                )
            ChangeRequest.objects.bulk_create(crs, batch_size=100)

            logs = []
            actions_pool = [
                AuditLog.Action.CREATE,
                AuditLog.Action.UPDATE,
                AuditLog.Action.APPROVE,
                AuditLog.Action.LOGIN,
                AuditLog.Action.EXPORT,
                AuditLog.Action.READ_SENSITIVE,
            ]
            models_pool = ["tasks.Task", "events.Event", "meetings.Meeting", "finance.Transaction", "accounts.User", "scoring.HRScore"]
            for idx in range(2500 * scale):
                act_user = rng.choice(all_platform_users)
                act = rng.choice(actions_pool)
                mdl = rng.choice(models_pool)
                logs.append(
                    AuditLog(
                        actor=act_user,
                        action=act,
                        model=mdl,
                        changes={"detail": f"عملية قياسية مسجلة #{idx + 1}"} if mdl != "scoring.HRScore" else {"status": "قراءة سكور"},
                        ip_address=rng.choice(SAMPLE_IPS),
                        user_agent="Mozilla/5.0 HeavyBenchmark/1.0",
                    )
                )
            AuditLog.objects.bulk_create(logs, batch_size=500)

        self.stdout.write(
            self.style.SUCCESS(
                f"seed_heavy completed (scale={scale})! Users={User.objects.count()}, Tasks={Task.objects.count()}, "
                f"Assignments={TaskAssignment.objects.count()}, Attendance={AttendanceRecord.objects.count()}, "
                f"Transactions={Transaction.objects.count()}, AuditLogs={AuditLog.objects.count()}."
            )
        )
