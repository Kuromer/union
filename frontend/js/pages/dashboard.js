import { apiRequest } from "../api.js";
import { authState, isPresidentLike, isSuperuser } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, esc, fmtDate, fmtDateTime, loadingBox, progressBar, statCard, statusBadge } from "../ui.js";

function bindLinks(root) {
  root.querySelectorAll("[data-link]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.getAttribute("data-link"));
    });
  });
}

export async function renderDashboardPage(container) {
  const user = authState.user;
  const role = user?.role;
  let kind = "member";
  let payload = null;

  container.innerHTML = loadingBox("جاري تحميل لوحة التحكم...");

  try {
    if (isPresidentLike(user)) {
      kind = "president";
      payload = await apiRequest("/dashboards/president");
    } else if (role === "VICE_PRESIDENT") {
      kind = "vp";
      payload = await apiRequest("/dashboards/vice-president");
    } else if (role === "HEAD" || role === "CONSULTANT") {
      kind = "head";
      payload = await apiRequest("/dashboards/head");
    } else if (role === "VICE") {
      kind = "vice";
      payload = await apiRequest("/dashboards/vice");
    } else if (role === "HR_MONITOR" || role === "HEAD_HR") {
      kind = "hr";
      payload = await apiRequest("/dashboards/hr");
    } else {
      const [tasksRes, evRes, mtRes, anRes] = await Promise.all([
        apiRequest("/tasks/").catch(() => ({ results: [] })),
        apiRequest("/events/").catch(() => ({ results: [] })),
        apiRequest("/meetings/").catch(() => ({ results: [] })),
        apiRequest("/announcements/").catch(() => ({ results: [] })),
      ]);
      payload = {
        tasks: tasksRes.results || [],
        events: evRes.results || [],
        meetings: mtRes.results || [],
        anns: anRes.results || [],
      };
    }
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    return;
  }

  // ===================== PRESIDENT / VICE PRESIDENT =====================
  if (kind === "president" || kind === "vp") {
    const isPres = kind === "president";
    const isSuper = isSuperuser(user);
    const sp = payload.superuser_panel || null;
    const ut = payload.users_teams || {};
    const tk = payload.tasks || {};
    const tp = payload.team_performance || {};
    const teamsPerf = Array.isArray(tp.teams) ? tp.teams : [];
    const att = payload.attendance_summary || {};
    const attTeams = Array.isArray(payload.attendance) ? payload.attendance : [];
    const mt = payload.meetings_summary || {};
    const ev = payload.events_summary || {};
    const fin = payload.finance || {};
    const prt = payload.partnerships_summary || {};
    const ann = payload.announcements_summary || {};
    const cr = isPres ? payload.change_requests || {} : payload.my_change_requests || {};
    const crRate = cr.approval_rate ?? 0;

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("dashboard", 18)}</div>
            <div>
              <h1 class="page-title">${isSuper ? "لوحة تحكم الإدارة العليا (shiro)" : isPres ? "لوحة تحكم رئيس الاتحاد" : "لوحة تحكم نائب رئيس الاتحاد"}</h1>
              <div class="page-subtitle">${isSuper ? "صلاحيات Django Admin الكاملة بتنظيم المنصة وسجل شامل مع الـ IP — معزول عن سجل رئيس الاتحاد" : "ملخص الأداء والمؤشرات الحية لجميع قطاعات الاتحاد"}</div>
            </div>
          </div>
          ${isSuper ? badge("Superuser · صلاحيات شاملة", "violet") : !isPres ? badge("عرض شامل · المقترحات تُرفع للرئيس", "amber") : ""}
        </div>

        ${
          isSuper && sp
            ? `<div class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">أدوات الإدارة العليا (صلاحيات Django Admin)</h2>
                    <div class="page-subtitle">عناوين IP الفريدة آخر 7 أيام: ${esc(sp.unique_ips_7d ?? 0)} · قواعد الصلاحيات: ${esc(sp.rbac_rules_count ?? 0)} · تعيينات HR النشطة: ${esc(sp.hr_assignments_count ?? 0)}</div>
                  </div>
                  <div class="row" style="gap:8px;flex-wrap:wrap">
                    <a href="/rbac" data-link="/rbac" class="btn btn-secondary btn-sm">${icon("key", 14)} مصفوفة الصلاحيات</a>
                    <a href="/users" data-link="/users" class="btn btn-secondary btn-sm">${icon("users", 14)} الأعضاء وتعيينات HR</a>
                    <a href="/audit-logs" data-link="/audit-logs" class="btn btn-primary btn-sm">${icon("shield", 14)} سجل العمليات والـ IP</a>
                  </div>
                </div>
                ${
                  (sp.recent_logs_with_ip || []).length
                    ? `<div class="table-wrap" style="margin-top:10px">
                        <table class="table">
                          <thead><tr><th>المستخدم</th><th>العملية</th><th>القسم</th><th>عنوان الـ IP</th><th>الوقت</th></tr></thead>
                          <tbody>
                            ${sp.recent_logs_with_ip
                              .map(
                                (r) => `
                                <tr>
                                  <td><strong>${esc(r.actor_name)}</strong></td>
                                  <td>${badge(esc(r.action_label), "violet")}</td>
                                  <td><span style="font-size:12.5px;color:var(--text-muted)">${esc(r.model)}</span></td>
                                  <td><code style="font-size:12px">${esc(r.ip_address)}</code></td>
                                  <td style="font-size:12px;color:var(--text-muted)">${esc(fmtDateTime(r.created_at))}</td>
                                </tr>
                              `
                              )
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
                    : ""
                }
              </div>`
            : ""
        }

        <div class="grid-stats">
          ${statCard({
            label: "الأعضاء النشطون",
            value: ut.active_users ?? 0,
            sub: `${ut.active_teams ?? 0} تيمات نشطة · ${ut.frozen_users ?? 0} مجمد`,
            rate: ut.healthy_accounts_rate ?? 0,
            to: "/users",
          })}
          ${statCard({
            label: "إنجاز المهام",
            value: `${tk.completion_rate ?? 0}%`,
            sub: `منجز ${tk.accepted_assignments ?? 0} من ${tk.total_assignments ?? 0} · متأخرة ${tk.overdue_count ?? 0}`,
            rate: tk.completion_rate ?? 0,
            to: "/tasks",
          })}
          ${statCard({
            label: "الاجتماعات والمحاضر",
            value: mt.total_meetings ?? 0,
            sub: `منعقد ${mt.held_count ?? 0} · محاضر معتمدة ${mt.minutes_completion_rate ?? 0}%`,
            rate: mt.minutes_completion_rate ?? 0,
            to: "/meetings",
          })}
          ${statCard({
            label: "الحضور هذا الشهر",
            value: `${att.overall_rate ?? 0}%`,
            sub: `حاضر ${att.present_count ?? 0} من ${att.total_records ?? 0}`,
            rate: att.overall_rate ?? 0,
            to: "/meetings",
          })}
          ${statCard({
            label: "الفعاليات",
            value: ev.total_events ?? 0,
            sub: `منتهية ${ev.done_count ?? 0} · قادمة ${ev.upcoming_count ?? 0}`,
            rate: ev.checklist_completion_rate ?? 0,
            to: "/events",
          })}
          ${statCard({
            label: "الرصيد المالي الكلي",
            value: `${fin.total_balance ?? 0} ${fin.currency || "EGP"}`,
            sub: `وارد ${fin.total_in ?? 0} · منصرف ${fin.total_out ?? 0}`,
            to: "/finance",
          })}
          ${statCard({
            label: "الشراكات",
            value: prt.total_partners ?? 0,
            sub: `سارية ${prt.active_count ?? 0} · نسبة السريان ${prt.active_rate ?? 0}%`,
            rate: prt.active_rate ?? 0,
            to: "/partnerships",
          })}
          ${statCard({
            label: isPres ? "طلبات التعديل المعلقة" : "طلباتي المرسلة",
            value: isPres ? (cr.pending_count ?? 0) : (cr.total_count ?? 0),
            sub: `معدل الاعتماد ${crRate}%`,
            rate: crRate,
            to: isPres ? "/change-requests" : "",
          })}
          ${statCard({
            label: "الإعلانات النشطة",
            value: ann.total_announcements ?? 0,
            sub: `متوسط الاطلاع ${ann.avg_read_rate ?? 0}%`,
            rate: ann.avg_read_rate ?? 0,
            to: "/announcements",
          })}
          ${
            isPres
              ? statCard({
                  label: "سجل العمليات",
                  value: payload.audit_summary?.total_logs ?? 0,
                  sub: `دخول فاشل (7 أيام): ${payload.audit_summary?.failed_logins_7d ?? 0}`,
                  to: "/audit-logs",
                })
              : ""
          }
        </div>

        <div class="grid-asymmetric">
          <div class="stack-md">
            <div class="card">
              <div class="card-header">
                <div>
                  <h2 class="card-title">أداء التيمات حسب السكور (${esc(tp.period_name || "الشهر الحالي")})</h2>
                  <div style="font-size:12px;color:var(--text-muted)">المتوسط العام: ${esc(tp.overall_average ?? 0)}</div>
                </div>
                <a href="/scoring" data-link="/scoring" class="btn btn-secondary btn-sm">نظام السكور</a>
              </div>
              ${
                teamsPerf.length
                  ? `<div class="table-wrap">
                      <table class="table">
                        <thead><tr><th>التيم</th><th>الأعضاء</th><th>متوسط السكور</th><th>الحضور الشهري</th></tr></thead>
                        <tbody>
                          ${teamsPerf
                            .map((t) => {
                              const attRow = attTeams.find((a) => String(a.team_id) === String(t.team_id));
                              return `
                                <tr>
                                  <td><a href="/teams/${esc(t.team_id)}" data-link="/teams/${esc(t.team_id)}" style="font-weight:600;color:var(--brand)">${esc(t.team_code)}</a></td>
                                  <td>${esc(t.members_count)}</td>
                                  <td><strong>${esc(t.average_total_score)}</strong></td>
                                  <td>${attRow ? `${esc(attRow.attendance_rate)}%` : "—"}</td>
                                </tr>
                              `;
                            })
                            .join("")}
                        </tbody>
                      </table>
                    </div>`
                  : `<div style="color:var(--text-muted);font-size:13px">لا توجد تقييمات مسجلة في الفترة الحالية بعد.</div>`
              }
            </div>

            <div class="card">
              <div class="card-header">
                <h2 class="card-title">الفعاليات القادمة (${(payload.upcoming_events || []).length})</h2>
                <a href="/events" data-link="/events" style="font-size:12.5px;color:var(--brand)">عرض الكل</a>
              </div>
              <div class="stack-sm">
                ${(payload.upcoming_events || [])
                  .map(
                    (evItem) => `
                    <div class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <div>
                        <strong style="font-size:13.5px">${esc(evItem.title)}</strong>
                        <div style="font-size:12px;color:var(--text-muted)">${esc(fmtDateTime(evItem.start_datetime))} · تحضير ${esc(evItem.checklist_done)}/${esc(evItem.checklist_total)}</div>
                      </div>
                      ${statusBadge(evItem.status)}
                    </div>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد فعاليات قادمة.</div>`}
              </div>
            </div>
          </div>

          <div class="stack-md">
            <div class="card">
              <div class="card-header">
                <h2 class="card-title">${isPres ? "طلبات تنتظر الموافقة" : "أحدث طلباتي المرسلة"}</h2>
                ${isPres ? `<a href="/change-requests" data-link="/change-requests" style="font-size:12.5px;color:var(--brand)">فتح الطلبات</a>` : ""}
              </div>
              <div class="stack-sm">
                ${(cr.latest || [])
                  .map(
                    (item) => `
                    <div class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <div style="min-width:0">
                        <strong style="font-size:13px">${esc(item.action)} — ${esc(item.target_model)}</strong>
                        <div style="font-size:12px;color:var(--text-muted)">${esc(item.reason)}</div>
                      </div>
                      ${item.status ? statusBadge(item.status) : badge("معلق", "amber")}
                    </div>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد طلبات مسجلة.</div>`}
              </div>
            </div>

            ${
              isPres && (payload.frozen_accounts || []).length
                ? `<div class="card">
                    <div class="card-header"><h2 class="card-title">حسابات مجمدة (${payload.frozen_accounts.length})</h2></div>
                    <div class="stack-sm">
                      ${payload.frozen_accounts
                        .map(
                          (f) => `
                          <div class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                            <div><strong>${esc(f.full_name)}</strong> <span style="font-size:12px;color:var(--text-muted)">${esc(f.team_code || "")}</span><div style="font-size:12px;color:var(--text-muted)">${esc(f.frozen_reason)}</div></div>
                            ${badge("مجمد", "amber")}
                          </div>
                        `
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <div class="card">
              <div class="card-header">
                <h2 class="card-title">أحدث الإعلانات</h2>
                <a href="/announcements" data-link="/announcements" style="font-size:12.5px;color:var(--brand)">عرض الكل</a>
              </div>
              <div class="stack-sm">
                ${(payload.recent_announcements || [])
                  .map(
                    (a) => `
                    <div class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <strong style="font-size:13px">${esc(a.title)}</strong>
                      <span style="font-size:11.5px;color:var(--text-muted)">${esc(a.reads_count)} مشاهدة</span>
                    </div>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد إعلانات حالياً.</div>`}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    bindLinks(container);
    return;
  }

  // ===================== HEAD / CONSULTANT / VICE =====================
  if (kind === "head" || kind === "vice") {
    const tk = payload.tasks || {};
    const awaiting = payload.awaiting_review?.items || payload.new_submissions || [];
    const deadlines = payload.upcoming_deadlines || [];
    const workloads = payload.member_workloads || [];
    const scProg = payload.head_scoring_progress || {};
    const scTotal = (scProg.scored_members ?? 0) + (scProg.unscored_members ?? 0);
    const scRate = scTotal ? Math.round(((scProg.scored_members ?? 0) / scTotal) * 100) : 0;

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("dashboard", 18)}</div>
            <div>
              <h1 class="page-title">${kind === "head" ? "لوحة تحكم قيادة التيم" : "لوحة تحكم الفايس"} — ${esc(payload.team_code || "")}</h1>
              <div class="page-subtitle">${kind === "vice" ? "عرض كامل لبيانات ومؤشرات التيم (قراءة ومتابعة بدون تحكم)" : "متابعة تسليمات التيم، المواعيد القادمة، وتقدم التقييم"}</div>
            </div>
          </div>
        </div>

        <div class="grid-stats">
          ${statCard({
            label: "إنجاز مهام التيم",
            value: `${tk.completion_rate ?? 0}%`,
            sub: `منجز ${tk.accepted_assignments ?? 0} من ${tk.total_assignments ?? 0} · ${tk.total_tasks ?? 0} مهمة`,
            rate: tk.completion_rate ?? 0,
            to: "/tasks",
          })}
          ${statCard({
            label: "بانتظار المراجعة",
            value: payload.awaiting_review?.count ?? awaiting.length,
            sub: "تسليمات جديدة",
            to: "/tasks",
          })}
          ${statCard({
            label: "نسبة حضور الشهر",
            value: `${payload.attendance_rate ?? 0}%`,
            rate: payload.attendance_rate ?? 0,
            to: "/meetings",
          })}
          ${statCard({
            label: "تقدم تقييم الهيد",
            value: `${scProg.scored_members ?? 0}/${scTotal}`,
            sub: scProg.period_name || "الشهر الحالي",
            rate: scRate,
            to: "/scoring",
          })}
        </div>

        <div class="grid-asymmetric">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">أعباء أعضاء التيم</h2>
              <a href="${user?.team ? `/teams/${esc(user.team)}` : "/users"}" data-link="${user?.team ? `/teams/${esc(user.team)}` : "/users"}" style="font-size:12.5px;color:var(--brand)">تفاصيل التيم</a>
            </div>
            ${
              workloads.length
                ? `<div class="table-wrap">
                    <table class="table">
                      <thead><tr><th>العضو</th><th>الدور</th><th>المهام المفتوحة</th></tr></thead>
                      <tbody>
                        ${workloads.map((w) => `<tr><td><strong>${esc(w.full_name)}</strong></td><td>${badge(esc(w.role), "slate")}</td><td>${esc(w.open_tasks)}</td></tr>`).join("")}
                      </tbody>
                    </table>
                  </div>`
                : `<div style="color:var(--text-muted);font-size:13px">لا يوجد أعضاء مسجلون.</div>`
            }
          </div>

          <div class="stack-md">
            <div class="card">
              <div class="card-header"><h2 class="card-title">تسليمات بانتظار المراجعة</h2></div>
              <div class="stack-sm">
                ${awaiting
                  .map(
                    (it) => `
                    <a href="${it.task_id ? `/tasks/${esc(it.task_id)}` : "/tasks"}" data-link="${it.task_id ? `/tasks/${esc(it.task_id)}` : "/tasks"}" class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <div><strong style="font-size:13px">${esc(it.task_title)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(it.assignee_name)}</div></div>
                      ${badge("مراجعة", "cyan")}
                    </a>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد تسليمات معلقة.</div>`}
              </div>
            </div>

            <div class="card">
              <div class="card-header"><h2 class="card-title">مواعيد تسليم قادمة</h2></div>
              <div class="stack-sm">
                ${deadlines
                  .map(
                    (d) => `
                    <a href="/tasks/${esc(d.id)}" data-link="/tasks/${esc(d.id)}" class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <strong style="font-size:13px">${esc(d.title)}</strong>
                      <span style="font-size:12px;color:var(--text-muted)">${esc(fmtDateTime(d.deadline))}</span>
                    </a>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد مواعيد قريبة.</div>`}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    bindLinks(container);
    return;
  }

  // ===================== HR / HEAD HR =====================
  if (kind === "hr") {
    const att = payload.attendance || {};
    const sc = payload.scoring_progress || {};
    const scRate = sc.total_members ? Math.round(((sc.hr_scored_count ?? 0) / sc.total_members) * 100) : 0;
    const tpTeams = Array.isArray(payload.team_performance?.teams) ? payload.team_performance.teams : [];

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("dashboard", 18)}</div>
            <div>
              <h1 class="page-title">${role === "HEAD_HR" ? "لوحة تحكم Head HR" : "لوحة تحكم مراقب الـ HR"}</h1>
              <div class="page-subtitle">متابعة الحضور، المحاضر، التقييمات الشهرية، وتقارير الجودة</div>
            </div>
          </div>
          ${role === "HEAD_HR" ? `<a href="/scoring" data-link="/scoring" class="btn btn-primary btn-sm">${icon("upload", 14)} رفع تقرير HR الشهري</a>` : ""}
        </div>

        <div class="grid-stats">
          ${statCard({ label: "حضور الشهر", value: `${att.month_rate ?? 0}%`, sub: `إجمالي السجلات: ${att.month_records ?? 0}`, rate: att.month_rate ?? 0, to: "/meetings" })}
          ${statCard({ label: "حضور اليوم", value: `${att.today_rate ?? 0}%`, rate: att.today_rate ?? 0, to: "/meetings" })}
          ${statCard({ label: "تقدم تقييمات HR", value: `${sc.hr_scored_count ?? 0}/${sc.total_members ?? 0}`, sub: sc.period_name || "الشهر الحالي", rate: scRate, to: "/scoring" })}
          ${statCard({ label: "تحذيرات الغياب", value: (payload.absence_warnings || []).length, to: "/users" })}
          ${statCard({ label: "محاضر قيد الاعتماد", value: (payload.draft_minutes || []).length, to: "/meetings" })}
        </div>

        <div class="grid-asymmetric">
          <div class="stack-md">
            ${
              tpTeams.length
                ? `<div class="card">
                    <div class="card-header"><h2 class="card-title">ملخص سكور التيمات</h2></div>
                    <div class="table-wrap">
                      <table class="table">
                        <thead><tr><th>التيم</th><th>الأعضاء</th><th>متوسط السكور</th></tr></thead>
                        <tbody>
                          ${tpTeams.map((t) => `<tr><td><a href="/teams/${esc(t.team_id)}" data-link="/teams/${esc(t.team_id)}" style="font-weight:600;color:var(--brand)">${esc(t.team_code)}</a></td><td>${esc(t.members_count)}</td><td><strong>${esc(t.average_total_score)}</strong></td></tr>`).join("")}
                        </tbody>
                      </table>
                    </div>
                  </div>`
                : ""
            }
            <div class="card">
              <div class="card-header"><h2 class="card-title">محاضر بحاجة للاعتماد</h2></div>
              <div class="stack-sm">
                ${(payload.draft_minutes || [])
                  .map(
                    (m) => `
                    <a href="/meetings/${esc(m.meeting_id)}" data-link="/meetings/${esc(m.meeting_id)}" class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <strong>${esc(m.meeting_title)}</strong>
                      <span style="font-size:12px;color:var(--text-muted)">${esc(fmtDate(m.date))}</span>
                    </a>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">كل المحاضر معتمدة.</div>`}
              </div>
            </div>
          </div>

          <div class="stack-md">
            <div class="card">
              <div class="card-header"><h2 class="card-title">اجتماعات بدون كشف حضور</h2></div>
              <div class="stack-sm">
                ${(payload.meetings_without_attendance || [])
                  .map(
                    (m) => `
                    <a href="/meetings/${esc(m.id)}" data-link="/meetings/${esc(m.id)}" class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <strong>${esc(m.title)}</strong>
                      <span style="font-size:12px;color:var(--text-muted)">${esc(fmtDate(m.date))}</span>
                    </a>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">تم تسجيل حضور كافة الاجتماعات.</div>`}
              </div>
            </div>

            <div class="card">
              <div class="card-header"><h2 class="card-title">حسابات مجمدة</h2></div>
              <div class="stack-sm">
                ${(payload.frozen_members || [])
                  .map(
                    (f) => `
                    <div class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                      <div><strong>${esc(f.full_name)}</strong> ${f.team_code ? badge(esc(f.team_code), "cyan") : ""}<div style="font-size:12px;color:var(--text-muted)">${esc(f.frozen_reason)}</div></div>
                      ${badge("مجمد", "amber")}
                    </div>
                  `
                  )
                  .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد حسابات مجمدة.</div>`}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    bindLinks(container);
    return;
  }

  // ===================== MEMBER =====================
  const tasks = payload.tasks || [];
  const meetings = payload.meetings || [];
  const events = payload.events || [];
  const anns = payload.anns || [];

  container.innerHTML = `
    <div class="stack-lg">
      <div class="page-header">
        <div class="page-title-wrap">
          <div class="page-icon">${icon("dashboard", 18)}</div>
          <div>
            <h1 class="page-title">مرحباً، ${esc(user?.full_name)}</h1>
            <div class="page-subtitle">ملخص مهام واجتماعات وفعاليات ${user?.team_code ? `تيم ${esc(user.team_code)}` : "حسابك"}</div>
          </div>
        </div>
      </div>

      <div class="grid-stats">
        ${statCard({ label: "مهام التيم النشطة", value: tasks.length, to: "/tasks" })}
        ${statCard({ label: "اجتماعات التيم", value: meetings.length, to: "/meetings" })}
        ${statCard({ label: "فعاليات التيم", value: events.length, to: "/events" })}
        ${user?.team ? statCard({ label: "فريقي", value: user?.team_code || "التيم", sub: "عرض زملاء التيم", to: "/my-team" }) : ""}
      </div>

      <div class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">مهام التيم المطلوبة</h2>
            <a href="/tasks" data-link="/tasks" style="font-size:12.5px;color:var(--brand)">كل المهام</a>
          </div>
          <div class="stack-sm">
            ${tasks
              .slice(0, 6)
              .map(
                (t) => `
                <a href="/tasks/${esc(t.id)}" data-link="/tasks/${esc(t.id)}" class="row-between" style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                  <div><strong style="font-size:13.5px">${esc(t.title)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(fmtDateTime(t.deadline))}</div></div>
                  ${statusBadge(t.overall_status)}
                </a>
              `
              )
              .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد مهام نشطة حالياً.</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">أحدث الإعلانات</h2>
            <a href="/announcements" data-link="/announcements" style="font-size:12.5px;color:var(--brand)">عرض الكل</a>
          </div>
          <div class="stack-sm">
            ${anns
              .slice(0, 4)
              .map(
                (a) => `
                <div style="padding:9px 12px;border-radius:8px;background:var(--bg-subtle)">
                  <strong style="font-size:13.5px">${esc(a.title)}</strong>
                  <div style="font-size:12px;color:var(--text-muted);margin-top:2px">${esc((a.body || "").slice(0, 95))}</div>
                </div>
              `
              )
              .join("") || `<div style="color:var(--text-muted);font-size:13px">لا توجد إعلانات حالياً.</div>`}
          </div>
        </div>
      </div>
    </div>
  `;
  bindLinks(container);
}
