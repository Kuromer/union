import { apiRequest } from "../api.js";
import { isSuperuser } from "../auth.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc, loadingBox, showToast } from "../ui.js";

const ROLE_LABELS = {
  PRESIDENT: "رئيس الاتحاد",
  VICE_PRESIDENT: "نائب رئيس الاتحاد",
  CONSULTANT: "استشاري تيم",
  HEAD: "رئيس تيم (Head)",
  VICE: "نائب رئيس تيم (Vice)",
  HR_MONITOR: "مراقب HR",
  HEAD_HR: "رئيس لجنة HR",
  MEMBER: "عضو",
};

const SCOPE_OPTIONS = [
  ["ALL", "شامل (ALL)"],
  ["OWN_TEAM", "التيم الخاص (OWN_TEAM)"],
  ["MONITORED_TEAM", "التيمات المراقبة (MONITORED_TEAM)"],
  ["OWN", "المرتبط بالحساب (OWN)"],
  ["READ_ONLY_ALL", "قراءة شاملة فقط (READ_ONLY_ALL)"],
  ["NONE", "غير مصرح (NONE)"],
];

const MODULE_LABELS = {
  teams: "التيمات",
  accounts: "الحسابات والأعضاء",
  tasks: "المهام",
  scoring: "السكور والتقييمات",
  attendance: "الحضور والغياب",
  meetings: "الاجتماعات والمحاضر",
  events: "الفعاليات",
  announcements: "الإعلانات",
  finance: "المالية والميزانيات",
  partnerships: "الشراكات والعقود",
  audit: "السجل وطلبات التعديل",
  dashboards: "لوحات التحكم",
  rbac: "صلاحيات الأدوار",
};

export async function renderRbacAdminPage(container) {
  if (!isSuperuser()) {
    container.innerHTML = `<div class="alert alert-error">إدارة مصفوفة الصلاحيات متاحة لحساب الإدارة العليا (shiro) فقط.</div>`;
    return;
  }

  let rows = [];
  let roleFilter = "PRESIDENT";
  let moduleFilter = "";
  let search = "";

  container.innerHTML = loadingBox("جاري تحميل مصفوفة الصلاحيات...");

  async function loadMatrix() {
    try {
      const res = await apiRequest("/rbac/matrix");
      rows = Array.isArray(res) ? res : res.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function render() {
    const filtered = rows.filter((r) => {
      if (roleFilter && r.role !== roleFilter) return false;
      if (moduleFilter && r.module !== moduleFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!`${r.code} ${r.description} ${r.module}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const modules = [...new Set(rows.map((r) => r.module))];

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("key", 20)}</div>
            <div>
              <h1 class="page-title">إدارة مصفوفة الصلاحيات (RBAC)</h1>
              <div class="page-subtitle">تحكم كامل على غرار Django Admin لتعديل صلاحيات الأدوار مباشرة</div>
            </div>
          </div>
          ${badge("حساب الإدارة العليا (shiro)", "violet")}
        </div>

        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <select class="select" id="rbac-role-f" style="max-width:210px">
              <option value="">كل الأدوار</option>
              ${Object.entries(ROLE_LABELS)
                .map(([k, lbl]) => `<option value="${k}" ${roleFilter === k ? "selected" : ""}>${esc(lbl)}</option>`)
                .join("")}
            </select>
            <select class="select" id="rbac-mod-f" style="max-width:200px">
              <option value="">كل الأقسام</option>
              ${modules
                .map((m) => `<option value="${esc(m)}" ${moduleFilter === m ? "selected" : ""}>${esc(MODULE_LABELS[m] || m)}</option>`)
                .join("")}
            </select>
            <input class="input" id="rbac-search" value="${esc(search)}" placeholder="بحث بالكود أو الوصف..." style="max-width:250px" />
          </div>
        </div>

        <div class="card">
          ${
            !filtered.length
              ? emptyState("لا توجد صلاحيات مطابقة", "", icon("key", 22))
              : `<div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr>
                        <th>الدور</th>
                        <th>القسم</th>
                        <th>كود الصلاحية</th>
                        <th>الوصف</th>
                        <th>نطاق الصلاحية</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${filtered
                        .map(
                          (r) => `
                          <tr>
                            <td>${badge(esc(ROLE_LABELS[r.role] || r.role), "violet")}</td>
                            <td>${badge(esc(MODULE_LABELS[r.module] || r.module), "cyan")}</td>
                            <td><code style="font-size:12px">${esc(r.code)}</code></td>
                            <td style="font-size:13px">${esc(r.description)}</td>
                            <td style="width:230px">
                              <select class="select rbac-scope-sel" data-id="${esc(r.id)}">
                                ${SCOPE_OPTIONS.map(
                                  ([val, lbl]) => `<option value="${val}" ${r.scope === val ? "selected" : ""}>${esc(lbl)}</option>`
                                ).join("")}
                              </select>
                            </td>
                          </tr>
                        `
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>
    `;

    container.querySelector("#rbac-role-f")?.addEventListener("change", (e) => {
      roleFilter = e.target.value;
      render();
    });
    container.querySelector("#rbac-mod-f")?.addEventListener("change", (e) => {
      moduleFilter = e.target.value;
      render();
    });
    container.querySelector("#rbac-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      render();
    });
    container.querySelectorAll(".rbac-scope-sel").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const id = sel.dataset.id;
        const scope = sel.value;
        sel.disabled = true;
        try {
          const updated = await apiRequest("/rbac/matrix", {
            method: "PATCH",
            body: JSON.stringify({ id, scope }),
          });
          const idx = rows.findIndex((x) => String(x.id) === String(id));
          if (idx >= 0) rows[idx] = updated;
          showToast(`تم تحديث صلاحية ${updated.code} للدور ${ROLE_LABELS[updated.role] || updated.role}.`, "success");
        } catch (err) {
          showToast(err.message, "error");
          render();
        } finally {
          sel.disabled = false;
        }
      });
    });
  }

  await loadMatrix();
}
