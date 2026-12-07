import { apiRequest } from "./api.js";
import { closeModal, esc, openModal, showToast } from "./ui.js";

/**
 * Shared modal to assign or reassign an HR Monitor user to a team.
 */
export function openHRAssignmentModal({
  hrUsers = [],
  teams = [],
  hrAssignments = [],
  existing = null,
  fixedTeamId = null,
  onSaved = null,
}) {
  const isEdit = Boolean(existing?.id);
  const activeHRUsers = hrUsers.filter((u) => u.is_active && u.role === "HR_MONITOR");
  const activeTeams = teams.filter((t) => t.is_active !== false);

  const activeByUser = new Map();
  const activeByTeam = new Map();
  for (const a of hrAssignments) {
    if (!a.is_active) continue;
    const prev = activeByUser.get(String(a.hr_user)) || [];
    prev.push(a);
    activeByUser.set(String(a.hr_user), prev);
    activeByTeam.set(String(a.monitored_team), a);
  }

  const targetTeamId = existing?.monitored_team || fixedTeamId || "";
  const fixedTeamObj = fixedTeamId ? activeTeams.find((t) => String(t.id) === String(fixedTeamId)) : null;
  const todayStr = new Date().toISOString().slice(0, 10);

  openModal(
    isEdit ? "تعديل تعيين مراقب الـ HR" : "تعيين مراقب HR لتيم",
    `
      <form id="hr-assign-form" class="stack-md">
        <div id="hr-assign-err"></div>
        ${
          !activeHRUsers.length
            ? `<div class="alert alert-warning">لا يوجد مستخدمون نشطون بدور «مراقب HR» حالياً. أضف مستخدماً أو عدّل دور عضو إلى «مراقب HR» أولاً من قائمة الأعضاء.</div>`
            : ""
        }
        <div class="field">
          <label class="label">مراقب الـ HR (العضو المسؤول)</label>
          <select class="select" name="hr_user" required>
            <option value="">اختر العضو...</option>
            ${activeHRUsers
              .map((u) => {
                const curList = activeByUser.get(String(u.id)) || [];
                const curText = curList.length
                  ? `يراقب حالياً: ${curList.map((x) => x.monitored_team_code).join("، ")}`
                  : "غير معيّن لتيم بعد";
                const selected = String(u.id) === String(existing?.hr_user || "") ? "selected" : "";
                return `<option value="${esc(u.id)}" ${selected}>${esc(u.full_name)}${u.username ? ` (@${esc(u.username)})` : ""} — ${esc(curText)}</option>`;
              })
              .join("")}
          </select>
        </div>
        <div class="field">
          <label class="label">التيم المراقَب</label>
          ${
            fixedTeamId && fixedTeamObj
              ? `<input type="hidden" name="monitored_team" value="${esc(fixedTeamId)}" />
                 <input class="input" value="${esc(fixedTeamObj.name)} (${esc(fixedTeamObj.code)})" disabled />`
              : `<select class="select" name="monitored_team" required>
                  <option value="">اختر التيم...</option>
                  ${activeTeams
                    .map((t) => {
                      const cur = activeByTeam.get(String(t.id));
                      const curText = cur ? `المراقب الحالي: ${cur.hr_user_name}` : "بدون مراقب حالياً";
                      const selected = String(t.id) === String(targetTeamId) ? "selected" : "";
                      return `<option value="${esc(t.id)}" ${selected}>${esc(t.name)} (${esc(t.code)}) — ${esc(curText)}</option>`;
                    })
                    .join("")}
                </select>`
          }
        </div>
        <div class="field">
          <label class="label">تاريخ البداية</label>
          <input class="input" type="date" name="start_date" required value="${esc(existing?.start_date || todayStr)}" />
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" name="replace_active" checked />
          <span>استبدال مراقب الـ HR الحالي لهذا التيم تلقائياً إن وجد</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" name="replace_hr_previous" checked />
          <span>نقل المراقب من أي تيم آخر يراقبه حالياً (كل HR مسؤول عن تيم واحد)</span>
        </label>
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div>
            ${
              isEdit && fixedTeamId
                ? `<button type="button" class="btn btn-danger btn-sm" id="hr-as-remove">إزالة المراقب من التيم</button>`
                : ""
            }
          </div>
          <div class="row" style="gap:8px">
            <button type="button" class="btn btn-secondary" id="hr-as-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary" ${!activeHRUsers.length ? "disabled" : ""}>${isEdit ? "حفظ التغيير" : "حفظ التعيين"}</button>
          </div>
        </div>
      </form>
    `,
    (slot) => {
      slot.querySelector("#hr-as-cancel")?.addEventListener("click", closeModal);
      slot.querySelector("#hr-as-remove")?.addEventListener("click", async () => {
        if (!window.confirm("إزالة تكليف مراقب الـ HR الحالي عن هذا التيم؟")) return;
        try {
          await apiRequest(`/hr-assignments/${existing.id}/`, { method: "DELETE" });
          closeModal();
          showToast("تمت إزالة تكليف مراقب الـ HR عن التيم.", "success");
          if (onSaved) await onSaved();
        } catch (err) {
          slot.querySelector("#hr-assign-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
        }
      });
      slot.querySelector("#hr-assign-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          hr_user: fd.get("hr_user"),
          monitored_team: fd.get("monitored_team"),
          start_date: fd.get("start_date"),
          is_active: true,
          replace_active: Boolean(slot.querySelector('input[name="replace_active"]')?.checked),
          replace_hr_previous: Boolean(slot.querySelector('input[name="replace_hr_previous"]')?.checked),
        };
        try {
          if (isEdit) {
            await apiRequest(`/hr-assignments/${existing.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
          } else {
            await apiRequest("/hr-assignments/", { method: "POST", body: JSON.stringify(payload) });
          }
          closeModal();
          showToast(isEdit ? "تم تحديث تعيين مراقب الـ HR بنجاح." : "تم تعيين مراقب الـ HR بنجاح.", "success");
          if (onSaved) await onSaved();
        } catch (err) {
          slot.querySelector("#hr-assign-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
        }
      });
    }
  );
}
