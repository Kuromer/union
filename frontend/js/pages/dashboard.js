import { apiRequest } from "../api.js";
import { authState } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, esc, fmtDate, fmtDateTime, progressBar, statCard, statusBadge } from "../ui.js";

const PALETTE = ["#5b46c4", "#0891b2", "#2563eb", "#7c5cd6", "#d97706", "#dc4a2d"];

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

  try {
    if (role === "PRESIDENT") {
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
      const [mine, ev, an] = await Promise.all([
        apiRequest("/tasks/mine"),
        apiRequest("/events/"),
        apiRequest("/announcements/"),
      ]);
      payload = { mine: mine || [], events: ev.results || [], anns: an.results || [] };
    }
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    return;
  }

  if (kind === "president" || kind === "vp") {
    const isPres = kind === "president";
    const statusDist = payload.tasks?.status_distribution || {};
    const statusEntries = Object.entries(statusDist);
    const maxTaskStat = Math.max(1, ...statusEntries.map(([, v]) => v));

    container.innerHTML = `
      <div class="page-stack">
        <div class="card page-header" style="padding:16px 20px">
          <div>
            <h2 style="margin:0;font-size:19px">${isPres ? "لوحة التحكم الشاملة — رئيس الاتحاد" : "لوحة المتابعة الشاملة — نائب الرئيس"}</h2>
            <span style="font-size:13px;color:var(--text-muted)">ملخص ونسب كافة قطاعات المنصة — اضغط على أي بطاقة أو صف للانتقال المباشر</span>
          </div>
          ${badge(isPres ? "تحكم كامل" : "قراءة ومراجعة + طلبات تعديل", isPres ? "violet" : "amber")}
        </div>

        <div class="section-heading"><span>مؤشرات الأداء والعمل اليومي</span></div>
        <div class="grid-3">
          ${statCard({
            to: "/tasks",
            label: "المهام وإنجازها",
            value: `${payload.tasks?.completion_rate ?? 0}%`,
            sub: `الإجمالي: ${payload.tasks?.total_tasks || 0} • متأخرة: ${payload.tasks?.overdue_count || 0} (${payload.tasks?.overdue_rate ?? 0}%)`,
            rate: payload.tasks?.completion_rate ?? 0,
            accent: "#5b46c4",
            iconHtml: icon("tasks", 20),
          })}
          ${statCard({
            to: "/users",
            label: "الأعضاء والتيمات",
            value: `${payload.users_teams?.active_users || 0} عضو`,
            sub: `التيمات: ${payload.users_teams?.active_teams || 0} • سليمة: ${payload.users_teams?.healthy_accounts_rate ?? 0}%`,
            rate: payload.users_teams?.healthy_accounts_rate ?? 0,
            accent: "#7c5cd6",
            iconHtml: icon("users", 20),
          })}
          ${statCard({
            to: "/scoring",
            label: "متوسط السكور العام",
            value: `${payload.team_performance?.overall_average ?? 0} نقطة`,
            sub: payload.team_performance?.best_team
              ? `الأعلى: ${payload.team_performance.best_team.team_code} (${payload.team_performance.best_team.average_total_score})`
              : payload.team_performance?.period_name || "لا توجد فترة",
            rate: payload.team_performance?.overall_average ?? 0,
            accent: "#0891b2",
            iconHtml: icon("award", 20),
          })}
          ${statCard({
            to: "/meetings",
            label: "الحضور الشهري العام",
            value: `${payload.attendance_summary?.overall_rate ?? 0}%`,
            sub: `حاضر: ${payload.attendance_summary?.present_count || 0} من ${payload.attendance_summary?.total_records || 0}`,
            rate: payload.attendance_summary?.overall_rate ?? 0,
            accent: "#2563eb",
            iconHtml: icon("meetings", 20),
          })}
          ${statCard({
            to: "/meetings",
            label: "الاجتماعات والمحاضر",
            value: `${payload.meetings_summary?.minutes_completion_rate ?? 0}%`,
            sub: `منعقدة: ${payload.meetings_summary?.held_count || 0} • مجدولة: ${payload.meetings_summary?.planned_count || 0}`,
            rate: payload.meetings_summary?.minutes_completion_rate ?? 0,
            accent: "#0891b2",
            iconHtml: icon("calendar", 20),
          })}
          ${statCard({
            to: "/events",
            label: "الفعاليات وتجهيزها",
            value: `${payload.events_summary?.checklist_completion_rate ?? 0}%`,
            sub: `إجمالي: ${payload.events_summary?.total_events || 0} • قادمة: ${payload.events_summary?.upcoming_count || 0}`,
            rate: payload.events_summary?.checklist_completion_rate ?? 0,
            accent: "#5b46c4",
            iconHtml: icon("events", 20),
          })}
        </div>

        <div class="section-heading"><span>المالية والشراكات والتواصل والحوكمة</span></div>
        <div class="grid-4">
          ${statCard({
            to: "/finance",
            label: "الرصيد المالي الكلي",
            value: `${Number(payload.finance?.total_balance || 0).toLocaleString()} ج.م`,
            sub: `معاملات: ${payload.finance?.transactions_count || 0} • نسبة المصروف: ${payload.finance?.expense_ratio ?? 0}%`,
            rate: Math.min(100, payload.finance?.expense_ratio ?? 0),
            accent: "#2563eb",
            iconHtml: icon("wallet", 20),
          })}
          ${statCard({
            to: "/partnerships",
            label: "الشراكات السارية",
            value: `${payload.partnerships_summary?.active_rate ?? 0}%`,
            sub: `سارية: ${payload.partnerships_summary?.active_count || 0}/${payload.partnerships_summary?.total_partners || 0}`,
            rate: payload.partnerships_summary?.active_rate ?? 0,
            accent: "#7c5cd6",
            iconHtml: icon("briefcase", 20),
          })}
          ${statCard({
            to: "/announcements",
            label: "الإعلانات ونسبة القراءة",
            value: `${payload.announcements_summary?.avg_read_rate ?? 0}%`,
            sub: `النشطة: ${payload.announcements_summary?.total_announcements || 0} • المثبتة: ${payload.announcements_summary?.pinned_count || 0}`,
            rate: payload.announcements_summary?.avg_read_rate ?? 0,
            accent: "#d97706",
            iconHtml: icon("megaphone", 20),
          })}
          ${
            isPres
              ? statCard({
                  to: "/change-requests",
                  label: "طلبات التعديل",
                  value: `${payload.change_requests?.pending_count || 0} معلق`,
                  sub: `المجموع: ${payload.change_requests?.total_count || 0} • نسبة القبول: ${payload.change_requests?.approval_rate ?? 0}%`,
                  rate: payload.change_requests?.approval_rate ?? 0,
                  accent: "#d97706",
                  iconHtml: icon("fileDiff", 20),
                })
              : statCard({
                  to: "/change-requests",
                  label: "طلباتي للتعديل",
                  value: `${payload.my_change_requests?.pending || 0} معلق`,
                  sub: `مقبول: ${payload.my_change_requests?.approved || 0} • مرفوض: ${payload.my_change_requests?.rejected || 0}`,
                  rate: payload.my_change_requests?.approval_rate ?? 0,
                  accent: "#d97706",
                  iconHtml: icon("fileDiff", 20),
                })
          }
          ${
            isPres
              ? statCard({
                  to: "/audit-logs",
                  label: "سجل العمليات والأمان",
                  value: `${payload.audit_summary?.total_logs || 0} سجل`,
                  sub: `فشل دخول (7 أيام): ${payload.audit_summary?.failed_logins_7d || 0} • مجمدون: ${payload.frozen_accounts?.length || 0}`,
                  accent: "#dc4a2d",
                  iconHtml: icon("shield", 20),
                })
              : ""
          }
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">توزيع حالات المهام</h3>
              <a href="/tasks" data-link="/tasks" class="btn btn-ghost btn-sm">إدارة المهام ${icon("arrowLeft", 13)}</a>
            </div>
            <div style="display:flex;flex-direction:column;gap:12px">
              ${statusEntries
                .map(([st, count], idx) => {
                  const pct = payload.tasks?.total_assignments ? Math.round((count / payload.tasks.total_assignments) * 100) : 0;
                  return `
                    <div class="clickable-row" data-link="/tasks" style="padding:6px 8px;border-radius:8px">
                      <div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:13px">
                        <span>${statusBadge(st)}</span>
                        <strong>${count} (${pct}%)</strong>
                      </div>
                      ${progressBar((count / maxTaskStat) * 100, PALETTE[idx % PALETTE.length])}
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">متوسط أداء التيمات (${esc(payload.team_performance?.period_name || "لا توجد فترة")})</h3>
              <a href="/scoring" data-link="/scoring" class="btn btn-ghost btn-sm">لوحة السكور ${icon("arrowLeft", 13)}</a>
            </div>
            ${
              (payload.team_performance?.teams || []).length === 0
                ? `<p style="color:var(--text-muted)">لا توجد بيانات تقييم بعد.</p>`
                : `<div style="display:flex;flex-direction:column;gap:10px">
                  ${payload.team_performance.teams
                    .map(
                      (t, idx) => `
                    <div class="clickable-row" data-link="${t.team_id ? `/teams/${t.team_id}` : "/scoring"}" style="padding:6px 8px;border-radius:8px">
                      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
                        <strong>تيم ${esc(t.team_code)}</strong>
                        <span>${t.average_total_score}% (${t.members_count} عضو)</span>
                      </div>
                      ${progressBar(t.average_total_score, PALETTE[idx % PALETTE.length])}
                    </div>
                  `
                    )
                    .join("")}
                </div>`
            }
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">نسبة الحضور الشهرية للتيمات</h3>
              <a href="/meetings" data-link="/meetings" class="btn btn-ghost btn-sm">الاجتماعات ${icon("arrowLeft", 13)}</a>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px">
              ${(payload.attendance_by_team || [])
                .map(
                  (a, idx) => `
                <div class="clickable-row" data-link="${a.team_id ? `/teams/${a.team_id}` : "/meetings"}" style="padding:6px 8px;border-radius:8px">
                  <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
                    <strong>تيم ${esc(a.team_code)}</strong>
                    <span>${a.rate}% (${a.present}/${a.total})</span>
                  </div>
                  ${progressBar(a.rate, PALETTE[(idx + 1) % PALETTE.length])}
                </div>
              `
                )
                .join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">الفعاليات القادمة وتجهيزها</h3>
              <a href="/events" data-link="/events" class="btn btn-ghost btn-sm">الفعاليات ${icon("arrowLeft", 13)}</a>
            </div>
            ${
              (payload.upcoming_events || []).length === 0
                ? `<p style="color:var(--text-muted)">لا توجد فعاليات قادمة حالياً.</p>`
                : `<div style="display:flex;flex-direction:column;gap:10px">
                  ${payload.upcoming_events
                    .map(
                      (ev) => `
                    <div class="clickable-row" data-link="/events" style="padding:8px;border-radius:8px;border:1px solid var(--border-color)">
                      <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                        <strong>${esc(ev.title)}</strong>
                        ${statusBadge(ev.status)}
                      </div>
                      <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">
                        ${fmtDate(ev.start_datetime)} • إنجاز التجهيز: ${ev.checklist_percentage}%
                      </div>
                      ${progressBar(ev.checklist_percentage, "#0891b2")}
                    </div>
                  `
                    )
                    .join("")}
                </div>`
            }
          </div>
        </div>
      </div>
    `;
    bindLinks(container);
    return;
  }

  if (kind === "head" || kind === "vice") {
    container.innerHTML = `
      <div class="page-stack">
        <div class="grid-4">
          ${statCard({ to: "/tasks", label: `مهام تيم ${payload.team_code}`, value: payload.tasks?.total_tasks || 0, sub: `متأخرة: ${payload.tasks?.overdue_count || 0}`, accent: "#5b46c4", iconHtml: icon("tasks", 20) })}
          ${statCard({ to: "/tasks", label: kind === "head" ? "بانتظار مراجعتي" : "تسليمات للمتابعة", value: kind === "head" ? payload.awaiting_review?.count || 0 : payload.new_submissions?.length || 0, accent: "#7c5cd6", iconHtml: icon("calendar", 20) })}
          ${kind === "head" ? statCard({ to: "/meetings", label: "نسبة حضور التيم", value: `${payload.attendance_rate || 0}%`, accent: "#0891b2", iconHtml: icon("users", 20) }) : ""}
          ${kind === "head" ? statCard({ to: "/scoring", label: "تقدم سكور الهيد", value: `${payload.head_scoring_progress?.scored_members || 0} / ${(payload.head_scoring_progress?.scored_members || 0) + (payload.head_scoring_progress?.unscored_members || 0)}`, sub: payload.head_scoring_progress?.period_name || "", accent: "#2563eb", iconHtml: icon("award", 20) }) : ""}
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 class="card-title">الديدلاينات القريبة (7 أيام)</h3></div>
            ${
              (payload.upcoming_deadlines || []).length === 0
                ? `<p style="color:var(--text-muted)">لا توجد مهام قريبة.</p>`
                : `<div class="table-wrap"><table><thead><tr><th>المهمة</th><th>الموعد</th></tr></thead><tbody>
                  ${payload.upcoming_deadlines
                    .map(
                      (t) => `<tr class="clickable-row" data-link="/tasks/${esc(t.id)}"><td><strong>${esc(t.title)}</strong></td><td>${fmtDate(t.deadline)}</td></tr>`
                    )
                    .join("")}
                </tbody></table></div>`
            }
          </div>
          ${
            kind === "head"
              ? `<div class="card"><div class="card-header"><h3 class="card-title">أحمال الأعضاء</h3></div>
                  <div class="table-wrap"><table><thead><tr><th>العضو</th><th>الدور</th><th>المهام المفتوحة</th></tr></thead><tbody>
                    ${(payload.member_workloads || [])
                      .map((m) => `<tr><td><strong>${esc(m.full_name)}</strong></td><td>${esc(m.role)}</td><td><strong style="color:var(--brand-violet)">${m.open_tasks}</strong></td></tr>`)
                      .join("")}
                  </tbody></table></div></div>`
              : ""
          }
        </div>
      </div>
    `;
    bindLinks(container);
    return;
  }

  if (kind === "hr") {
    container.innerHTML = `
      <div class="page-stack">
        <div class="grid-4">
          ${statCard({ to: "/meetings", label: "نسبة الحضور هذا الشهر", value: `${payload.attendance?.month_rate || 0}%`, sub: `سجلات: ${payload.attendance?.month_records || 0}`, accent: "#0891b2", iconHtml: icon("users", 20) })}
          ${statCard({ label: "تحذيرات الغياب", value: payload.absence_warnings?.length || 0, accent: "#d97706", iconHtml: icon("shield", 20) })}
          ${statCard({ label: "حسابات مجمدة", value: payload.frozen_members?.length || 0, accent: "#dc4a2d", iconHtml: icon("lock", 20) })}
          ${statCard({ to: "/scoring", label: "تقدم السكور (HR / Head)", value: `${payload.scoring_progress?.hr_scored_count || 0} / ${payload.scoring_progress?.head_submitted_count || 0}`, sub: `من ${payload.scoring_progress?.total_members || 0} عضو`, accent: "#5b46c4", iconHtml: icon("award", 20) })}
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 class="card-title">محاضر بانتظار الاعتماد</h3></div>
            ${
              (payload.draft_minutes || []).length === 0
                ? `<p style="color:var(--text-muted)">لا توجد محاضر معلقة.</p>`
                : `<ul>${payload.draft_minutes
                    .map(
                      (m) => `<li class="clickable-row" data-link="/meetings/${esc(m.meeting_id)}" style="margin-bottom:8px;padding:6px;border-radius:6px"><strong>${esc(m.meeting_title)}</strong> — ${esc(m.date)}</li>`
                    )
                    .join("")}</ul>`
            }
          </div>
          <div class="card">
            <div class="card-header"><h3 class="card-title">تحذيرات الغياب والمجمدون</h3></div>
            ${(payload.absence_warnings || []).map((w) => `<div class="alert alert-warning">تحذير (غيابان بدون عذر): <strong>${esc(w.full_name)}</strong> (${esc(w.team_code)})</div>`).join("")}
            ${(payload.frozen_members || []).map((f) => `<div class="alert alert-error">مجمد: <strong>${esc(f.full_name)}</strong> — ${esc(f.frozen_reason)}</div>`).join("")}
            ${!(payload.absence_warnings || []).length && !(payload.frozen_members || []).length ? `<p style="color:var(--text-muted)">لا توجد تحذيرات أو حسابات مجمدة.</p>` : ""}
          </div>
        </div>
      </div>
    `;
    bindLinks(container);
    return;
  }

  // Member Overview
  container.innerHTML = `
    <div class="page-stack">
      <div class="grid-3">
        ${statCard({ to: "/tasks", label: "مهامي المسندة", value: payload.mine?.length || 0, accent: "#5b46c4", iconHtml: icon("tasks", 20) })}
        ${statCard({ to: "/events", label: "الفعاليات المتاحة", value: payload.events?.length || 0, accent: "#0891b2", iconHtml: icon("events", 20) })}
        ${statCard({ to: "/announcements", label: "الإعلانات", value: payload.anns?.length || 0, accent: "#2563eb", iconHtml: icon("megaphone", 20) })}
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">مهامي الحالية</h3></div>
        ${
          (payload.mine || []).length === 0
            ? `<p style="color:var(--text-muted)">لا توجد مهام مسندة لك حالياً.</p>`
            : `<div class="table-wrap"><table><thead><tr><th>المهمة</th><th>الحالة</th><th>الموعد النهائي</th></tr></thead><tbody>
              ${payload.mine
                .map(
                  (a) => `<tr class="clickable-row" data-link="/tasks/${esc(a.task)}"><td><strong>${esc(a.task_title)}</strong></td><td>${statusBadge(a.status)}</td><td>${fmtDateTime(a.task_deadline)}</td></tr>`
                )
                .join("")}
            </tbody></table></div>`
        }
      </div>
    </div>
  `;
  bindLinks(container);
}
