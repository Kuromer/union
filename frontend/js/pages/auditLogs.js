import { apiRequest } from "../api.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc, fmtDateTime, loadingBox } from "../ui.js";

export async function renderAuditLogsPage(container) {
  let actionFilter = "";

  const load = async () => {
    container.innerHTML = loadingBox();
    try {
      const q = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : "";
      const res = await apiRequest(`/audit-logs/${q}`);
      const logs = res.results || [];

      container.innerHTML = `
        <div class="page-stack">
          <div class="card page-header">
            <div class="page-title-wrap">
              <div class="page-icon" style="color:var(--brand-orange)">${icon("shield", 20)}</div>
              <div>
                <h2 style="margin:0;font-size:20px">سجل العمليات</h2>
                <span style="font-size:13px;color:var(--text-muted)">توثيق الأنشطة الإدارية والأمنية داخل المنصة</span>
              </div>
            </div>
            <select class="select" id="audit-action-filter" style="width:200px">
              ${[
                ["", "كل العمليات"],
                ["LOGIN", "تسجيل دخول"],
                ["LOGIN_FAILED", "محاولة دخول فاشلة"],
                ["CREATE", "إنشاء"],
                ["UPDATE", "تعديل"],
                ["DELETE", "حذف / أرشفة"],
                ["READ_SENSITIVE", "اطلاع على سجل حساس"],
                ["FREEZE", "تجميد حساب"],
                ["UNFREEZE", "فك تجميد"],
                ["APPROVE", "موافقة"],
                ["REJECT", "رفض"],
                ["EXPORT", "تصدير"],
              ]
                .map(([v, lbl]) => `<option value="${v}" ${actionFilter === v ? "selected" : ""}>${lbl}</option>`)
                .join("")}
            </select>
          </div>

          <div class="card">
            ${
              logs.length === 0
                ? emptyState("لا توجد سجلات عمليات مطابقة", "جرّب تغيير الفلتر الحالي", icon("shield", 22))
                : `<div class="table-wrap"><table>
                  <thead><tr><th>التوقيت</th><th>المنفذ</th><th>العملية</th><th>القسم</th><th>التفاصيل</th><th>IP</th></tr></thead>
                  <tbody>
                    ${logs
                      .map(
                        (log) => `
                      <tr>
                        <td style="white-space:nowrap">${fmtDateTime(log.created_at)}</td>
                        <td><strong>${esc(log.actor_name)}</strong><div style="font-size:11.5px;color:var(--text-muted)">${esc(log.actor_role)}</div></td>
                        <td>${badge(esc(log.action_label || log.action), log.action === "LOGIN_FAILED" || log.action === "FREEZE" ? "orange" : "violet")}</td>
                        <td>${badge(esc(log.model_label || log.model), "cyan")}</td>
                        <td style="font-size:13px">${esc(log.summary_text || "—")}</td>
                        <td style="font-size:12px;color:var(--text-muted)">${esc(log.ip_address || "-")}</td>
                      </tr>
                    `
                      )
                      .join("")}
                  </tbody>
                </table></div>`
            }
          </div>
        </div>
      `;

      document.getElementById("audit-action-filter")?.addEventListener("change", (e) => {
        actionFilter = e.target.value;
        load();
      });
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  };

  await load();
}
