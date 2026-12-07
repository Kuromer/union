import { apiRequest } from "../api.js";
import { authState, can, isPresidentLike } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, closeModal, emptyState, esc, fmtDate, loadingBox, openModal, showToast, statusBadge } from "../ui.js";

export async function renderMeetingsPage(container) {
  const user = authState.user;
  const isVP = user?.role === "VICE_PRESIDENT";
  const canManage = can("meeting.create") || isVP;
  const canMultiTeamScope = isPresidentLike(user) || ["VICE_PRESIDENT", "HEAD_HR"].includes(user?.role);

  let scopeFilter = "all"; // all | union | team
  let teamFilter = "";
  let teams = [];
  let events = [];
  let meetings = [];

  container.innerHTML = loadingBox();
  try {
    const [tRes, eRes] = await Promise.all([
      apiRequest("/teams/").catch(() => ({ results: [] })),
      apiRequest("/events/").catch(() => ({ results: [] })),
    ]);
    teams = tRes.results || [];
    events = eRes.results || [];
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    return;
  }

  async function loadMeetings() {
    const params = new URLSearchParams();
    if (scopeFilter === "union") params.set("scope_filter", "union");
    if (scopeFilter === "team") {
      params.set("scope_filter", "team");
      if (teamFilter) params.set("team", teamFilter);
    }
    const res = await apiRequest(`/meetings/?${params.toString()}`);
    meetings = res.results || [];
    render();
  }

  function openMeetingModal(m = null) {
    const isEdit = Boolean(m);
    const isTeamOnlyRole = ["HEAD", "CONSULTANT", "HR_MONITOR"].includes(user?.role);
    const defaultType = m?.type || "TEAM";
    const defaultTeam = m?.team || user?.team || teams[0]?.id || "";

    openModal(
      isVP ? (isEdit ? "اقتراح تعديل اجتماع (يُرسل للرئيس)" : "اقتراح اجتماع جديد (يُرسل للرئيس)") : isEdit ? "تعديل الاجتماع" : "إضافة اجتماع جديد",
      `
        <form id="mt-modal-form" class="stack-md">
          <div id="mt-modal-err"></div>
          <div class="field"><label class="label">عنوان الاجتماع</label><input class="input" name="title" required value="${esc(m?.title || "")}" /></div>
          <div class="grid-2">
            <div class="field">
              <label class="label">نطاق الاجتماع</label>
              <select class="select" name="type" id="mt-type-sel" ${isTeamOnlyRole ? "disabled" : ""}>
                <option value="TEAM" ${defaultType === "TEAM" ? "selected" : ""}>اجتماع تيم</option>
                ${!isTeamOnlyRole ? `<option value="GENERAL" ${defaultType === "GENERAL" ? "selected" : ""}>اجتماع اتحاد عام</option>` : ""}
                ${!isTeamOnlyRole ? `<option value="EXEC" ${defaultType === "EXEC" ? "selected" : ""}>اجتماع قيادات</option>` : ""}
              </select>
            </div>
            <div class="field" id="mt-team-wrap">
              <label class="label">التيم</label>
              <select class="select" name="team" id="mt-team-sel" ${["HEAD", "CONSULTANT"].includes(user?.role) ? "disabled" : ""}>
                <option value="">اختر التيم...</option>
                ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(defaultTeam) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="grid-3">
            <div class="field"><label class="label">التاريخ</label><input class="input" type="date" name="date" required value="${esc(m?.date || "")}" /></div>
            <div class="field"><label class="label">من</label><input class="input" type="time" name="start_time" required value="${esc((m?.start_time || "").slice(0, 5))}" /></div>
            <div class="field"><label class="label">إلى</label><input class="input" type="time" name="end_time" value="${esc((m?.end_time || "").slice(0, 5))}" /></div>
          </div>
          <div class="grid-2">
            <div class="field"><label class="label">المكان / الرابط</label><input class="input" name="location" required value="${esc(m?.location || "")}" /></div>
            <div class="field">
              <label class="label">الحالة</label>
              <select class="select" name="status">
                <option value="PLANNED" ${m?.status === "PLANNED" ? "selected" : ""}>مجدول</option>
                <option value="HELD" ${m?.status === "HELD" ? "selected" : ""}>منعقد</option>
                <option value="CANCELLED" ${m?.status === "CANCELLED" ? "selected" : ""}>ملغي</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label class="label">الفعالية المرتبطة (اختياري)</label>
            <select class="select" name="event">
              <option value="">بدون فعالية</option>
              ${events.map((ev) => `<option value="${esc(ev.id)}" ${String(ev.id) === String(m?.event || "") ? "selected" : ""}>${esc(ev.title)}</option>`).join("")}
            </select>
          </div>
          ${isVP ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>` : ""}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="mt-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : isEdit ? "حفظ" : "إنشاء الاجتماع"}</button>
          </div>
        </form>
      `,
      (slot) => {
        const typeSel = slot.querySelector("#mt-type-sel");
        const teamWrap = slot.querySelector("#mt-team-wrap");
        const syncTeamVisibility = () => {
          teamWrap.style.display = typeSel.value === "TEAM" ? "flex" : "none";
        };
        syncTeamVisibility();
        typeSel?.addEventListener("change", syncTeamVisibility);
        slot.querySelector("#mt-cancel")?.addEventListener("click", closeModal);

        slot.querySelector("#mt-modal-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#mt-modal-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          const mType = isTeamOnlyRole ? "TEAM" : String(fd.get("type"));
          const teamVal = ["HEAD", "CONSULTANT"].includes(user?.role) ? user.team : fd.get("team");
          const payload = {
            title: String(fd.get("title") || "").trim(),
            type: mType,
            team: mType === "TEAM" ? teamVal || null : null,
            date: fd.get("date"),
            start_time: fd.get("start_time"),
            end_time: fd.get("end_time") || null,
            location: String(fd.get("location") || "").trim(),
            status: fd.get("status"),
            event: fd.get("event") || null,
          };
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: isEdit ? "UPDATE" : "CREATE",
                  target_model: "meetings.Meeting",
                  ...(isEdit ? { target_object_id: m.id } : {}),
                  payload,
                  reason: String(fd.get("reason") || "").trim(),
                }),
              });
              closeModal();
              showToast("تم إرسال طلب الاجتماع إلى رئيس الاتحاد.", "success");
              return;
            }
            if (isEdit) {
              await apiRequest(`/meetings/${m.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/meetings/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            showToast(isEdit ? "تم تحديث الاجتماع." : "تم إنشاء الاجتماع.", "success");
            await loadMeetings();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("meetings", 20)}</div>
            <div>
              <h1 class="page-title">الاجتماعات والمحاضر</h1>
              <div class="page-subtitle">اضغط على أي اجتماع لفتح صفحته الكاملة ومتابعة الحضور والأعذار والمحضر</div>
            </div>
          </div>
          ${canManage ? `<button type="button" class="btn btn-primary" id="btn-add-meeting">${icon("plus", 16)} ${isVP ? "اقتراح اجتماع للرئيس" : "اجتماع جديد"}</button>` : ""}
        </div>

        <div class="card">
          <div class="row" style="gap:12px;flex-wrap:wrap">
            <div class="tabs">
              <button type="button" class="tab ${scopeFilter === "all" ? "active" : ""}" data-scope="all">الكل</button>
              <button type="button" class="tab ${scopeFilter === "union" ? "active" : ""}" data-scope="union">اجتماعات الاتحاد</button>
              <button type="button" class="tab ${scopeFilter === "team" ? "active" : ""}" data-scope="team">اجتماعات التيمات</button>
            </div>
            ${
              scopeFilter === "team" && canMultiTeamScope
                ? `<select class="select" id="mt-filter-team" style="max-width:220px">
                    <option value="">كل التيمات</option>
                    ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(teamFilter) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
                  </select>`
                : ""
            }
          </div>
        </div>

        ${
          !meetings.length
            ? emptyState("لا توجد اجتماعات مسجلة", "أضف اجتماعاً أو غيّر فلتر النطاق", icon("meetings", 22))
            : `<div class="stack-md">
                ${meetings
                  .map(
                    (m) => `
                    <div class="card" style="padding:16px 20px">
                      <div class="row-between" style="flex-wrap:wrap;gap:10px">
                        <div style="min-width:0;flex:1">
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                            <a href="/meetings/${esc(m.id)}" data-link="/meetings/${esc(m.id)}" style="font-size:16px;font-weight:800;color:var(--text-main)">${esc(m.title)}</a>
                            ${statusBadge(m.status)}
                            ${m.team_code ? badge(esc(m.team_code), "cyan") : badge("الاتحاد", "violet")}
                            ${m.has_minutes ? badge(m.minutes_status === "FINAL" ? "محضر معتمد" : "مسودة محضر", m.minutes_status === "FINAL" ? "violet" : "amber") : ""}
                          </div>
                          <div style="display:flex;flex-wrap:wrap;gap:14px;margin-top:8px;font-size:12.5px;color:var(--text-muted)">
                            <span>التاريخ: <strong>${esc(fmtDate(m.date))}</strong></span>
                            <span>الوقت: <strong>${esc((m.start_time || "").slice(0, 5))}${m.end_time ? ` - ${esc(m.end_time.slice(0, 5))}` : ""}</strong></span>
                            <span>المكان: <strong>${esc(m.location || "—")}</strong></span>
                          </div>
                        </div>
                        <div class="row" style="gap:6px">
                          <a href="/meetings/${esc(m.id)}" data-link="/meetings/${esc(m.id)}" class="btn btn-secondary btn-sm">صفحة الاجتماع</a>
                          ${canManage ? `<button type="button" class="btn btn-ghost btn-sm btn-edit-mt" data-id="${esc(m.id)}">${icon("edit", 15)}</button>` : ""}
                        </div>
                      </div>
                    </div>
                  `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll("[data-link]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(el.getAttribute("data-link"));
      });
    });

    container.querySelector("#btn-add-meeting")?.addEventListener("click", () => openMeetingModal(null));
    container.querySelectorAll(".tab[data-scope]").forEach((tab) => {
      tab.addEventListener("click", () => {
        scopeFilter = tab.dataset.scope;
        if (scopeFilter !== "team") teamFilter = "";
        loadMeetings();
      });
    });
    container.querySelector("#mt-filter-team")?.addEventListener("change", (e) => {
      teamFilter = e.target.value;
      loadMeetings();
    });
    container.querySelectorAll(".btn-edit-mt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = meetings.find((x) => String(x.id) === String(btn.dataset.id));
        if (m) openMeetingModal(m);
      });
    });
  }

  await loadMeetings();
}
