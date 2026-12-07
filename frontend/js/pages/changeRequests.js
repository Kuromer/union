import { apiRequest } from "../api.js";
import { can } from "../auth.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc, fmtDateTime, loadingBox, showToast, statusBadge } from "../ui.js";

export async function renderChangeRequestsPage(container) {
  const canReview = can("changerequest.review");
  let statusFilter = "";
  let requests = [];

  container.innerHTML = loadingBox();

  async function loadRequests() {
    const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    try {
      const res = await apiRequest(`/change-requests/${q}`);
      requests = res.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function renderDiffTable(cr) {
    const rows = cr.diff_rows || [];
    if (!rows.length) {
      return `<div style="font-size:13px;color:var(--text-muted);margin-top:8px">لا توجد حقول تفصيلية للمقارنة.</div>`;
    }
    return `
      <div class="table-wrap" style="margin-top:10px">
        <table class="table">
          <thead><tr><th>الحقل</th><th>الحالة القديمة</th><th>الحالة الجديدة المقترحة</th></tr></thead>
          <tbody>
            ${rows
              .map(
                (r) => `
                <tr>
                  <td><strong>${esc(r.label || r.field)}</strong></td>
                  <td><span class="diff-old">${esc(r.old)}</span></td>
                  <td><span class="diff-new">${esc(r.new)}</span></td>
                </tr>
              `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("fileDiff", 20)}</div>
            <div>
              <h1 class="page-title">طلبات التعديل والموافقات (رئيس الاتحاد فقط)</h1>
              <div class="page-subtitle">مقارنة واضحة بين الحالة القديمة والجديدة مع اسم ومنصب مقدم الطلب قبل الاعتماد</div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="tabs">
            <button type="button" class="tab ${statusFilter === "" ? "active" : ""}" data-status="">الكل</button>
            <button type="button" class="tab ${statusFilter === "PENDING" ? "active" : ""}" data-status="PENDING">معلقة</button>
            <button type="button" class="tab ${statusFilter === "APPROVED" ? "active" : ""}" data-status="APPROVED">تمت الموافقة</button>
            <button type="button" class="tab ${statusFilter === "REJECTED" ? "active" : ""}" data-status="REJECTED">مرفوضة</button>
          </div>
        </div>

        ${
          !requests.length
            ? emptyState("لا توجد طلبات تعديل في هذه القائمة", "", icon("fileDiff", 22))
            : `<div class="stack-md">
                ${requests
                  .map(
                    (cr) => `
                    <div class="card">
                      <div class="row-between" style="flex-wrap:wrap;gap:10px;align-items:flex-start">
                        <div>
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                            <strong style="font-size:15.5px">${esc(cr.action_label)} — ${esc(cr.target_model_label || cr.target_model)}</strong>
                            ${statusBadge(cr.status)}
                          </div>
                          <div style="font-size:13px;color:var(--text-muted);margin-top:6px">
                            مقدم الطلب: <strong style="color:var(--text-main)">${esc(cr.requested_by_name)}</strong>
                            ${cr.requested_by_role ? badge(esc(cr.requested_by_role), "violet") : ""}
                            · ${esc(fmtDateTime(cr.created_at))}
                          </div>
                          <div style="margin-top:8px;font-size:13.5px">
                            <strong>السبب:</strong> ${cr.reason ? esc(cr.reason) : `<span style="color:var(--text-muted)">بدون سبب مرفق</span>`}
                          </div>
                        </div>

                        <div class="row" style="gap:8px">
                          ${
                            canReview && cr.status === "PENDING"
                              ? `<button type="button" class="btn btn-primary btn-sm cr-approve" data-id="${esc(cr.id)}">قبول وتنفيذ</button>
                                 <button type="button" class="btn btn-danger btn-sm cr-reject" data-id="${esc(cr.id)}">رفض</button>`
                              : ""
                          }
                        </div>
                      </div>

                      ${renderDiffTable(cr)}

                      ${
                        cr.review_note
                          ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--bg-subtle);font-size:13px">
                              <strong>ملاحظة المراجعة (${esc(cr.reviewed_by_name || "")}):</strong> ${esc(cr.review_note)}
                            </div>`
                          : ""
                      }
                    </div>
                  `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll(".tab[data-status]").forEach((t) => {
      t.addEventListener("click", () => {
        statusFilter = t.dataset.status;
        loadRequests();
      });
    });

    container.querySelectorAll(".cr-approve").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("الموافقة على الطلب وتنفيذه فوراً؟")) return;
        try {
          await apiRequest(`/change-requests/${b.dataset.id}/approve/`, { method: "POST" });
          showToast("تمت الموافقة على الطلب وتنفيذه.", "success");
          await loadRequests();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelectorAll(".cr-reject").forEach((b) => {
      b.addEventListener("click", async () => {
        const note = window.prompt("أدخل سبب الرفض (3 أحرف على الأقل):");
        if (!note || note.trim().length < 3) return;
        try {
          await apiRequest(`/change-requests/${b.dataset.id}/reject/`, {
            method: "POST",
            body: JSON.stringify({ review_note: note.trim() }),
          });
          showToast("تم رفض الطلب.", "info");
          await loadRequests();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  await loadRequests();
}
