import { apiRequest } from "../api.js";
import { can } from "../auth.js";
import { icon } from "../icons.js";
import { badge, closeModal, emptyState, esc, fmtDateTime, loadingBox, openModal } from "../ui.js";

export async function renderAnnouncementsPage(container) {
  let items = [];
  let teams = [];
  let error = "";

  const load = async () => {
    container.innerHTML = loadingBox();
    try {
      const [aRes, tRes] = await Promise.all([apiRequest("/announcements/"), apiRequest("/teams/")]);
      items = aRes.results || [];
      teams = tRes.results || [];
      paint();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  };

  const openEditorModal = (existing = null) => {
    const selTeams = new Set(existing?.teams || []);
    let scope = existing?.scope || "ALL";
    openModal(
      existing ? "تعديل الإعلان" : "إنشاء إعلان رسمي",
      `
        <form id="ann-form">
          <div class="field"><label>العنوان</label><input class="input" id="ann-title" value="${esc(existing?.title || "")}" required /></div>
          <div class="field"><label>نص الإعلان</label><textarea class="textarea" id="ann-body" rows="4" required>${esc(existing?.body || "")}</textarea></div>
          <div class="grid-2">
            <div class="field">
              <label>النطاق</label>
              <select class="select" id="ann-scope">
                <option value="ALL" ${scope === "ALL" ? "selected" : ""}>كل الاتحاد</option>
                <option value="TEAMS" ${scope === "TEAMS" ? "selected" : ""}>تيمات محددة</option>
              </select>
            </div>
            <div class="field">
              <label>الأولوية</label>
              <select class="select" id="ann-priority">
                <option value="NORMAL" ${existing?.priority !== "IMPORTANT" ? "selected" : ""}>عادي</option>
                <option value="IMPORTANT" ${existing?.priority === "IMPORTANT" ? "selected" : ""}>مهم</option>
              </select>
            </div>
          </div>
          <div class="field" id="ann-teams-wrap" style="display:${scope === "TEAMS" ? "block" : "none"}">
            <label>التيمات المستهدفة</label>
            <div style="display:flex;gap:12px;flex-wrap:wrap">
              ${teams
                .map(
                  (t) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" class="ann-team-cb" value="${t.id}" ${selTeams.has(t.id) ? "checked" : ""} /> ${esc(t.code)}</label>`
                )
                .join("")}
            </div>
          </div>
          <div class="field">
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ann-pinned" ${existing?.is_pinned ? "checked" : ""} /> تثبيت الإعلان بالأعلى</label>
          </div>
          <button type="submit" class="btn btn-primary">${existing ? "حفظ التعديلات" : "نشر الإعلان"}</button>
        </form>
      `,
      (slot) => {
        slot.querySelector("#ann-scope")?.addEventListener("change", (e) => {
          slot.querySelector("#ann-teams-wrap").style.display = e.target.value === "TEAMS" ? "block" : "none";
        });
        slot.querySelector("#ann-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const sc = slot.querySelector("#ann-scope").value;
          const payload = {
            title: slot.querySelector("#ann-title").value.trim(),
            body: slot.querySelector("#ann-body").value.trim(),
            scope: sc,
            teams: sc === "TEAMS" ? [...slot.querySelectorAll(".ann-team-cb:checked")].map((c) => c.value) : [],
            priority: slot.querySelector("#ann-priority").value,
            is_pinned: slot.querySelector("#ann-pinned").checked,
          };
          if (existing) {
            await apiRequest(`/announcements/${existing.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
          } else {
            await apiRequest("/announcements/", { method: "POST", body: JSON.stringify(payload) });
          }
          closeModal();
          load();
        });
      }
    );
  };

  const openReadersModal = async (annId) => {
    openModal("حالة القراءة والاطلاع", `<div class="alert alert-info">جاري التحميل...</div>`);
    const info = await apiRequest(`/announcements/${annId}/readers/`);
    openModal(
      "حالة القراءة والاطلاع",
      `
        <div class="grid-2">
          <div>
            <h4>شاهدوا الإعلان (${info.read_count})</h4>
            ${(info.read || []).map((r) => `<div style="font-size:13px;margin-bottom:4px">• ${esc(r.full_name)} (${esc(r.team_code || "القيادة")})</div>`).join("") || `<span style="color:var(--text-muted);font-size:13px">لا يوجد بعد</span>`}
          </div>
          <div>
            <h4>لم يشاهدوا بعد (${info.unread_count})</h4>
            ${(info.unread || []).map((u) => `<div style="font-size:13px;margin-bottom:4px;color:var(--brand-orange)">• ${esc(u.full_name)} (${esc(u.team_code || "القيادة")})</div>`).join("") || `<span style="color:var(--text-muted);font-size:13px">الجميع شاهدوا الإعلان</span>`}
          </div>
        </div>
      `
    );
  };

  const paint = () => {
    container.innerHTML = `
      <div class="page-stack">
        <div class="card page-header">
          <div class="page-title-wrap">
            <div class="page-icon" style="color:var(--brand-amber)">${icon("megaphone", 20)}</div>
            <div>
              <h2 style="margin:0;font-size:20px">الإعلانات الرسمية</h2>
              <span style="font-size:13px;color:var(--text-muted)">التعاميم العامة والموجهة للتيمات (يُسجل الاطلاع تلقائياً فور فتح الإعلانات)</span>
            </div>
          </div>
          ${can("announcement.create") ? `<button type="button" class="btn btn-primary" id="new-ann-btn">${icon("plus", 16)} إعلان جديد</button>` : ""}
        </div>

        ${error ? `<div class="alert alert-error">${esc(error)}</div>` : ""}

        ${
          items.length === 0
            ? `<div class="card">${emptyState("لا توجد إعلانات حالياً", "", icon("megaphone", 22))}</div>`
            : `<div style="display:flex;flex-direction:column;gap:14px">
              ${items
                .map(
                  (a) => `
                <div class="card" style="border-right:4px solid ${a.priority === "IMPORTANT" ? "var(--brand-orange)" : "var(--brand-violet)"}">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
                    <div>
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                        <h3 style="margin:0;font-size:17px">${esc(a.title)}</h3>
                        ${a.is_pinned ? badge("مثبت", "violet") : ""}
                        ${a.priority === "IMPORTANT" ? badge("مهم", "orange") : ""}
                        ${badge(a.scope === "ALL" ? "عام للاتحاد" : `تيمات: ${(a.team_codes || []).join("، ")}`, "cyan")}
                      </div>
                      <div style="font-size:12px;color:var(--text-muted);margin-top:4px">بواسطة ${esc(a.created_by_name)} • ${fmtDateTime(a.created_at)}</div>
                    </div>
                    <div class="toolbar">
                      ${a.is_read_by_me ? badge("تم الاطلاع تلقائياً", "violet") : ""}
                      ${
                        can("announcement.create")
                          ? `
                        <button type="button" class="btn btn-secondary btn-sm" data-readers="${a.id}">المشاهدات (${a.read_count})</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-edit-ann="${a.id}" title="تعديل">${icon("edit", 14)}</button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-ann="${a.id}" title="حذف">${icon("trash", 14)}</button>
                      `
                          : ""
                      }
                    </div>
                  </div>
                  <p style="margin:12px 0 0;white-space:pre-wrap;font-size:14px">${esc(a.body)}</p>
                </div>
              `
                )
                .join("")}
            </div>`
        }
      </div>
    `;

    document.getElementById("new-ann-btn")?.addEventListener("click", () => openEditorModal(null));
    container.querySelectorAll("[data-readers]").forEach((b) => b.addEventListener("click", () => openReadersModal(b.getAttribute("data-readers"))));
    container.querySelectorAll("[data-edit-ann]").forEach((b) => {
      b.addEventListener("click", () => {
        const target = items.find((x) => x.id === b.getAttribute("data-edit-ann"));
        if (target) openEditorModal(target);
      });
    });
    container.querySelectorAll("[data-del-ann]").forEach((b) => {
      b.addEventListener("click", async () => {
        await apiRequest(`/announcements/${b.getAttribute("data-del-ann")}/`, { method: "DELETE" });
        load();
      });
    });
  };

  await load();
}
