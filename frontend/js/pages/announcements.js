import { apiRequest } from "../api.js";
import { can } from "../auth.js";
import { icon } from "../icons.js";
import { badge, closeModal, emptyState, esc, fmtDateTime, loadingBox, openModal } from "../ui.js";

export async function renderAnnouncementsPage(container) {
  const canCreate = can("announcement.create");
  let announcements = [];
  let teams = [];

  container.innerHTML = loadingBox();

  async function loadAll() {
    try {
      const [annRes, teamRes] = await Promise.all([
        apiRequest("/announcements/"),
        canCreate ? apiRequest("/teams/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
      ]);
      announcements = annRes.results || [];
      teams = teamRes.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openAnnouncementModal(ann = null) {
    const isEdit = Boolean(ann);
    const teamSet = new Set((ann?.teams || []).map(String));
    openModal(
      isEdit ? "تعديل الإعلان" : "نشر إعلان جديد",
      `
        <form id="ann-form" class="stack-md">
          <div id="ann-err"></div>
          <div class="field"><label class="label">العنوان</label><input class="input" name="title" required value="${esc(ann?.title || "")}" /></div>
          <div class="field"><label class="label">نص الإعلان</label><textarea class="textarea" name="body" rows="4" required>${esc(ann?.body || "")}</textarea></div>
          <div class="grid-2">
            <div class="field">
              <label class="label">النطاق</label>
              <select class="select" name="scope" id="ann-scope">
                <option value="ALL" ${ann?.scope === "ALL" ? "selected" : ""}>الاتحاد بالكامل</option>
                <option value="TEAMS" ${ann?.scope === "TEAMS" ? "selected" : ""}>تيمات محددة</option>
              </select>
            </div>
            <div class="field">
              <label class="label">الأهمية</label>
              <select class="select" name="priority">
                <option value="NORMAL" ${ann?.priority === "NORMAL" ? "selected" : ""}>عادي</option>
                <option value="IMPORTANT" ${ann?.priority === "IMPORTANT" ? "selected" : ""}>مهم</option>
              </select>
            </div>
          </div>
          <div class="field" id="ann-teams-wrap">
            <label class="label">التيمات المستهدفة</label>
            <div class="grid-3" style="padding:8px;border:1px solid var(--border);border-radius:10px">
              ${teams
                .map(
                  (t) => `<label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" name="teams" value="${esc(t.id)}" ${teamSet.has(String(t.id)) ? "checked" : ""} /><span>${esc(t.code)}</span></label>`
                )
                .join("")}
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
            <input type="checkbox" name="is_pinned" ${ann?.is_pinned ? "checked" : ""} />
            <span>تثبيت الإعلان في الأعلى</span>
          </label>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="ann-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isEdit ? "حفظ" : "نشر"}</button>
          </div>
        </form>
      `,
      (slot) => {
        const scSel = slot.querySelector("#ann-scope");
        const tw = slot.querySelector("#ann-teams-wrap");
        const sync = () => {
          tw.style.display = scSel.value === "TEAMS" ? "flex" : "none";
        };
        sync();
        scSel?.addEventListener("change", sync);
        slot.querySelector("#ann-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#ann-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = {
            title: String(fd.get("title") || "").trim(),
            body: String(fd.get("body") || "").trim(),
            scope: fd.get("scope"),
            priority: fd.get("priority"),
            is_pinned: slot.querySelector('input[name="is_pinned"]').checked,
            teams: fd.get("scope") === "TEAMS" ? Array.from(slot.querySelectorAll('input[name="teams"]:checked')).map((c) => c.value) : [],
          };
          try {
            if (isEdit) {
              await apiRequest(`/announcements/${ann.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/announcements/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            await loadAll();
          } catch (err) {
            slot.querySelector("#ann-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  async function openReadersModal(annId) {
    openModal("سجل الاطلاع التلقائي", loadingBox(), async (slot) => {
      try {
        const res = await apiRequest(`/announcements/${annId}/readers`);
        const readList = res.read || [];
        const unreadList = res.unread || [];
        slot.innerHTML = `
          <div class="grid-2">
            <div>
              <strong style="color:var(--tone-emerald)">اطّلعوا (${readList.length})</strong>
              <div class="stack-sm" style="margin-top:8px">
                ${readList.map((u) => `<div style="padding:8px;border-radius:8px;background:var(--bg-subtle);font-size:13px">${esc(u.full_name)}</div>`).join("") || `<span style="font-size:12.5px;color:var(--text-muted)">لا أحد بعد</span>`}
              </div>
            </div>
            <div>
              <strong style="color:var(--tone-amber)">لم يطّلعوا بعد (${unreadList.length})</strong>
              <div class="stack-sm" style="margin-top:8px">
                ${unreadList.map((u) => `<div style="padding:8px;border-radius:8px;background:var(--bg-subtle);font-size:13px">${esc(u.full_name)}</div>`).join("") || `<span style="font-size:12.5px;color:var(--text-muted)">الجميع اطّلعوا</span>`}
              </div>
            </div>
          </div>
        `;
      } catch (err) {
        slot.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      }
    });
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("megaphone", 20)}</div>
            <div>
              <h1 class="page-title">الإعلانات والتعميمات</h1>
              <div class="page-subtitle">يتم تسجيل المشاهدة تلقائياً فور فتح الإعلان</div>
            </div>
          </div>
          ${canCreate ? `<button type="button" class="btn btn-primary" id="btn-add-ann">${icon("plus", 16)} إعلان جديد</button>` : ""}
        </div>

        ${
          !announcements.length
            ? emptyState("لا توجد إعلانات حالياً", "", icon("megaphone", 22))
            : `<div class="stack-md">
                ${announcements
                  .map(
                    (a) => `
                    <article class="card">
                      <div class="row-between" style="align-items:flex-start;flex-wrap:wrap">
                        <div>
                          <div class="row" style="gap:8px;flex-wrap:wrap">
                            <strong style="font-size:16.5px">${esc(a.title)}</strong>
                            ${a.is_pinned ? badge("مثبت", "violet") : ""}
                            ${a.priority === "IMPORTANT" ? badge("مهم", "orange") : badge("عادي", "cyan")}
                            ${a.scope === "ALL" ? badge("الاتحاد كله", "blue") : badge("تيمات محددة", "orchid")}
                          </div>
                          <div style="font-size:12px;color:var(--text-muted);margin-top:4px">${esc(fmtDateTime(a.created_at))}</div>
                        </div>
                        ${
                          canCreate
                            ? `<div class="row" style="gap:6px">
                                <button type="button" class="btn btn-secondary btn-sm btn-readers" data-id="${esc(a.id)}">المشاهدون (${esc(a.read_count ?? 0)})</button>
                                <button type="button" class="btn btn-ghost btn-sm btn-edit-ann" data-id="${esc(a.id)}">${icon("edit", 14)}</button>
                                <button type="button" class="btn btn-ghost btn-sm btn-del-ann" data-id="${esc(a.id)}">${icon("trash", 14, "var(--tone-rose)")}</button>
                              </div>`
                            : ""
                        }
                      </div>
                      <p style="margin:12px 0 0;white-space:pre-line;color:var(--text-secondary)">${esc(a.body)}</p>
                    </article>
                  `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;

    container.querySelector("#btn-add-ann")?.addEventListener("click", () => openAnnouncementModal(null));
    container.querySelectorAll(".btn-readers").forEach((b) => {
      b.addEventListener("click", () => openReadersModal(b.dataset.id));
    });
    container.querySelectorAll(".btn-edit-ann").forEach((b) => {
      b.addEventListener("click", () => {
        const a = announcements.find((x) => String(x.id) === String(b.dataset.id));
        if (a) openAnnouncementModal(a);
      });
    });
    container.querySelectorAll(".btn-del-ann").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("حذف هذا الإعلان؟")) return;
        await apiRequest(`/announcements/${b.dataset.id}/`, { method: "DELETE" });
        await loadAll();
      });
    });
  }

  await loadAll();
}
