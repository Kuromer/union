import { apiRequest, downloadProtected } from "../api.js";
import { authState, can } from "../auth.js";
import { icon } from "../icons.js";
import { badge, closeModal, emptyState, esc, fmtDate, loadingBox, openModal, showToast, statCard } from "../ui.js";

export async function renderFinancePage(container) {
  const isVP = authState.user?.role === "VICE_PRESIDENT";
  const canWrite = can("finance.write");

  let summary = {};
  let monthly = [];
  let byEvent = [];
  let transactions = [];
  let scopeType = "all";
  let filterMonth = "";
  let filterEvent = "";

  container.innerHTML = loadingBox();

  async function loadAll() {
    const params = new URLSearchParams();
    if (scopeType === "month" && filterMonth) params.set("month", filterMonth);
    if (scopeType === "event" && filterEvent) params.set("event", filterEvent);
    if (scopeType === "standalone") params.set("standalone", "true");

    try {
      const [sum, mon, ev, txs] = await Promise.all([
        apiRequest("/finance/summary"),
        apiRequest("/finance/summary/monthly"),
        apiRequest("/finance/summary/by-event"),
        apiRequest(`/finance/transactions/?${params.toString()}`),
      ]);
      summary = sum || {};
      monthly = mon.results || [];
      byEvent = ev.results || [];
      transactions = txs.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openAddMonthModal(existing = null) {
    openModal(
      isVP ? "اقتراح ميزانية شهرية للرئيس" : existing ? `تعديل ميزانية شهر ${existing.month}` : "إضافة ميزانية شهر جديد",
      `
        <form id="fin-month-form" class="stack-md">
          <div id="fin-month-err"></div>
          <div class="field"><label class="label">الشهر</label><input class="input" type="month" name="month" required value="${esc(existing?.month || new Date().toISOString().slice(0, 7))}" ${existing ? "readonly" : ""} /></div>
          <div class="field"><label class="label">الميزانية المخططة (جنيه)</label><input class="input" type="number" min="0" step="0.01" name="planned_budget" required value="${esc(existing?.planned_budget ?? 0)}" /></div>
          <div class="field"><label class="label">ملاحظات</label><textarea class="textarea" name="notes" rows="2">${esc(existing?.notes || "")}</textarea></div>
          ${isVP ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>` : ""}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="fin-m-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : "حفظ"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#fin-m-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#fin-month-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = {
            month: String(fd.get("month")),
            planned_budget: Number(fd.get("planned_budget") || 0),
            notes: String(fd.get("notes") || ""),
          };
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: existing?.budget_id ? "UPDATE" : "CREATE",
                  target_model: "finance.MonthlyBudget",
                  ...(existing?.budget_id ? { target_object_id: existing.budget_id } : {}),
                  payload,
                  reason: String(fd.get("reason") || "").trim(),
                }),
              });
              closeModal();
              showToast("تم إرسال مقترح الميزانية الشهرية للرئيس.", "success");
              return;
            }
            if (existing?.budget_id) {
              await apiRequest(`/finance/monthly-budgets/${existing.budget_id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/finance/monthly-budgets/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            scopeType = "month";
            filterMonth = payload.month;
            await loadAll();
          } catch (err) {
            slot.querySelector("#fin-month-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function openTxModal() {
    openModal(
      isVP ? "اقتراح حركة مالية (يُرسل للرئيس)" : "تسجيل حركة مالية (دخل / مصروف)",
      `
        <form id="fin-tx-form" class="stack-md">
          <div id="fin-tx-err"></div>
          <div class="grid-2">
            <div class="field">
              <label class="label">نوع الحركة</label>
              <select class="select" name="type"><option value="IN">وارد / دخل (IN)</option><option value="OUT">صادر / مصروف (OUT)</option></select>
            </div>
            <div class="field"><label class="label">المبلغ (EGP)</label><input class="input" type="number" min="0.01" step="0.01" name="amount" required /></div>
          </div>
          <div class="field"><label class="label">السبب / بيان الحركة (إلزامي)</label><input class="input" name="reason" required minlength="3" /></div>
          <div class="grid-2">
            <div class="field"><label class="label">التاريخ</label><input class="input" type="date" name="date" required value="${esc(new Date().toISOString().slice(0, 10))}" /></div>
            <div class="field">
              <label class="label">التصنيف</label>
              <select class="select" name="category">
                <option value="OTHER">أخرى</option><option value="SPONSORSHIP">رعاية</option><option value="TICKETS">تذاكر</option>
                <option value="SUPPLIES">مستلزمات</option><option value="VENUE">مكان</option><option value="PRINTING">طباعة</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label class="label">الفعالية المرتبطة (اختياري)</label>
            <select class="select" name="event">
              <option value="">معاملة شهرية / عامة</option>
              ${byEvent.map((e) => `<option value="${esc(e.event_id)}" ${String(e.event_id) === String(filterEvent) ? "selected" : ""}>${esc(e.event_title)}</option>`).join("")}
            </select>
          </div>
          ${!isVP ? `<div class="field"><label class="label">إيصال / فاتورة (اختياري)</label><input class="input" type="file" name="attachment" /></div>` : `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="cr_reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>`}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="fin-tx-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : "تسجيل الحركة"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#fin-tx-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#fin-tx-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            if (isVP) {
              const payload = {
                type: fd.get("type"),
                amount: String(fd.get("amount")),
                reason: String(fd.get("reason") || "").trim(),
                date: fd.get("date"),
                category: fd.get("category"),
                ...(fd.get("event") ? { event: fd.get("event") } : {}),
              };
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({ action: "CREATE", target_model: "finance.Transaction", payload, reason: String(fd.get("cr_reason") || "").trim() }),
              });
              closeModal();
              showToast("تم إرسال طلب الحركة المالية إلى رئيس الاتحاد.", "success");
              return;
            }
            if (!fd.get("event")) fd.delete("event");
            const file = fd.get("attachment");
            if (file && file.size === 0) fd.delete("attachment");
            await apiRequest("/finance/transactions/", { method: "POST", body: fd });
            closeModal();
            showToast("تم تسجيل الحركة المالية.", "success");
            await loadAll();
          } catch (err) {
            slot.querySelector("#fin-tx-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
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
            <div class="page-icon">${icon("wallet", 20)}</div>
            <div>
              <h1 class="page-title">المالية والميزانيات</h1>
              <div class="page-subtitle">محصور على رئيس الاتحاد ونائب الرئيس فقط — إدارة ميزانيات الأشهر والفعاليات</div>
            </div>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-export-csv">${icon("download", 14)} تصدير CSV</button>
            ${canWrite || isVP ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-add-month">${icon("plus", 14)} ${isVP ? "اقتراح شهر" : "إضافة شهر"}</button>` : ""}
            ${canWrite || isVP ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-tx">${icon("plus", 14)} ${isVP ? "اقتراح حركة" : "حركة مالية"}</button>` : ""}
          </div>
        </div>

        <div class="grid-stats">
          ${statCard({ label: "الرصيد الحالي", value: `${summary.balance ?? 0} EGP`, accent: "var(--brand)", iconHtml: icon("wallet", 18) })}
          ${statCard({ label: "إجمالي الوارد", value: `${summary.total_in ?? 0} EGP`, accent: "var(--tone-emerald)" })}
          ${statCard({ label: "إجمالي المصروفات", value: `${summary.total_out ?? 0} EGP`, accent: "var(--tone-rose)" })}
          ${statCard({ label: "إجمالي الميزانيات المخططة", value: `${summary.overall_budgets_total ?? 0} EGP`, accent: "var(--brand)" })}
        </div>

        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <div class="tabs">
              <button type="button" class="tab ${scopeType === "all" ? "active" : ""}" data-scope="all">الكل</button>
              <button type="button" class="tab ${scopeType === "month" ? "active" : ""}" data-scope="month">حسب الشهر</button>
              <button type="button" class="tab ${scopeType === "event" ? "active" : ""}" data-scope="event">حسب الفعالية</button>
              <button type="button" class="tab ${scopeType === "standalone" ? "active" : ""}" data-scope="standalone">معاملات عامة</button>
            </div>
            ${
              scopeType === "month"
                ? `<select class="select" id="fin-month-sel" style="max-width:200px">
                    <option value="">كل الأشهر</option>
                    ${monthly.map((m) => `<option value="${esc(m.month)}" ${m.month === filterMonth ? "selected" : ""}>${esc(m.month)}</option>`).join("")}
                  </select>`
                : ""
            }
            ${
              scopeType === "event"
                ? `<select class="select" id="fin-event-sel" style="max-width:240px">
                    <option value="">كل الفعاليات</option>
                    ${byEvent.map((e) => `<option value="${esc(e.event_id)}" ${String(e.event_id) === String(filterEvent) ? "selected" : ""}>${esc(e.event_title)}</option>`).join("")}
                  </select>`
                : ""
            }
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">ملخص الأشهر (${monthly.length})</h2></div>
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>الشهر</th><th>الميزانية</th><th>وارد</th><th>منصرف</th><th>الصافي</th><th></th></tr></thead>
                <tbody>
                  ${monthly
                    .map(
                      (m) => `
                      <tr>
                        <td><strong>${esc(m.month)}</strong></td><td>${esc(m.planned_budget)}</td>
                        <td style="color:var(--tone-emerald)">+${esc(m.total_in)}</td><td style="color:var(--tone-rose)">-${esc(m.total_out)}</td>
                        <td><strong>${esc(m.net_with_budget)}</strong></td>
                        <td>${canWrite ? `<button type="button" class="btn btn-ghost btn-sm btn-edit-mon" data-mon="${esc(m.month)}">${icon("edit", 14)}</button>` : ""}</td>
                      </tr>
                    `
                    )
                    .join("") || `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">لا توجد بيانات شهرية.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">ملخص الفعاليات (${byEvent.length})</h2></div>
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>الفعالية</th><th>الميزانية</th><th>وارد</th><th>منصرف</th><th>الصافي</th><th></th></tr></thead>
                <tbody>
                  ${byEvent
                    .map(
                      (e) => `
                      <tr>
                        <td><strong>${esc(e.event_title)}</strong></td><td>${esc(e.budget_planned)}</td>
                        <td style="color:var(--tone-emerald)">+${esc(e.actual_in)}</td><td style="color:var(--tone-rose)">-${esc(e.actual_out)}</td>
                        <td><strong>${esc(e.net)}</strong></td>
                        <td>${canWrite ? `<button type="button" class="btn btn-ghost btn-sm btn-edit-ev-bgt" data-id="${esc(e.event_id)}" data-val="${esc(e.budget_planned)}">${icon("edit", 14)}</button>` : ""}</td>
                      </tr>
                    `
                    )
                    .join("") || `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">لا توجد فعاليات.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">سجل المعاملات (${transactions.length})</h2></div>
          ${
            !transactions.length
              ? emptyState("لا توجد معاملات مطابقة للفلتر", "", icon("wallet", 22))
              : `<div class="table-wrap">
                  <table class="table">
                    <thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>السبب</th><th>الفعالية</th><th>بواسطة</th><th>إجراءات</th></tr></thead>
                    <tbody>
                      ${transactions
                        .map(
                          (tx) => `
                          <tr style="${tx.is_void ? "opacity:0.55;text-decoration:line-through" : ""}">
                            <td>${esc(fmtDate(tx.date))}</td>
                            <td>${tx.type === "IN" ? badge("وارد", "emerald") : badge("منصرف", "orange")}</td>
                            <td><strong>${esc(tx.amount)} ${esc(tx.currency)}</strong></td>
                            <td>${esc(tx.reason)}${tx.is_void ? `<div style="font-size:11.5px;color:var(--tone-rose)">ملغاة: ${esc(tx.void_reason)}</div>` : ""}</td>
                            <td>${tx.event_title ? badge(esc(tx.event_title), "violet") : badge("عام / شهري", "blue")}</td>
                            <td>${esc(tx.recorded_by_name)}</td>
                            <td class="row" style="gap:6px">
                              ${tx.has_attachment ? `<button type="button" class="btn btn-ghost btn-sm btn-dl-tx" data-id="${esc(tx.id)}" data-name="${esc(tx.attachment_name || "receipt")}">${icon("download", 14)}</button>` : ""}
                              ${canWrite && !tx.is_void ? `<button type="button" class="btn btn-danger btn-sm btn-void-tx" data-id="${esc(tx.id)}">إلغاء</button>` : ""}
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

    container.querySelector("#btn-export-csv")?.addEventListener("click", async () => {
      try {
        await downloadProtected("/finance/transactions/export", "finance-transactions.csv");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
    container.querySelector("#btn-add-month")?.addEventListener("click", () => openAddMonthModal(null));
    container.querySelector("#btn-add-tx")?.addEventListener("click", openTxModal);

    container.querySelectorAll(".tab[data-scope]").forEach((t) => {
      t.addEventListener("click", () => {
        scopeType = t.dataset.scope;
        loadAll();
      });
    });
    container.querySelector("#fin-month-sel")?.addEventListener("change", (e) => {
      filterMonth = e.target.value;
      loadAll();
    });
    container.querySelector("#fin-event-sel")?.addEventListener("change", (e) => {
      filterEvent = e.target.value;
      loadAll();
    });
    container.querySelectorAll(".btn-edit-mon").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = monthly.find((x) => x.month === btn.dataset.mon);
        if (m) openAddMonthModal(m);
      });
    });
    container.querySelectorAll(".btn-edit-ev-bgt").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const val = window.prompt("أدخل الميزانية المخططة للفعالية (جنيه):", btn.dataset.val || "0");
        if (val === null) return;
        await apiRequest(`/finance/events/${btn.dataset.id}/budget`, {
          method: "PATCH",
          body: JSON.stringify({ budget_planned: Number(val) }),
        });
        await loadAll();
      });
    });
    container.querySelectorAll(".btn-dl-tx").forEach((btn) => {
      btn.addEventListener("click", () => downloadProtected(`/finance/transactions/${btn.dataset.id}/attachment`, btn.dataset.name));
    });
    container.querySelectorAll(".btn-void-tx").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const reason = window.prompt("أدخل سبب إلغاء المعاملة:");
        if (!reason || reason.trim().length < 3) return;
        await apiRequest(`/finance/transactions/${btn.dataset.id}/void/`, {
          method: "POST",
          body: JSON.stringify({ void_reason: reason.trim() }),
        });
        await loadAll();
      });
    });
  }

  await loadAll();
}
