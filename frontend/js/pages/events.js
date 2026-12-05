import { apiRequest } from "../api.js";
import { can } from "../auth.js";
import { icon } from "../icons.js";
import {
  badge,
  closeModal,
  emptyState,
  esc,
  fmtDateTime,
  loadingBox,
  openModal,
  statusBadge,
} from "../ui.js";

function toLocalInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export async function renderEventsPage(container) {
  const canWrite = can("event.write");
  const canFinance = can("finance.view");
  const canLogistics = can("event.logistics");
  const canChecklist = can("event.checklist");

  let events = [];
  let teams = [];
  let statusFilter = "";
  let search = "";

  container.innerHTML = loadingBox();
  try {
    const tRes = await apiRequest("/teams/").catch(() => ({ results: [] }));
    teams = tRes.results || [];
  } catch {
    teams = [];
  }

  async function loadEvents() {
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (search.trim()) params.set("search", search.trim());
    const res = await apiRequest(`/events/?${params.toString()}`);
    events = res.results || [];
    render();
  }

  function openEventFormModal(ev = null) {
    const isEdit = Boolean(ev);
    const respSet = new Set((ev?.responsible_teams || []).map(String));

    openModal(
      isEdit ? "تعديل الفعالية" : "إضافة فعالية جديدة",
      `
        <form id="ev-modal-form" class="stack-md">
          <div id="ev-modal-err"></div>
          <div class="field">
            <label class="label">اسم الفعالية</label>
            <input class="input" name="title" required value="${esc(ev?.title || "")}" placeholder="مثال: مؤتمر التقنية السنوي" />
          </div>
          <div class="grid-2">
            <div class="field">
              <label class="label">نوع الفعالية (كتابة حرة)</label>
              <input class="input" name="type" required value="${esc(ev?.type || "")}" placeholder="ورشة عمل، ندوة، مسابقة، معرض..." />
            </div>
            <div class="field">
              <label class="label">المكان</label>
              <input class="input" name="location" required value="${esc(ev?.location || "")}" placeholder="المدرج الرئيسي أو الحرم الجامعي" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label class="label">تاريخ ووقت البداية</label>
              <input class="input" type="datetime-local" name="start_datetime" required value="${esc(toLocalInputValue(ev?.start_datetime))}" />
            </div>
            <div class="field">
              <label class="label">تاريخ ووقت النهاية</label>
              <input class="input" type="datetime-local" name="end_datetime" required value="${esc(toLocalInputValue(ev?.end_datetime))}" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label class="label">الحالة</label>
              <select class="select" name="status">
                <option value="DRAFT" ${ev?.status === "DRAFT" ? "selected" : ""}>مسودة</option>
                <option value="PLANNING" ${ev?.status === "PLANNING" ? "selected" : ""}>قيد التخطيط</option>
                <option value="DONE" ${ev?.status === "DONE" ? "selected" : ""}>منتهية</option>
                <option value="CANCELLED" ${ev?.status === "CANCELLED" ? "selected" : ""}>ملغاة</option>
              </select>
            </div>
            ${
              canFinance
                ? `<div class="field">
                    <label class="label">الميزانية المخططة (جنيه)</label>
                    <input class="input" type="number" min="0" step="0.01" name="budget_planned" value="${esc(ev?.budget_planned ?? 0)}" />
                  </div>`
                : `<div></div>`
            }
          </div>
          <div class="field">
            <label class="label">التيمات المسؤولة</label>
            <div class="grid-3" style="padding:8px;border:1px solid var(--border);border-radius:10px;max-height:130px;overflow-y:auto">
              ${teams
                .map(
                  (t) => `
                  <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
                    <input type="checkbox" name="responsible_teams" value="${esc(t.id)}" ${respSet.has(String(t.id)) ? "checked" : ""} />
                    <span>${esc(t.code)}</span>
                  </label>
                `
                )
                .join("")}
            </div>
          </div>
          <div class="field">
            <label class="label">الوصف والأهداف</label>
            <textarea class="textarea" name="description" rows="3">${esc(ev?.description || "")}</textarea>
          </div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="ev-modal-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isEdit ? "حفظ التعديلات" : "إنشاء الفعالية"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#ev-modal-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#ev-modal-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#ev-modal-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          const payload = {
            title: String(fd.get("title") || "").trim(),
            type: String(fd.get("type") || "").trim(),
            location: String(fd.get("location") || "").trim(),
            start_datetime: new Date(String(fd.get("start_datetime"))).toISOString(),
            end_datetime: new Date(String(fd.get("end_datetime"))).toISOString(),
            status: fd.get("status"),
            description: String(fd.get("description") || "").trim(),
            responsible_teams: Array.from(slot.querySelectorAll('input[name="responsible_teams"]:checked')).map((c) => c.value),
          };
          if (canFinance && fd.get("budget_planned") !== null) {
            payload.budget_planned = Number(fd.get("budget_planned") || 0);
          }
          try {
            if (isEdit) {
              await apiRequest(`/events/${ev.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/events/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            await loadEvents();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  async function openEventWorkspaceModal(ev) {
    let tab = "checklist";
    let checklist = [];
    let logistics = [];

    async function fetchAndRender(slot) {
      slot.innerHTML = loadingBox();
      try {
        const [cl, lg] = await Promise.all([
          apiRequest(`/events/${ev.id}/checklist`).catch(() => ({ results: [] })),
          canLogistics ? apiRequest(`/events/${ev.id}/logistics`).catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        ]);
        checklist = cl.results || (Array.isArray(cl) ? cl : []);
        logistics = lg.results || (Array.isArray(lg) ? lg : []);
      } catch (err) {
        slot.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
        return;
      }

      const evTeams = ev.teams || [];
      slot.innerHTML = `
        <div class="stack-md">
          <div class="row-between" style="flex-wrap:wrap">
            <div class="tabs">
              <button type="button" class="tab ${tab === "checklist" ? "active" : ""}" data-tab="checklist">قائمة المهام التحضيرية (${checklist.length})</button>
              ${canLogistics ? `<button type="button" class="tab ${tab === "logistics" ? "active" : ""}" data-tab="logistics">اللوجستيات والتجهيزات (${logistics.length})</button>` : ""}
            </div>
          </div>

          ${
            tab === "checklist"
              ? `
                <div class="stack-sm">
                  ${
                    canChecklist && evTeams.length
                      ? `<form id="cl-add-form" class="row" style="gap:8px;flex-wrap:wrap">
                          <input class="input" name="title" required placeholder="إضافة بند تحضيري..." style="flex:1;min-width:180px" />
                          <select class="select" name="team" style="width:150px">
                            ${evTeams.map((t) => `<option value="${esc(t.id)}">${esc(t.code)}</option>`).join("")}
                          </select>
                          <button type="submit" class="btn btn-primary btn-sm">إضافة</button>
                        </form>`
                      : ""
                  }
                  ${
                    checklist.length
                      ? checklist
                          .map(
                            (c) => `
                            <div class="row-between" style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-subtle)">
                              <label style="display:flex;align-items:center;gap:9px;cursor:pointer;flex:1">
                                <input type="checkbox" class="cl-toggle" data-id="${esc(c.id)}" ${c.is_done ? "checked" : ""} ${canChecklist ? "" : "disabled"} />
                                <span style="${c.is_done ? "text-decoration:line-through;color:var(--text-muted)" : "font-weight:600"}">${esc(c.title)}</span>
                                ${badge(esc(c.team_code), "cyan")}
                              </label>
                              ${canChecklist ? `<button type="button" class="btn btn-ghost btn-sm cl-del" data-id="${esc(c.id)}">${icon("trash", 14, "var(--brand-orange)")}</button>` : ""}
                            </div>
                          `
                          )
                          .join("")
                      : `<div style="color:var(--text-muted);font-size:13px">لا توجد بنود تحضيرية بعد.</div>`
                  }
                </div>
              `
              : `
                <div class="stack-sm">
                  <form id="lg-add-form" class="grid-3" style="gap:8px;align-items:end">
                    <div class="field"><label class="label">الصنف / التجهيز</label><input class="input" name="name" required /></div>
                    <div class="field"><label class="label">الكمية</label><input class="input" type="number" min="1" name="quantity" value="1" required /></div>
                    <div class="field"><label class="label">التكلفة المقدرة</label><input class="input" type="number" min="0" step="0.01" name="estimated_cost" value="0" /></div>
                    <div class="field"><label class="label">المورد</label><input class="input" name="supplier" /></div>
                    <div class="field">
                      <label class="label">التيم</label>
                      <select class="select" name="team">
                        ${evTeams.map((t) => `<option value="${esc(t.id)}">${esc(t.code)}</option>`).join("")}
                      </select>
                    </div>
                    <button type="submit" class="btn btn-primary btn-sm">إضافة بند لوجستي</button>
                  </form>
                  <div class="table-wrap">
                    <table class="table">
                      <thead><tr><th>الصنف</th><th>التيم</th><th>الكمية</th><th>التكلفة المقدرة</th><th>الحالة</th><th></th></tr></thead>
                      <tbody>
                        ${
                          logistics.length
                            ? logistics
                                .map(
                                  (l) => `
                                  <tr>
                                    <td><strong>${esc(l.name)}</strong>${l.supplier ? `<div style="font-size:11.5px;color:var(--text-muted)">${esc(l.supplier)}</div>` : ""}</td>
                                    <td>${badge(esc(l.team_code || "عام"), "cyan")}</td>
                                    <td>${esc(l.quantity)}</td>
                                    <td>${esc(l.estimated_cost)}</td>
                                    <td>${statusBadge(l.status)}</td>
                                    <td><button type="button" class="btn btn-ghost btn-sm lg-del" data-id="${esc(l.id)}">${icon("trash", 14, "var(--brand-orange)")}</button></td>
                                  </tr>
                                `
                                )
                                .join("")
                            : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">لا توجد تجهيزات مسجلة.</td></tr>`
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              `
          }
        </div>
      `;

      slot.querySelectorAll(".tab[data-tab]").forEach((tEl) => {
        tEl.addEventListener("click", () => {
          tab = tEl.dataset.tab;
          fetchAndRender(slot);
        });
      });

      slot.querySelector("#cl-add-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await apiRequest(`/events/${ev.id}/checklist`, {
            method: "POST",
            body: JSON.stringify({ title: String(fd.get("title") || "").trim(), team: fd.get("team") }),
          });
          await fetchAndRender(slot);
        } catch (err) {
          window.alert(err.message);
        }
      });

      slot.querySelectorAll(".cl-toggle").forEach((cb) => {
        cb.addEventListener("change", async () => {
          try {
            await apiRequest(`/events/${ev.id}/checklist/${cb.dataset.id}`, {
              method: "PATCH",
              body: JSON.stringify({ is_done: cb.checked }),
            });
            await fetchAndRender(slot);
          } catch (err) {
            window.alert(err.message);
          }
        });
      });

      slot.querySelectorAll(".cl-del").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiRequest(`/events/${ev.id}/checklist/${btn.dataset.id}`, { method: "DELETE" });
            await fetchAndRender(slot);
          } catch (err) {
            window.alert(err.message);
          }
        });
      });

      slot.querySelector("#lg-add-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await apiRequest(`/events/${ev.id}/logistics`, {
            method: "POST",
            body: JSON.stringify({
              name: String(fd.get("name") || "").trim(),
              quantity: Number(fd.get("quantity") || 1),
              estimated_cost: Number(fd.get("estimated_cost") || 0),
              supplier: String(fd.get("supplier") || "").trim(),
              team: fd.get("team") || null,
            }),
          });
          await fetchAndRender(slot);
        } catch (err) {
          window.alert(err.message);
        }
      });

      slot.querySelectorAll(".lg-del").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiRequest(`/events/${ev.id}/logistics/${btn.dataset.id}`, { method: "DELETE" });
            await fetchAndRender(slot);
          } catch (err) {
            window.alert(err.message);
          }
        });
      });
    }

    openModal(`تجهيزات وبنود الفعالية: ${ev.title}`, "", (slot) => {
      fetchAndRender(slot);
    });
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon" style="background:rgba(124,92,214,0.12);color:var(--brand-orchid)">${icon("events", 20)}</div>
            <div>
              <h1 class="page-title">الفعاليات والأحداث</h1>
              <div class="page-subtitle">تنظيم فعاليات الاتحاد والتيمات، اللوجستيات، وقوائم التحضير</div>
            </div>
          </div>
          ${canWrite ? `<button type="button" class="btn btn-primary" id="btn-add-ev">${icon("plus", 16)} فعالية جديدة</button>` : ""}
        </div>

        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <input class="input" id="ev-search" placeholder="ابحث باسم الفعالية..." value="${esc(search)}" style="max-width:250px" />
            <select class="select" id="ev-status-filter" style="max-width:190px">
              <option value="">كل الحالات</option>
              <option value="DRAFT" ${statusFilter === "DRAFT" ? "selected" : ""}>مسودة</option>
              <option value="PLANNING" ${statusFilter === "PLANNING" ? "selected" : ""}>قيد التخطيط</option>
              <option value="DONE" ${statusFilter === "DONE" ? "selected" : ""}>منتهية</option>
              <option value="CANCELLED" ${statusFilter === "CANCELLED" ? "selected" : ""}>ملغاة</option>
            </select>
          </div>
        </div>

        ${
          !events.length
            ? emptyState("لا توجد فعاليات مسجلة", "أضف فعالية جديدة أو غيّر فلاتر البحث", icon("events", 22))
            : `<div class="grid-2">
                ${events
                  .map(
                    (ev) => `
                    <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
                      <div>
                        <div class="row-between" style="align-items:flex-start">
                          <div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                              <strong style="font-size:16px">${esc(ev.title)}</strong>
                              ${statusBadge(ev.status)}
                              ${badge(esc(ev.type || "عام"), "orchid")}
                            </div>
                          </div>
                          ${canWrite ? `<button type="button" class="btn btn-ghost btn-sm btn-edit-ev" data-id="${esc(ev.id)}">${icon("edit", 15)}</button>` : ""}
                        </div>
                        ${ev.description ? `<p style="margin:8px 0 0;font-size:13px;color:var(--text-secondary)">${esc(ev.description)}</p>` : ""}
                        <div style="font-size:12.5px;color:var(--text-muted);margin-top:10px;display:flex;flex-direction:column;gap:4px">
                          <span>من: <strong style="color:var(--text-main)">${esc(fmtDateTime(ev.start_datetime))}</strong> إلى <strong style="color:var(--text-main)">${esc(fmtDateTime(ev.end_datetime))}</strong></span>
                          <span>المكان: <strong style="color:var(--text-main)">${esc(ev.location)}</strong></span>
                          ${canFinance ? `<span>الميزانية المخططة: <strong style="color:var(--brand-violet)">${esc(ev.budget_planned)} EGP</strong></span>` : ""}
                        </div>
                        ${
                          (ev.teams || []).length
                            ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${ev.teams.map((t) => badge(esc(t.code), "cyan")).join("")}</div>`
                            : ""
                        }
                      </div>
                      <div class="row-between" style="padding-top:10px;border-top:1px solid var(--border)">
                        <button type="button" class="btn btn-secondary btn-sm btn-ev-ws" data-id="${esc(ev.id)}">التجهيزات والمهام التحضيرية</button>
                      </div>
                    </div>
                  `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;

    container.querySelector("#btn-add-ev")?.addEventListener("click", () => openEventFormModal(null));
    container.querySelector("#ev-status-filter")?.addEventListener("change", (e) => {
      statusFilter = e.target.value;
      loadEvents();
    });
    let t = null;
    container.querySelector("#ev-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      clearTimeout(t);
      t = setTimeout(loadEvents, 280);
    });
    container.querySelectorAll(".btn-edit-ev").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ev = events.find((x) => String(x.id) === String(btn.dataset.id));
        if (ev) openEventFormModal(ev);
      });
    });
    container.querySelectorAll(".btn-ev-ws").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ev = events.find((x) => String(x.id) === String(btn.dataset.id));
        if (ev) openEventWorkspaceModal(ev);
      });
    });
  }

  await loadEvents();
}
