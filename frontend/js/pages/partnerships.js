import { apiRequest, downloadProtected } from "../api.js";
import { authState, can } from "../auth.js";
import { icon } from "../icons.js";
import { badge, closeModal, emptyState, esc, fmtDate, loadingBox, openModal, showToast, statusBadge } from "../ui.js";

export async function renderPartnershipsPage(container) {
  const user = authState.user;
  const isVP = user?.role === "VICE_PRESIDENT";
  const canManage = can("partner.edit") || isVP;
  const canEditDirect = can("partner.edit");
  const canSeeContracts = can("partner.contract.view");
  let partners = [];
  let showArchived = false;

  container.innerHTML = loadingBox();

  async function loadPartners() {
    try {
      const res = await apiRequest(`/partners/?is_archived=${showArchived ? "true" : "false"}`);
      partners = res.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openPartnerModal(p = null) {
    const isEdit = Boolean(p);
    openModal(
      isVP ? (isEdit ? "اقتراح تعديل الشراكة (يُرسل للرئيس)" : "اقتراح شراكة جديدة (يُرسل للرئيس)") : isEdit ? "تعديل الشراكة" : "إضافة شراكة جديدة",
      `
        <form id="pt-form" class="stack-md">
          <div id="pt-err"></div>
          <div class="field"><label class="label">اسم الشريك / الراعي</label><input class="input" name="name" required value="${esc(p?.name || "")}" /></div>
          <div class="grid-2">
            <div class="field"><label class="label">تاريخ البداية</label><input class="input" type="date" name="start_date" required value="${esc(p?.start_date || "")}" /></div>
            <div class="field"><label class="label">تاريخ الانتهاء</label><input class="input" type="date" name="end_date" required value="${esc(p?.end_date || "")}" /></div>
          </div>
          <div class="field"><label class="label">الموقع الإلكتروني</label><input class="input" type="url" name="website" value="${esc(p?.website || "")}" placeholder="https://..." /></div>
          <div class="field"><label class="label">الوصف العام</label><textarea class="textarea" name="description" rows="2">${esc(p?.description || "")}</textarea></div>
          <div class="grid-3">
            <div class="field"><label class="label">مسؤول التواصل</label><input class="input" name="contact_person" value="${esc(p?.contact_person || "")}" /></div>
            <div class="field"><label class="label">الهاتف</label><input class="input" name="phone" value="${esc(p?.phone || "")}" /></div>
            <div class="field"><label class="label">البريد</label><input class="input" type="email" name="email" value="${esc(p?.email || "")}" /></div>
          </div>
          <div class="field"><label class="label">تفاصيل الاتفاق السرية</label><textarea class="textarea" name="agreement_notes" rows="2">${esc(p?.agreement_notes || "")}</textarea></div>
          ${isVP ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>` : ""}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="pt-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : isEdit ? "حفظ" : "إضافة"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#pt-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#pt-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(e.target).entries());
          const reason = String(payload.reason || "").trim();
          delete payload.reason;
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: isEdit ? "UPDATE" : "CREATE",
                  target_model: "partnerships.Partner",
                  ...(isEdit ? { target_object_id: p.id } : {}),
                  payload,
                  reason,
                }),
              });
              closeModal();
              showToast("تم إرسال طلب الشراكة إلى رئيس الاتحاد.", "success");
              return;
            }
            if (isEdit) {
              await apiRequest(`/partners/${p.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/partners/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            showToast("تم حفظ الشراكة.", "success");
            await loadPartners();
          } catch (err) {
            slot.querySelector("#pt-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  async function openContractsModal(partner) {
    async function refreshList(slot) {
      slot.innerHTML = loadingBox();
      try {
        const res = await apiRequest(`/partners/${partner.id}/contract-files`);
        const files = Array.isArray(res) ? res : res.results || [];
        slot.innerHTML = `
          <div class="stack-md">
            ${
              canEditDirect
                ? `<form id="pt-cf-form" class="row" style="gap:8px;flex-wrap:wrap">
                    <input class="input" name="title" required placeholder="عنوان ملف العقد..." style="flex:1;min-width:160px" />
                    <input class="input" type="file" name="file" required style="max-width:220px" />
                    <button type="submit" class="btn btn-primary btn-sm">${icon("upload", 14)} رفع العقد</button>
                  </form>`
                : ""
            }
            ${
              files.length
                ? `<div class="stack-sm">
                    ${files
                      .map(
                        (f) => `
                        <div class="row-between" style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-subtle)">
                          <div><strong>${esc(f.title)}</strong><div style="font-size:12px;color:var(--text-muted)">${esc(f.original_name)}</div></div>
                          <div class="row" style="gap:6px">
                            <button type="button" class="btn btn-ghost btn-sm cf-dl" data-fid="${esc(f.id)}" data-name="${esc(f.original_name || "contract")}">${icon("download", 14)}</button>
                            ${canEditDirect ? `<button type="button" class="btn btn-ghost btn-sm cf-del" data-fid="${esc(f.id)}">${icon("trash", 14, "var(--tone-rose)")}</button>` : ""}
                          </div>
                        </div>
                      `
                      )
                      .join("")}
                  </div>`
                : `<div style="color:var(--text-muted);font-size:13px">لا توجد عقود مرفوعة بعد.</div>`
            }
          </div>
        `;
        slot.querySelector("#pt-cf-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await apiRequest(`/partners/${partner.id}/contract-files`, { method: "POST", body: new FormData(e.target) });
            await refreshList(slot);
          } catch (err) {
            showToast(err.message, "error");
          }
        });
        slot.querySelectorAll(".cf-dl").forEach((b) => {
          b.addEventListener("click", () => downloadProtected(`/partners/${partner.id}/contract-files/${b.dataset.fid}/download`, b.dataset.name));
        });
        slot.querySelectorAll(".cf-del").forEach((b) => {
          b.addEventListener("click", async () => {
            if (!window.confirm("حذف ملف العقد؟")) return;
            await apiRequest(`/partners/${partner.id}/contract-files/${b.dataset.fid}`, { method: "DELETE" });
            await refreshList(slot);
          });
        });
      } catch (err) {
        slot.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      }
    }

    openModal(`عقود الشراكة: ${partner.name}`, "", (slot) => refreshList(slot));
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("briefcase", 20)}</div>
            <div>
              <h1 class="page-title">الشراكات والرعايات</h1>
              <div class="page-subtitle">${canSeeContracts ? "البيانات الكاملة والعقود (متاحة للرئيس ونائب الرئيس فقط)" : "الشركاء المعلنون للاتحاد"}</div>
            </div>
          </div>
          <div class="row" style="gap:10px">
            ${
              canSeeContracts
                ? `<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
                    <input type="checkbox" id="pt-arch-cb" ${showArchived ? "checked" : ""} /><span>عرض المؤرشفة</span>
                  </label>`
                : ""
            }
            ${canManage ? `<button type="button" class="btn btn-primary" id="btn-add-pt">${icon("plus", 16)} ${isVP ? "اقتراح شريك" : "شريك جديد"}</button>` : ""}
          </div>
        </div>

        ${
          !partners.length
            ? emptyState("لا توجد شراكات مسجلة", "", icon("briefcase", 22))
            : `<div class="grid-2">
                ${partners
                  .map(
                    (p) => `
                    <div class="card">
                      <div class="row-between" style="align-items:flex-start">
                        <div>
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                            <strong style="font-size:16px">${esc(p.name)}</strong>
                            ${statusBadge(p.status)}
                            ${p.is_archived ? badge("مؤرشف", "amber") : ""}
                          </div>
                          ${p.description ? `<p style="margin:8px 0 0;font-size:13px;color:var(--text-secondary)">${esc(p.description)}</p>` : ""}
                        </div>
                        <div class="row" style="gap:4px">
                          ${canManage ? `<button type="button" class="btn btn-ghost btn-sm pt-edit" data-id="${esc(p.id)}">${icon("edit", 14)}</button>` : ""}
                          ${canEditDirect && !p.is_archived ? `<button type="button" class="btn btn-ghost btn-sm pt-arch" data-id="${esc(p.id)}">${icon("trash", 14, "var(--tone-rose)")}</button>` : ""}
                        </div>
                      </div>
                      <div style="font-size:12.5px;color:var(--text-muted);margin-top:10px;display:flex;flex-direction:column;gap:4px">
                        <span>المدة: <strong style="color:var(--text-main)">${esc(fmtDate(p.start_date))} — ${esc(fmtDate(p.end_date))}</strong></span>
                        ${p.website ? `<span>الموقع: <a href="${esc(p.website)}" target="_blank" rel="noopener noreferrer" style="color:var(--brand)">${esc(p.website)}</a></span>` : ""}
                        ${canSeeContracts && p.contact_person ? `<span>مسؤول التواصل: <strong>${esc(p.contact_person)}</strong> ${p.phone ? `· ${esc(p.phone)}` : ""}</span>` : ""}
                        ${canSeeContracts && p.agreement_notes ? `<span style="color:var(--text-secondary)">تفاصيل الاتفاق: ${esc(p.agreement_notes)}</span>` : ""}
                      </div>
                      ${
                        canSeeContracts
                          ? `<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
                              <button type="button" class="btn btn-secondary btn-sm pt-contracts" data-id="${esc(p.id)}">ملفات العقود</button>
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

    container.querySelector("#pt-arch-cb")?.addEventListener("change", (e) => {
      showArchived = e.target.checked;
      loadPartners();
    });
    container.querySelector("#btn-add-pt")?.addEventListener("click", () => openPartnerModal(null));
    container.querySelectorAll(".pt-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const p = partners.find((x) => String(x.id) === String(b.dataset.id));
        if (p) openPartnerModal(p);
      });
    });
    container.querySelectorAll(".pt-arch").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("أرشفة هذه الشراكة؟")) return;
        await apiRequest(`/partners/${b.dataset.id}/archive/`, { method: "POST" });
        await loadPartners();
      });
    });
    container.querySelectorAll(".pt-contracts").forEach((b) => {
      b.addEventListener("click", () => {
        const p = partners.find((x) => String(x.id) === String(b.dataset.id));
        if (p) openContractsModal(p);
      });
    });
  }

  await loadPartners();
}
