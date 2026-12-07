import { apiRequest } from "../api.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc, fmtDateTime, loadingBox } from "../ui.js";

export async function renderAuditLogsPage(container) {
  let logs = [];
  let search = "";
  let actionFilter = "";

  container.innerHTML = loadingBox();

  async function loadLogs() {
    const p = new URLSearchParams();
    if (search.trim()) p.set("search", search.trim());
    if (actionFilter) p.set("action", actionFilter);
    try {
      const res = await apiRequest(`/audit-logs/?${p.toString()}`);
      logs = res.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("shield", 20)}</div>
            <div>
              <h1 class="page-title">سجل العمليات والمراجعة</h1>
              <div class="page-subtitle">سجل غير قابل للتعديل أو الحذف لجميع عمليات النظام (عرض مقروء ومختصر بدون JSON)</div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <input class="input" id="aud-search" value="${esc(search)}" placeholder="بحث باسم المستخدم أو العنصر..." style="max-width:260px" />
            <select class="select" id="aud-action" style="max-width:200px">
              <option value="">كل العمليات</option>
              <option value="CREATE" ${actionFilter === "CREATE" ? "selected" : ""}>إنشاء</option>
              <option value="UPDATE" ${actionFilter === "UPDATE" ? "selected" : ""}>تعديل</option>
              <option value="DELETE" ${actionFilter === "DELETE" ? "selected" : ""}>حذف / أرشفة</option>
              <option value="APPROVE" ${actionFilter === "APPROVE" ? "selected" : ""}>موافقة واعتماد</option>
              <option value="REJECT" ${actionFilter === "REJECT" ? "selected" : ""}>رفض</option>
              <option value="FREEZE" ${actionFilter === "FREEZE" ? "selected" : ""}>تجميد</option>
              <option value="UNFREEZE" ${actionFilter === "UNFREEZE" ? "selected" : ""}>فك تجميد</option>
              <option value="LOGIN" ${actionFilter === "LOGIN" ? "selected" : ""}>تسجيل دخول</option>
              <option value="LOGIN_FAILED" ${actionFilter === "LOGIN_FAILED" ? "selected" : ""}>محاولة دخول فاشلة</option>
            </select>
          </div>
        </div>

        <div class="card">
          ${
            !logs.length
              ? emptyState("لا توجد سجلات مطابقة", "", icon("shield", 22))
              : `<div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr>
                        <th>التاريخ والوقت</th>
                        <th>المستخدم</th>
                        <th>العملية</th>
                        <th>القسم</th>
                        <th>التفاصيل</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${logs
                        .map(
                          (l) => `
                          <tr>
                            <td style="white-space:nowrap;font-size:12.5px">${esc(fmtDateTime(l.created_at))}</td>
                            <td>
                              <strong>${esc(l.actor_name || "النظام")}</strong>
                              <div style="font-size:11.5px;color:var(--text-muted)">${esc(l.actor_role || "")}</div>
                            </td>
                            <td>${badge(esc(l.action_label || l.action), l.action === "LOGIN_FAILED" || l.action === "DELETE" ? "orange" : "violet")}</td>
                            <td>${badge(esc(l.model_label || l.model), "cyan")}</td>
                            <td style="font-size:13px">${esc(l.summary_text || "—")}</td>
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

    container.querySelector("#aud-action")?.addEventListener("change", (e) => {
      actionFilter = e.target.value;
      loadLogs();
    });
    let t = null;
    container.querySelector("#aud-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      clearTimeout(t);
      t = setTimeout(loadLogs, 300);
    });
  }

  await loadLogs();
}
