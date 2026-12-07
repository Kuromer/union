import { apiRequest, fetchAllPages } from "../api.js";
import { authState, can, isPresidentLike } from "../auth.js";
import { openHRAssignmentModal } from "../hrAssignModal.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, closeModal, esc, fmtDate, fmtDateTime, loadingBox, openModal, showToast, statCard, statusBadge } from "../ui.js";

const TEAM_ROLES = [
  ["MEMBER", "عضو (Member)"],
  ["VICE", "نائب رئيس التيم (Vice)"],
  ["CONSULTANT", "استشاري (Consultant)"],
  ["HEAD", "رئيس التيم (Head)"],
  ["HR_MONITOR", "مراقب HR"],
  ["HEAD_HR", "رئيس لجنة HR"],
];

export async function renderTeamDetailPage(container, params) {
  const teamId = params.id;
  const me = authState.user;
  const isVP = me?.role === "VICE_PRESIDENT";
  const canAssign =
    isPresidentLike(me) ||
    isVP ||
    me?.role === "HEAD_HR" ||
    (me?.role === "CONSULTANT" && String(me?.team) === String(teamId));
  const canManageHR =
    isPresidentLike(me) ||
    isVP ||
    me?.role === "HEAD_HR" ||
    can("hr.assign");

  let selectedPeriod = "";
  let details = null;
  let allUsers = [];
  let hrMonitorUsers = [];
  let hrAssignments = [];

  async function load() {
    container.innerHTML = loadingBox();
    try {
      const q = selectedPeriod ? `?scoring_period=${encodeURIComponent(selectedPeriod)}` : "";
      const [det, uRes, hrUsersRes, hrRes] = await Promise.all([
        apiRequest(`/teams/${teamId}/details${q}`),
        canAssign ? fetchAllPages("/users/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        canManageHR ? fetchAllPages("/users/?role=HR_MONITOR&is_active=true").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        canManageHR ? fetchAllPages("/hr-assignments/?is_active=true").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
      ]);
      details = det;
      allUsers = uRes.results || [];
      hrMonitorUsers = hrUsersRes.results || [];
      hrAssignments = hrRes.results || [];
      if (!selectedPeriod && det.scoring?.period_id) {
        selectedPeriod = det.scoring.period_id;
      }
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openAssignMemberModal() {
    const isHR = me?.role === "HEAD_HR";
    const isCons = me?.role === "CONSULTANT";
    const needsCR = isHR || isVP;
    const candidates = allUsers.filter((u) => {
      if (!u.is_active || u.role === "PRESIDENT" || String(u.id) === String(me?.id)) return false;
      if (isVP && u.role === "VICE_PRESIDENT") return false;
      if (isHR && ["VICE_PRESIDENT", "CONSULTANT"].includes(u.role)) return false;
      if (isCons && (String(u.team) !== String(me?.team) || ["VICE_PRESIDENT", "CONSULTANT", "HEAD_HR"].includes(u.role))) return false;
      return true;
    });
    const allowedRoles = TEAM_ROLES.filter(([val]) => {
      if (isHR && val === "CONSULTANT") return false;
      if (isCons && ["CONSULTANT", "HEAD_HR"].includes(val)) return false;
      return true;
    });

    openModal(
      needsCR ? `طلب ضم/نقل عضو إلى تيم ${details.team.code} (بموافقة الرئيس)` : `ضم عضو إلى تيم ${details.team.code}`,
      `
        <form id="td-assign-form" class="stack-md">
          <div id="td-assign-err"></div>
          <div class="alert alert-info">
            ${
              needsCR
                ? "سيتم إرسال طلب النقل وتغيير الدور إلى رئيس الاتحاد للموافقة قبل التنفيذ."
                : "سيتم نقل العضو لهذا التيم وتجريده من كل صلاحيات ومهام الدور السابق ليأخذ الدور الجديد فقط."
            }
          </div>
          <div class="field">
            <label class="label">اختر العضو من المنصة</label>
            <select class="select" name="user_id" required>
              <option value="">اختر مستخدماً...</option>
              ${candidates.map((u) => `<option value="${esc(u.id)}">${esc(u.full_name)} — (${esc(u.role_display)}${u.team_code ? ` / ${esc(u.team_code)}` : ""})</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label class="label">الدور داخل التيم</label>
            <select class="select" name="role" required>
              ${allowedRoles.map(([val, lbl]) => `<option value="${val}">${lbl}</option>`).join("")}
            </select>
          </div>
          ${needsCR ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب النقل أو تغيير الدور (يمكنك تركه فارغاً)..." /></div>` : ""}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="td-as-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${needsCR ? "إرسال الطلب للرئيس" : "تأكيد الضم"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#td-as-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#td-assign-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const reason = String(fd.get("reason") || "").trim();
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: "UPDATE",
                  target_model: "accounts.User",
                  target_object_id: fd.get("user_id"),
                  payload: { operation: "assign_team", team: teamId, role: fd.get("role") },
                  reason,
                }),
              });
              closeModal();
              showToast("تم إرسال طلب الضم/النقل إلى رئيس الاتحاد للموافقة قبل التنفيذ.", "info");
              await load();
              return;
            }
            const res = await apiRequest(`/teams/${teamId}/assign-member`, {
              method: "POST",
              body: JSON.stringify({
                user_id: fd.get("user_id"),
                role: fd.get("role"),
                ...(isHR ? { reason } : {}),
              }),
            });
            closeModal();
            showToast(res?.pending_approval ? res.detail : "تم نقل وتعيين العضو بنجاح.", res?.pending_approval ? "info" : "success");
            await load();
          } catch (err) {
            slot.querySelector("#td-assign-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function render() {
    const team = details.team;
    const members = details.members || [];
    const tasks = details.tasks || [];
    const meetings = details.meetings || [];
    const events = details.events || [];
    const scoring = details.scoring;
    const periods = details.scoring_periods || [];

    container.innerHTML = `
      <div class="stack-lg">
        <div class="row-between" style="flex-wrap:wrap;gap:10px">
          <button type="button" class="btn btn-ghost btn-sm" id="tmd-back">${icon("arrowRight", 15)} العودة للأعضاء والتيمات</button>
          ${canAssign ? `<button type="button" class="btn btn-primary btn-sm" id="tmd-assign-btn">${icon("plus", 15)} ${me?.role === "HEAD_HR" || isVP ? "طلب ضم/نقل عضو" : "إضافة عضو من المنصة"}</button>` : ""}
        </div>

        <div class="card">
          <div class="row-between" style="flex-wrap:wrap;gap:10px">
            <div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                ${badge(esc(team.code), "violet")}
                <h1 class="page-title">${esc(team.name)}</h1>
              </div>
              ${team.description ? `<p style="margin:8px 0 0;color:var(--text-secondary)">${esc(team.description)}</p>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px">
              <span>مراقب الـ HR: <strong>${details.hr_monitor ? esc(details.hr_monitor.full_name) : "غير معيّن"}</strong></span>
              ${canManageHR ? `<button type="button" class="btn btn-secondary btn-sm" id="tmd-hr-btn">${icon("edit", 14)} ${details.hr_monitor ? "تغيير مراقب HR" : "تعيين مراقب HR"}</button>` : ""}
            </div>
          </div>
        </div>

        <div class="grid-stats">
          ${statCard({ label: "أعضاء التيم", value: members.length, accent: "var(--brand)", iconHtml: icon("users", 18) })}
          ${statCard({ label: "المهام الجارية", value: tasks.length, accent: "var(--brand)", iconHtml: icon("tasks", 18) })}
          ${statCard({ label: "الاجتماعات", value: meetings.length, accent: "var(--tone-cyan)", iconHtml: icon("meetings", 18) })}
          ${statCard({ label: "نسبة الحضور هذا الشهر", value: `${details.attendance_rate_month ?? 0}%`, accent: "var(--tone-emerald)", rate: details.attendance_rate_month ?? 0 })}
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">أعضاء التيم (${members.length})</h2></div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>الاسم</th><th>الدور</th><th>المهام المفتوحة</th><th>الغيابات</th><th>بيانات التواصل / المواد</th></tr></thead>
              <tbody>
                ${members
                  .map(
                    (m) => `
                    <tr>
                      <td><strong>${esc(m.full_name)}</strong> ${m.is_frozen ? badge("مجمد", "amber") : ""}</td>
                      <td>${badge(esc(m.role_display || m.role), "violet")}</td>
                      <td>${esc(m.open_tasks_count ?? 0)}</td>
                      <td>${esc(m.unexcused_absences ?? 0)}</td>
                      <td style="font-size:12.5px">
                        ${
                          !("phone" in m) && !("email" in m)
                            ? `<span style="color:var(--text-muted)">محجوب للخصوصية</span>`
                            : `${m.email ? `<div>${esc(m.email)} ${m.phone ? `· ${esc(m.phone)}` : ""}</div>` : m.phone ? `<div>${esc(m.phone)}</div>` : `<span style="color:var(--text-muted)">لا يوجد رقم</span>`}`
                        }
                        ${(m.enrolled_courses || []).length ? `<div style="color:var(--text-muted)">المواد: ${esc(m.enrolled_courses.map((c) => c.name || c).join("، "))}</div>` : ""}
                      </td>
                    </tr>
                  `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        ${
          scoring
            ? `<div class="card">
                <div class="card-header">
                  <h2 class="card-title">ملخص سكور التيم</h2>
                  <select class="select" id="tmd-period-sel" style="max-width:200px">
                    ${periods.map((p) => `<option value="${esc(p.id)}" ${String(p.id) === String(scoring.period_id) ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
                  </select>
                </div>
                <div class="table-wrap">
                  <table class="table">
                    <thead><tr><th>العضو</th><th>تقييم الهيد</th><th>تقييم الـ HR</th><th>الإجمالي</th></tr></thead>
                    <tbody>
                      ${(scoring.members || [])
                        .map(
                          (r) => `
                          <tr>
                            <td><strong>${esc(r.member_name)}</strong></td>
                            <td>${esc((Number(r.head_score || 0) + Number(r.head_task_score || 0)).toFixed(1))}</td>
                            <td>${esc((Number(r.hr_score || 0) + Number(r.hr_task_score || 0)).toFixed(1))}</td>
                            <td><strong style="color:var(--brand)">${esc(r.total_score)}</strong></td>
                          </tr>
                        `
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>
              </div>`
            : ""
        }

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">مهام التيم (اضغط لفتح المهمة)</h2></div>
            ${
              tasks.length
                ? `<div class="stack-sm">
                    ${tasks
                      .map(
                        (t) => `
                        <a href="/tasks/${esc(t.id)}" data-link="/tasks/${esc(t.id)}" class="row-between" style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-subtle)">
                          <div><strong style="color:var(--text-main)">${esc(t.title)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(fmtDateTime(t.deadline))}</div></div>
                          ${statusBadge(t.overall_status)}
                        </a>
                      `
                      )
                      .join("")}
                  </div>`
                : `<div style="color:var(--text-muted);font-size:13px">لا توجد مهام نشطة.</div>`
            }
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">اجتماعات وفعاليات التيم</h2></div>
            ${
              meetings.length
                ? `<div class="stack-sm">
                    ${meetings
                      .map(
                        (m) => `
                        <a href="/meetings/${esc(m.id)}" data-link="/meetings/${esc(m.id)}" class="row-between" style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-subtle)">
                          <div><strong style="color:var(--text-main)">${esc(m.title)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(fmtDate(m.date))} · ${esc((m.start_time || "").slice(0, 5))}</div></div>
                          ${statusBadge(m.status)}
                        </a>
                      `
                      )
                      .join("")}
                  </div>`
                : `<div style="color:var(--text-muted);font-size:13px">لا توجد اجتماعات مسجلة.</div>`
            }
            ${
              events.length
                ? `<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
                    <strong style="font-size:13px">الفعاليات المشاركة:</strong>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${events.map((ev) => badge(esc(ev.title), "orchid")).join("")}</div>
                  </div>`
                : ""
            }
          </div>
        </div>
      </div>
    `;

    container.querySelector("#tmd-back")?.addEventListener("click", () => navigate("/users"));
    container.querySelector("#tmd-assign-btn")?.addEventListener("click", openAssignMemberModal);
    container.querySelector("#tmd-hr-btn")?.addEventListener("click", () => {
      const currentAssignment = hrAssignments.find((a) => a.is_active && String(a.monitored_team) === String(teamId)) || (
        details.hr_monitor
          ? { id: details.hr_monitor.assignment_id, hr_user: details.hr_monitor.user_id, monitored_team: teamId }
          : null
      );
      openHRAssignmentModal({
        hrUsers: hrMonitorUsers,
        teams: [team],
        hrAssignments,
        existing: currentAssignment,
        fixedTeamId: teamId,
        onSaved: load,
      });
    });
    container.querySelector("#tmd-period-sel")?.addEventListener("change", (e) => {
      selectedPeriod = e.target.value;
      load();
    });
    container.querySelectorAll("[data-link]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(el.getAttribute("data-link"));
      });
    });
  }

  await load();
}
