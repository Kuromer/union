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

export async function renderChangeRequestsPage(container) {
  const canCreate = can("changerequest.create");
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

  function openNewRequestModal() {
    openModal(
      "تقديم طلب تعديل جديد",
      `
        <form id="cr-create-form" class="stack-md">
          <div id="cr-create-err"></div>
          <div class="grid-2">
            <div class="field">
              <label class="label">نوع العملية</label>
              <select class="select" name="action" id="cr-action-sel">
                <option value="UPDATE">تعديل</option>
                <option value="CREATE">إنشاء جديد</option>
                <option value="DELETE">حذف / أرشفة / إلغاء</option>
              </select>
            </div>
            <div class="field">
              <label class="label">العنصر المستهدف</label>
              <select class="select" name="target_model" id="cr-model-sel">
                <option value="events.Event">فعالية (Event)</option>
                <option value="tasks.Task">مهمة (Task)</option>
                <option value="finance.Transaction">معاملة مالية (Transaction)</option>
                <option value="partnerships.Partner">شراكة (Partner)</option>
              </select>
            </div>
          </div>
          <div class="field" id="cr-target-id-wrap">
            <label class="label">معرّف العنصر (UUID)</label>
            <input class="input" name="target_object_id" placeholder="مطلوب في حالة التعديل أو الحذف" />
          </div>
          <div class="field">
            <label class="label">بيانات التعديل المقترحة (JSON حقل:قيمة)</label>
            <textarea class="textarea" name="payload_json" rows="4" placeholder='{"title": "العنوان الجديد"}'></textarea>
          </div>
          <div class="field">
            <label class="label">سبب الطلب ومبرراته</label>
            <textarea class="textarea" name="reason" required rows="3" placeholder="اشرح سبب التعديل المطلوب..."></textarea>
          </div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="cr-create-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">إرسال للرئيس</button>
          </div>
        </form>
      `,
      (slot) => {
        const actSel = slot.querySelector("#cr-action-sel");
        const tidWrap = slot.querySelector("#cr-target-id-wrap");
        const syncTid = () => {
          tidWrap.style.display = actSel.value === "CREATE" ? "none" : "flex";
        };
        syncTid();
        actSel?.addEventListener("change", syncTid);
        slot.querySelector("#cr-create-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#cr-create-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#cr-create-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          let payloadObj = {};
          const rawJson = String(fd.get("payload_json") || "").trim();
          if (rawJson) {
            try {
              payloadObj = JSON.parse(rawJson);
            } catch {
              errEl.innerHTML = `<div class="alert alert-error">صيغة البيانات يجب أن تكون JSON صحيحاً.</div>`;
              return;
            }
          }
          const body = {
            action: fd.get("action"),
            target_model: fd.get("target_model"),
            payload: payloadObj,
            reason: String(fd.get("reason") || "").trim(),
          };
          const tid = String(fd.get("target_object_id") || "").trim();
          if (body.action !== "CREATE" && tid) body.target_object_id = tid;
          try {
            await apiRequest("/change-requests/", { method: "POST", body: JSON.stringify(body) });
            closeModal();
            await loadRequests();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function renderDiffTable(cr) {
    const rows = cr.diff_rows || [];
    if (!rows.length) {
      return `<div style="font-size:13px;color:var(--text-muted)">لا توجد حقول مقترحة للمقارنة.</div>`;
    }
    return `
      <div class="table-wrap" style="margin-top:10px">
        <table class="table">
          <thead>
            <tr>
              <th>الحقل</th>
              <th>الحالة القديمة</th>
              <th>الحالة الجديدة المقترحة</th>
            </tr>
          </thead>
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
            <div class="page-icon" style="background:rgba(91,70,196,0.12);color:var(--brand-violet)">${icon("fileDiff", 20)}</div>
            <div>
              <h1 class="page-title">طلبات التعديل والمراجعة</h1>
              <div class="page-subtitle">مقارنة واضحة بين الحالة القديمة والجديدة مع اسم ومنصب مقدم الطلب</div>
            </div>
          </div>
          ${canCreate ? `<button type="button" class="btn btn-primary" id="btn-new-cr">${icon("plus", 16)} طلب تعديل جديد</button>` : ""}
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
            ? emptyState("لا توجد طلبات تعديل", "", icon("fileDiff", 22))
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
                            <strong>السبب:</strong> ${esc(cr.reason)}
                          </div>
                        </div>

                        <div class="row" style="gap:8px">
                          ${
                            canReview && cr.status === "PENDING"
                              ? `<button type="button" class="btn btn-primary btn-sm cr-approve" data-id="${esc(cr.id)}">قبول وتطبيق</button>
                                 <button type="button" class="btn btn-danger btn-sm cr-reject" data-id="${esc(cr.id)}">رفض</button>`
                              : ""
                          }
                          ${
                            canCreate && cr.status === "PENDING"
                              ? `<button type="button" class="btn btn-ghost btn-sm cr-cancel" data-id="${esc(cr.id)}">إلغاء الطلب</button>`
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

    container.querySelector("#btn-new-cr")?.addEventListener("click", openNewRequestModal);
    container.querySelectorAll(".tab[data-status]").forEach((t) => {
      t.addEventListener("click", () => {
        statusFilter = t.dataset.status;
        loadRequests();
      });
    });

    container.querySelectorAll(".cr-approve").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("الموافقة على الطلب وتطبيق التعديل فوراً؟")) return;
        try {
          await apiRequest(`/change-requests/${b.dataset.id}/approve/`, { method: "POST" });
          await loadRequests();
        } catch (err) {
          window.alert(err.message);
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
          await loadRequests();
        } catch (err) {
          window.alert(err.message);
        }
      });
    });

    container.querySelectorAll(".cr-cancel").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("إلغاء هذا الطلب؟")) return;
        try {
          await apiRequest(`/change-requests/${b.dataset.id}/cancel/`, { method: "POST" });
          await loadRequests();
        } catch (err) {
          window.alert(err.message);
        }
      });
    });
  }

  await loadRequests();
}
