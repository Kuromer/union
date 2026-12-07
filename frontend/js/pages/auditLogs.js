import { apiRequest } from "../api.js";
import { isSuperuser } from "../auth.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc, fmtDateTime, loadingBox, openModal } from "../ui.js";

export async function renderAuditLogsPage(container) {
  const isSuper = isSuperuser();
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

  function renderRequesterCell(l) {
    if (l.requested_by_name) {
      return `
        <strong>${esc(l.requested_by_name)}</strong>
        <div style="font-size:11.5px;color:var(--text-muted)">${esc(l.requested_by_role || "طلب تعديل")}</div>
      `;
    }
    if (["LOGIN", "LOGIN_FAILED", "READ_SENSITIVE"].includes(l.action)) {
      return `<span style="color:var(--text-muted)">—</span>`;
    }
    return `
      <strong>${esc(l.executed_by_name || l.actor_name || "النظام")}</strong>
      <div style="font-size:11.5px;color:var(--text-muted)">طلب وتنفيذ مباشر</div>
    `;
  }

  function openLogDetailModal(l) {
    const reqText = l.requested_by_name
      ? `${l.requested_by_name}${l.requested_by_role ? ` (${l.requested_by_role})` : ""}`
      : ["LOGIN", "LOGIN_FAILED", "READ_SENSITIVE"].includes(l.action)
        ? "عملية نظام / دخول مباشرة"
        : `${l.executed_by_name || l.actor_name || "النظام"} (طلب وتنفيذ مباشر)`;
    const execText = `${l.executed_by_name || l.actor_name || "النظام"}${
      l.executed_by_role || l.actor_role ? ` (${l.executed_by_role || l.actor_role})` : ""
    }`;

    openModal(
      `تفاصيل العملية — ${l.action_label || l.action}`,
      `
        <div class="stack-md">
          <div class="grid-2">
            <div style="padding:12px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border)">
              <div style="font-size:12px;color:var(--text-muted)">مقدم الطلب (من طلب الإجراء)</div>
              <div style="font-weight:700;margin-top:4px">${esc(reqText)}</div>
            </div>
            <div style="padding:12px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border)">
              <div style="font-size:12px;color:var(--text-muted)">المنفذ / المعتمد (من نفّذ الإجراء)</div>
              <div style="font-weight:700;margin-top:4px">${esc(execText)}</div>
            </div>
          </div>

          <div class="grid-2" style="font-size:13px">
            <div><span style="color:var(--text-muted)">القسم:</span> <strong>${esc(l.model_label || l.model)}</strong></div>
            <div><span style="color:var(--text-muted)">التاريخ والوقت:</span> <strong>${esc(fmtDateTime(l.created_at))}</strong></div>
          </div>

          ${
            isSuper
              ? `<div style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border);font-size:13px">
                  <div><strong>عنوان الـ IP:</strong> <code>${esc(l.ip_address || "غير مسجل")}</code></div>
                  ${l.user_agent ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;word-break:break-all">المتصفح/الجهاز: ${esc(l.user_agent)}</div>` : ""}
                </div>`
              : ""
          }

          ${
            l.request_reason
              ? `<div style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle);font-size:13px">
                  <strong>سبب الطلب:</strong> ${esc(l.request_reason)}
                </div>`
              : ""
          }

          <div style="padding:12px;border-radius:10px;border:1px solid var(--border);font-size:13px">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">ملخص التفاصيل</div>
            <div>${esc(l.summary_text || "—")}</div>
          </div>
        </div>
      `
    );
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("shield", 20)}</div>
            <div>
              <h1 class="page-title">${isSuper ? "سجل العمليات الشامل وتتبع الـ IP" : "سجل العمليات والمراجعة"}</h1>
              <div class="page-subtitle">
                ${
                  isSuper
                    ? "توثيق كامل لكل تحرك في المنصة مع عنوان الـ IP لكل مستخدم (تحركات shiro معزولة عن سجل رئيس الاتحاد)"
                    : "توثيق كامل يوضح من طلب الإجراء ومن نفّذه مع تفاصيل كل عملية"
                }
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <input class="input" id="aud-search" value="${esc(search)}" placeholder="${isSuper ? "بحث باسم المستخدم أو العنصر أو الـ IP..." : "بحث باسم المستخدم أو العنصر..."}" style="max-width:280px" />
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
                        <th>مقدم الطلب</th>
                        <th>المنفذ</th>
                        ${isSuper ? "<th>عنوان الـ IP</th>" : ""}
                        <th>العملية</th>
                        <th>القسم</th>
                        <th>التفاصيل</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      ${logs
                        .map(
                          (l) => `
                          <tr>
                            <td style="white-space:nowrap;font-size:12.5px">${esc(fmtDateTime(l.created_at))}</td>
                            <td>${renderRequesterCell(l)}</td>
                            <td>
                              <strong>${esc(l.executed_by_name || l.actor_name || "النظام")}</strong>
                              <div style="font-size:11.5px;color:var(--text-muted)">${esc(l.executed_by_role || l.actor_role || "")}</div>
                            </td>
                            ${isSuper ? `<td><code style="font-size:12px;padding:2px 6px;border-radius:6px;background:var(--bg-subtle)">${esc(l.ip_address || "—")}</code></td>` : ""}
                            <td>${badge(esc(l.action_label || l.action), l.action === "LOGIN_FAILED" || l.action === "DELETE" ? "orange" : "violet")}</td>
                            <td>${badge(esc(l.model_label || l.model), "cyan")}</td>
                            <td style="font-size:13px">${esc(l.summary_text || "—")}</td>
                            <td><button type="button" class="btn btn-ghost btn-sm aud-det" data-id="${esc(l.id)}">التفاصيل</button></td>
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
    container.querySelectorAll(".aud-det").forEach((b) => {
      b.addEventListener("click", () => {
        const l = logs.find((x) => String(x.id) === String(b.dataset.id));
        if (l) openLogDetailModal(l);
      });
    });
  }

  await loadLogs();
}
