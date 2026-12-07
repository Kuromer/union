from datetime import date, time, timedelta
from decimal import Decimal
import json
from pathlib import Path
import secrets
import string
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone


def _gen_password(length: int = 14) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*"
    return "".join(secrets.choice(alphabet) for _ in range(length))


class Command(BaseCommand):
    help = "Populate realistic demo data for UNION-Project (DEBUG=True only)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--json-out",
            type=str,
            default="",
            help="Optional path to write generated demo credentials JSON (dev only).",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("أمر seed_demo ممنوع في بيئة الإنتاج (DEBUG=False).")

        from apps.accounts.models import HRAssignment, User
        from apps.accounts.services import freeze_user
        from apps.announcements.models import Announcement
        from apps.attendance.models import AttendanceRecord
        from apps.audit.models import ChangeRequest
        from apps.events.models import Event, EventChecklistItem, EventLogisticsItem
        from apps.finance.models import Transaction
        from apps.meetings.models import Meeting, Minutes
        from apps.partnerships.models import Partner, PartnerContractFile
        from apps.rbac.services import seed_default_rbac
        from apps.scoring.models import Criterion, HRScore, HRScoreItem, HeadScore, HeadScoreItem, ScoringPeriod
        from apps.tasks.models import Task, TaskAssignment, TaskComment, TaskStatusHistory, TaskSubmission
        from apps.teams.models import Team

        seed_default_rbac()

        # 1. Teams
        teams_spec = [
            ("PR", "العلاقات العامة", "فريق العلاقات العامة والتواصل الخارجي والشراكات"),
            ("HR", "الموارد البشرية", "فريق الموارد البشرية ومتابعة الأداء والحضور"),
            ("Dev", "التطوير التقني", "فريق البرمجة والأنظمة والأمن السيبراني"),
            ("OR", "التنظيم واللوجستيات", "فريق التنظيم والفعاليات والتجهيزات"),
        ]
        teams = {}
        for code, name, desc in teams_spec:
            team, _ = Team.objects.get_or_create(code=code, defaults={"name": name, "description": desc})
            teams[code] = team

        created_creds = []

        def ensure_user(username, email, full_name, role, team=None, is_staff=False):
            existing = User.objects.filter(username=username).first()
            if existing:
                return existing
            pwd = _gen_password()
            u = User(
                username=username,
                email=email,
                full_name=full_name,
                role=role,
                team=team,
                is_staff=is_staff,
                is_superuser=is_staff,
                must_change_password=False,
            )
            u.set_password(pwd)
            u.full_clean()
            u.save()
            created_creds.append({"username": username, "role": role, "team": team.code if team else "-", "password": pwd})
            return u

        president = ensure_user("president", "president@union.local", "أحمد المنصور (رئيس الاتحاد)", User.Role.PRESIDENT, None, is_staff=False)
        vp = ensure_user("vp", "vp@union.local", "سارة الشريف (نائب الرئيس)", User.Role.VICE_PRESIDENT, None)
        head_hr = ensure_user("head_hr", "head_hr@union.local", "ندى خالد (Head HR)", User.Role.HEAD_HR, teams["HR"])

        team_users = {code: {"members": []} for code in teams}
        for code, team in teams.items():
            team_users[code]["consultant"] = ensure_user(
                f"consultant_{code.lower()}", f"consultant_{code.lower()}@union.local", f"استشاري {code}", User.Role.CONSULTANT, team
            )
            if code != "HR":
                team_users[code]["head"] = ensure_user(
                    f"head_{code.lower()}", f"head_{code.lower()}@union.local", f"هيد {code}", User.Role.HEAD, team
                )
            else:
                team_users[code]["head"] = head_hr
            team_users[code]["vice"] = ensure_user(
                f"vice_{code.lower()}", f"vice_{code.lower()}@union.local", f"فايس {code}", User.Role.VICE, team
            )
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
            hr_mon = ensure_user(hr_uname, hr_email, hr_name, User.Role.HR_MONITOR, teams["HR"])
            team_users[code]["hr_monitor"] = hr_mon
            HRAssignment.objects.get_or_create(
                monitored_team=team,
                is_active=True,
                defaults={"hr_user": hr_mon, "created_by": president},
            )
            for idx in range(1, 4):
                m = ensure_user(
                    f"member_{code.lower()}_{idx}",
                    f"member_{code.lower()}_{idx}@union.local",
                    f"عضو {code} رقم {idx}",
                    User.Role.MEMBER,
                    team,
                )
                team_users[code]["members"].append(m)

        # 2. Event (CTF)
        now = timezone.now()
        ctf_event, _ = Event.objects.get_or_create(
            title="مسابقة الأمن السيبراني CTF 2026",
            defaults={
                "description": "فعالية كبرى للأمن السيبراني بمشاركة كافة التيمات.",
                "type": Event.Type.CTF,
                "start_datetime": now + timedelta(days=10),
                "end_datetime": now + timedelta(days=11),
                "location": "القاعة الرئيسية - كلية الهندسة",
                "status": Event.Status.CONFIRMED,
                "lead": team_users["Dev"]["head"],
                "budget_planned": Decimal("15000.00"),
                "created_by": president,
            },
        )
        ctf_event.responsible_teams.set([teams["Dev"], teams["OR"], teams["PR"]])

        if not ctf_event.checklist_items.exists():
            EventChecklistItem.objects.create(event=ctf_event, title="تجهيز تحديات الويب والتشفير", team=teams["Dev"], assigned_to=team_users["Dev"]["members"][0], is_done=True, done_by=team_users["Dev"]["head"], done_at=now, created_by=team_users["Dev"]["head"])
            EventChecklistItem.objects.create(event=ctf_event, title="حجز القاعة وتجهيز الصوتيات", team=teams["OR"], assigned_to=team_users["OR"]["members"][0], is_done=False, created_by=team_users["OR"]["head"])
            EventChecklistItem.objects.create(event=ctf_event, title="دعوة الرعاة وتغطية الحدث", team=teams["PR"], assigned_to=team_users["PR"]["members"][0], is_done=False, created_by=team_users["PR"]["head"])

        if not ctf_event.logistics_items.exists():
            EventLogisticsItem.objects.create(event=ctf_event, team=teams["Dev"], name="سيرفر سحابي للتحديات", quantity=2, estimated_cost=Decimal("2500.00"), actual_cost=Decimal("2400.00"), supplier="CloudHost", status=EventLogisticsItem.Status.READY, responsible=team_users["Dev"]["vice"], created_by=team_users["Dev"]["head"])
            EventLogisticsItem.objects.create(event=ctf_event, team=teams["OR"], name="بانرات ولافتات", quantity=6, estimated_cost=Decimal("1800.00"), supplier="PrintHub", status=EventLogisticsItem.Status.ORDERED, responsible=team_users["OR"]["vice"], created_by=team_users["OR"]["head"])

        # 3. Tasks (5 per team + 1 overdue)
        for code, team in teams.items():
            if Task.objects.filter(team=team).exists():
                continue
            head = team_users[code]["head"]
            members = team_users[code]["members"]
            specs = [
                (f"[{code}] خطة العمل الأسبوعية", Task.Priority.MEDIUM, now + timedelta(days=5), TaskAssignment.Status.NEW, members[0]),
                (f"[{code}] إعداد التقرير الفني", Task.Priority.HIGH, now + timedelta(days=3), TaskAssignment.Status.IN_PROGRESS, members[1]),
                (f"[{code}] تسليم التصميم الأولي", Task.Priority.HIGH, now + timedelta(days=2), TaskAssignment.Status.SUBMITTED, members[2]),
                (f"[{code}] مراجعة المتطلبات النهائية", Task.Priority.MEDIUM, now + timedelta(days=4), TaskAssignment.Status.RETURNED, members[0]),
                (f"[{code}] مهمة مكتملة ومعتمدة", Task.Priority.LOW, now + timedelta(days=7), TaskAssignment.Status.ACCEPTED, members[1]),
                (f"[{code}] مهمة متأخرة عن الموعد", Task.Priority.URGENT, now - timedelta(days=2), TaskAssignment.Status.IN_PROGRESS, members[2]),
            ]
            for title, prio, dl, st, assignee in specs:
                t = Task.objects.create(
                    title=title,
                    description=f"تفاصيل تنفيذ {title} ضمن خطة تيم {code}.",
                    team=team,
                    priority=prio,
                    deadline=dl,
                    event=ctf_event if code in {"Dev", "OR", "PR"} else None,
                    created_by=head,
                )
                a = TaskAssignment.objects.create(task=t, assignee=assignee, status=st, created_by=head)
                TaskStatusHistory.objects.create(assignment=a, from_status="", to_status=st, changed_by=head, created_by=head)
                if st in {TaskAssignment.Status.SUBMITTED, TaskAssignment.Status.RETURNED, TaskAssignment.Status.ACCEPTED}:
                    TaskSubmission.objects.create(
                        assignment=a, version=1, link="https://example.com/submission-demo", note="تم رفع العمل للمراجعة", is_late=False, created_by=assignee
                    )
                TaskComment.objects.create(task=t, author=head, body="يرجى الالتزام بالمواصفات المتفق عليها.", created_by=head)

        # 4. Meetings & Minutes + Attendance
        today = timezone.localdate()
        if not Meeting.objects.exists():
            m1 = Meeting.objects.create(
                title="اجتماع تيم Dev الأسبوعي", type=Meeting.Type.TEAM, team=teams["Dev"], event=ctf_event,
                date=today - timedelta(days=7), start_time=time(16, 0), end_time=time(17, 30),
                location="قاعة 3", status=Meeting.Status.HELD, created_by=team_users["Dev"]["hr_monitor"],
            )
            m1.invited.set(team_users["Dev"]["members"] + [team_users["Dev"]["head"], team_users["Dev"]["vice"]])
            Minutes.objects.create(
                meeting=m1, agenda=["مراجعة خطة CTF", "توزيع المهام"], discussion="تمت مناقشة خطة التحديات.",
                decisions=["إطلاق النسخة التجريبية يوم الخميس"], action_items=[{"task": "رفع السيرفر", "owner_name": "عضو Dev رقم 1", "due_date": str(today + timedelta(days=2))}],
                status=Minutes.Status.FINAL, written_by=team_users["Dev"]["hr_monitor"], finalized_at=now - timedelta(days=6), created_by=team_users["Dev"]["hr_monitor"],
            )

            m2 = Meeting.objects.create(
                title="اجتماع تيم PR للشراكات", type=Meeting.Type.TEAM, team=teams["PR"],
                date=today - timedelta(days=3), start_time=time(18, 0), end_time=time(19, 0),
                location="Google Meet", status=Meeting.Status.HELD, created_by=team_users["PR"]["hr_monitor"],
            )
            m2.invited.set(team_users["PR"]["members"] + [team_users["PR"]["head"]])
            Minutes.objects.create(
                meeting=m2, agenda=["متابعة الرعاة"], discussion="نقاش حول العقود الجديدة.",
                decisions=["التواصل مع 3 شركات جديدة"], status=Minutes.Status.DRAFT, written_by=team_users["PR"]["hr_monitor"], created_by=team_users["PR"]["hr_monitor"],
            )

            m3 = Meeting.objects.create(
                title="اجتماع الاتحاد العام", type=Meeting.Type.GENERAL, team=None, event=ctf_event,
                date=today + timedelta(days=4), start_time=time(15, 0), end_time=time(17, 0),
                location="المدرج الكبير", status=Meeting.Status.PLANNED, created_by=head_hr,
            )

            # Attendance records including 2-strike warning member and 3-strike frozen member
            dev_m1 = team_users["Dev"]["members"][0]
            dev_m2 = team_users["Dev"]["members"][1]
            dev_m3 = team_users["Dev"]["members"][2]
            AttendanceRecord.objects.create(user=dev_m1, meeting=m1, status=AttendanceRecord.Status.PRESENT, recorded_by=team_users["Dev"]["hr_monitor"], created_by=team_users["Dev"]["hr_monitor"])
            AttendanceRecord.objects.create(user=dev_m2, meeting=m1, status=AttendanceRecord.Status.ABSENT_UNEXCUSED, recorded_by=team_users["Dev"]["hr_monitor"], created_by=team_users["Dev"]["hr_monitor"])
            AttendanceRecord.objects.create(user=dev_m3, meeting=m1, status=AttendanceRecord.Status.ABSENT_UNEXCUSED, recorded_by=team_users["Dev"]["hr_monitor"], created_by=team_users["Dev"]["hr_monitor"])

            # Additional past sessions to trigger 2 strikes for dev_m2 and 3 strikes (freeze) for dev_m3
            past_ev1 = Event.objects.create(title="ورشة تأسيسية 1", type=Event.Type.WORKSHOP, start_datetime=now - timedelta(days=20), end_datetime=now - timedelta(days=20) + timedelta(hours=2), status=Event.Status.DONE, created_by=president)
            past_ev2 = Event.objects.create(title="ورشة تأسيسية 2", type=Event.Type.WORKSHOP, start_datetime=now - timedelta(days=12), end_datetime=now - timedelta(days=12) + timedelta(hours=2), status=Event.Status.DONE, created_by=president)
            AttendanceRecord.objects.create(user=dev_m2, event=past_ev1, status=AttendanceRecord.Status.ABSENT_UNEXCUSED, recorded_by=team_users["Dev"]["hr_monitor"], created_by=team_users["Dev"]["hr_monitor"])
            AttendanceRecord.objects.create(user=dev_m3, event=past_ev1, status=AttendanceRecord.Status.ABSENT_UNEXCUSED, recorded_by=team_users["Dev"]["hr_monitor"], created_by=team_users["Dev"]["hr_monitor"])
            AttendanceRecord.objects.create(user=dev_m3, event=past_ev2, status=AttendanceRecord.Status.ABSENT_UNEXCUSED, recorded_by=team_users["Dev"]["hr_monitor"], created_by=team_users["Dev"]["hr_monitor"])
            freeze_user(dev_m3, reason="تجاوز الحد المسموح للغياب بدون عذر (3 مرات)", by=None)

        # 5. Scoring
        closed_period, _ = ScoringPeriod.objects.get_or_create(
            name="أكتوبر 2026",
            defaults={"start_date": date(2026, 10, 1), "end_date": date(2026, 10, 31), "status": ScoringPeriod.Status.CLOSED, "closed_by": president, "closed_at": now - timedelta(days=15), "created_by": president},
        )
        open_period, _ = ScoringPeriod.objects.get_or_create(
            name="نوفمبر 2026",
            defaults={"start_date": date(2026, 11, 1), "end_date": date(2026, 11, 30), "status": ScoringPeriod.Status.OPEN, "created_by": president},
        )
        hr_c1, _ = Criterion.objects.get_or_create(name="الالتزام بالحضور", kind=Criterion.Kind.HR, defaults={"max_points": Decimal("30.00"), "created_by": president})
        hr_c2, _ = Criterion.objects.get_or_create(name="التعاون والسلوك", kind=Criterion.Kind.HR, defaults={"max_points": Decimal("30.00"), "created_by": president})
        hd_c1, _ = Criterion.objects.get_or_create(name="جودة تنفيذ المهام", kind=Criterion.Kind.HEAD, defaults={"max_points": Decimal("25.00"), "created_by": president})
        hd_c2, _ = Criterion.objects.get_or_create(name="الالتزام بالديدلاين", kind=Criterion.Kind.HEAD, defaults={"max_points": Decimal("15.00"), "created_by": president})

        for code, data in team_users.items():
            mon = data["hr_monitor"]
            head = data["head"]
            for idx, m in enumerate(data["members"]):
                if not HRScore.objects.filter(period=closed_period, member=m).exists():
                    hrs = HRScore.objects.create(period=closed_period, member=m, monitor=mon, total=Decimal("52.00") - idx * 3, note="أداء جيد", created_by=mon)
                    HRScoreItem.objects.create(hr_score=hrs, criterion=hr_c1, points=Decimal("27.00") - idx * 2, created_by=mon)
                    HRScoreItem.objects.create(hr_score=hrs, criterion=hr_c2, points=Decimal("25.00") - idx, created_by=mon)
                if head.role in {User.Role.HEAD, User.Role.CONSULTANT} and not HeadScore.objects.filter(period=closed_period, member=m).exists():
                    hds = HeadScore.objects.create(period=closed_period, member=m, head=head, total=Decimal("36.00") - idx * 2, status=HeadScore.Status.SUBMITTED, submitted_at=now - timedelta(days=16), created_by=head)
                    HeadScoreItem.objects.create(head_score=hds, criterion=hd_c1, points=Decimal("23.00") - idx, created_by=head)
                    HeadScoreItem.objects.create(head_score=hds, criterion=hd_c2, points=Decimal("13.00") - idx, created_by=head)

        # 6. Finance (10 transactions)
        if not Transaction.objects.exists():
            txs = [
                (Transaction.Type.IN, Decimal("12000.00"), "رعاية ذهبية من شركة TechCorp", Transaction.Category.SPONSORSHIP, ctf_event, today - timedelta(days=10)),
                (Transaction.Type.IN, Decimal("4500.00"), "رسوم تذاكر ورشة الأمن السيبراني", Transaction.Category.TICKETS, ctf_event, today - timedelta(days=8)),
                (Transaction.Type.IN, Decimal("6000.00"), "دعم ميزانية الاتحاد السنوية", Transaction.Category.OTHER, None, today - timedelta(days=20)),
                (Transaction.Type.OUT, Decimal("2400.00"), "حجز سيرفرات CTF", Transaction.Category.SUPPLIES, ctf_event, today - timedelta(days=6)),
                (Transaction.Type.OUT, Decimal("1800.00"), "طباعة بانرات ولافتات", Transaction.Category.PRINTING, ctf_event, today - timedelta(days=5)),
                (Transaction.Type.OUT, Decimal("3200.00"), "تجهيز القاعة والصوتيات", Transaction.Category.VENUE, ctf_event, today - timedelta(days=4)),
                (Transaction.Type.OUT, Decimal("950.00"), "أدوات مكتبية للتيمات", Transaction.Category.SUPPLIES, None, today - timedelta(days=3)),
                (Transaction.Type.OUT, Decimal("1200.00"), "بروشورات تعريفية", Transaction.Category.PRINTING, None, today - timedelta(days=2)),
                (Transaction.Type.IN, Decimal("2000.00"), "تبرع خريجي الاتحاد", Transaction.Category.SPONSORSHIP, None, today - timedelta(days=1)),
                (Transaction.Type.OUT, Decimal("700.00"), "ضيافة اجتماع القيادات", Transaction.Category.OTHER, None, today),
            ]
            for t_type, amount, reason, cat, ev, dt in txs:
                Transaction.objects.create(
                    type=t_type, amount=amount, reason=reason, category=cat, event=ev, date=dt, recorded_by=president, created_by=president
                )

        # 7. Partnerships (3 + dummy PDF contract)
        if not Partner.objects.exists():
            p1 = Partner.objects.create(
                name="شركة CyberShield", description="شريك تقني داعم لأنشطة الأمن السيبراني.", website="https://cybershield.example.com",
                start_date=today - timedelta(days=60), end_date=today + timedelta(days=20),
                contact_person="م. كريم عادل", phone="01001234567", email="kareem@cybershield.example.com",
                agreement_notes="توفير 2 سيرفر ودعم جوائز CTF.", created_by=president,
            )
            Partner.objects.create(
                name="أكاديمية FutureDev", description="شريك تدريبي لورش البرمجة.", website="https://futuredev.example.com",
                start_date=today + timedelta(days=15), end_date=today + timedelta(days=180),
                contact_person="د. ليلى حسن", phone="01119876543", email="laila@futuredev.example.com",
                agreement_notes="خصم 50% على الدورات التدريبية.", created_by=president,
            )
            Partner.objects.create(
                name="مطبعة DeltaPrint", description="شريك طباعة سابق للفعاليات.", website="https://deltaprint.example.com",
                start_date=today - timedelta(days=200), end_date=today - timedelta(days=10),
                contact_person="أ. طارق محمود", phone="01223344556", email="tarek@deltaprint.example.com",
                agreement_notes="انتهت مدة التعاقد السابقة.", created_by=president,
            )
            # Write dummy valid PDF file in protected uploads
            contracts_dir = Path(settings.PROTECTED_MEDIA_ROOT) / "contracts"
            contracts_dir.mkdir(parents=True, exist_ok=True)
            contract_rel = "contracts/demo_cybershield_contract.pdf"
            (Path(settings.PROTECTED_MEDIA_ROOT) / contract_rel).write_bytes(b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")
            PartnerContractFile.objects.create(
                partner=p1, file_path=contract_rel, original_name="cybershield_contract.pdf",
                title="العقد الرسمي - الصفحة 1", uploaded_by=president, created_by=president,
            )

        # 8. Announcements & sample VP ChangeRequest
        if not Announcement.objects.exists():
            Announcement.objects.create(
                title="انطلاق الاستعدادات لمسابقة CTF 2026",
                body="على جميع التيمات مراجعة مهامها والالتزام بمواعيد التسليم قبل الفعالية الكبرى.",
                scope=Announcement.Scope.ALL, priority=Announcement.Priority.IMPORTANT, is_pinned=True, created_by=president,
            )
            ann_dev = Announcement.objects.create(
                title="تحديث بيئة الاختبار لتيم Dev",
                body="يرجى تحديث مفاتيح الوصول ورفع التسليمات على المستودع الداخلي.",
                scope=Announcement.Scope.TEAMS, priority=Announcement.Priority.NORMAL, is_pinned=False, created_by=president,
            )
            ann_dev.teams.set([teams["Dev"]])

        if not ChangeRequest.objects.exists():
            ChangeRequest.objects.create(
                requested_by=vp, action=ChangeRequest.Action.UPDATE, target_model="events.Event",
                target_object_id=ctf_event.pk, payload={"budget_planned": "17500.00"},
                base_updated_at=ctf_event.updated_at, reason="زيادة ميزانية الجوائز لتغطية الفرق الإضافية.",
            )

        if created_creds:
            self.stdout.write(self.style.SUCCESS("\n=== Generated Demo Credentials (printed once) ==="))
            for c in created_creds:
                self.stdout.write(f"  {c['username']:20s} | {c['role']:15s} | Team: {c['team']:4s} | Password: {c['password']}")
            if options.get("json_out"):
                Path(options["json_out"]).write_text(json.dumps(created_creds, ensure_ascii=False, indent=2), encoding="utf-8")
        else:
            self.stdout.write(self.style.WARNING("Demo data already exists; skipped user creation."))
        self.stdout.write(self.style.SUCCESS("seed_demo completed successfully."))
