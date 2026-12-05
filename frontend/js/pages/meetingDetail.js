import { apiRequest, downloadProtected, fetchProtectedBlob } from "../api.js";
import { authState, can } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import {
  badge,
  closeModal,
  esc,
  fmtDate,
  loadingBox,
  openModal,
  statusBadge,
} from "../ui.js";

export async function renderMeetingDetailPage(container, params) {
  const meetingId = params.id;
  const user = authState.user;
  const canMinutes = can("meeting.minutes");
  const canAttendance = can("attendance.write");
  const canSeeMinutesFile = ["HR_MONITOR", "HEAD_HR", "PRESIDENT", "VICE_PRESIDENT"].includes(user?.role);

  let details = null;

  async function load() {
    container.innerHTML = loadingBox();
    try {
      details = await apiRequest(`/meetings/${meetingId}/details`);
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  async function previewMinutesFile() {
    try {
      const { blob, contentType } = await fetchProtectedBlob(`/meetings/${meetingId}/minutes/file`);
      const url = URL.createObjectURL(blob);
      openModal(
        "معاينة ملف المحضر",
        contentType.includes("pdf")
          ? `<iframe src="${url}" style="width:100%;height:70vh;border:1px solid var(--border);border-radius:10px"></iframe>`
          : `<div style="text-align:center"><img src="${url}" alt="محضر الاجتماع" style="max-width:100%;max-height:70vh;border-radius:10px" /></div>`,
        () => {}
      );
    } catch (err) {
      window.alert(err.message);
    }
  }

  function openMinutesEditModal() {
    const min = details.minutes;
    const isFinal = min?.status === "FINAL";
    openModal(
      isFinal ? "تعديل محضر معتمد" : min ? "تعديل المحضر" : "كتابة محضر الاجتماع",
      `
        <form id="md-min-form" class="stack-md">
          <div id="md-min-err"></div>
          <div class="field">
            <label class="label">جدول الأعمال</label>
            <textarea class="textarea" name="agenda" rows="3" required>${esc(min?.agenda || "")}</textarea>
          </div>
          <div class="field">
            <label class="label">ملخص المناقشات</label>
            <textarea class="textarea" name="discussion" rows="4" required>${esc(min?.discussion || "")}</textarea>
          </div>
          <div class="field">
            <label class="label">القرارات المتخذة</label>
            <textarea class="textarea" name="decisions" rows="3" required>${esc(min?.decisions || "")}</textarea>
          </div>
          <div class="field">
            <label class="label">بنود المتابعة (Action Items)</label>
            <textarea class="textarea" name="action_items" rows="3">${esc(min?.action_items || "")}</textarea>
          </div>
          ${
            isFinal
              ? `<div class="field">
                  <label class="label">سبب التعديل بعد الاعتماد</label>
                  <input class="input" name="reason" required placeholder="مطلوب للتعديل بعد الاعتماد" />
                </div>`
              : ""
          }
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="md-min-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">حفظ المحضر</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#md-min-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#md-min-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#md-min-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          const payload = {
            agenda: String(fd.get("agenda") || ""),
            discussion: String(fd.get("discussion") || ""),
            decisions: String(fd.get("decisions") || ""),
            action_items: String(fd.get("action_items") || ""),
          };
          if (isFinal) payload.reason = String(fd.get("reason") || "");
          try {
            await apiRequest(`/meetings/${meetingId}/minutes`, {
              method: "PUT",
              body: JSON.stringify(payload),
            });
            closeModal();
            await load();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function render() {
    const m = details.meeting;
    const min = details.minutes;
    const att = details.attendance || [];
    const summary = details.attendance_summary;
    const invited = m.invited_details || [];

    container.innerHTML = `
      <div class="stack-lg">
        <div class="row-between">
          <button type="button" class="btn btn-ghost btn-sm" id="md-back">${icon("arrowRight", 15)} العودة للاجتماعات</button>
        </div>

        <div class="card">
          <div class="row-between" style="align-items:flex-start;flex-wrap:wrap">
            <div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <h1 class="page-title">${esc(m.title)}</h1>
                ${statusBadge(m.status)}
                ${m.team_code ? badge(esc(m.team_code), "cyan") : badge("اجتماع اتحاد", "violet")}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:12px;font-size:13.5px;color:var(--text-muted)">
                <span>التاريخ: <strong style="color:var(--text-main)">${esc(fmtDate(m.date))}</strong></span>
                <span>الوقت: <strong style="color:var(--text-main)">${esc((m.start_time || "").slice(0, 5))}${m.end_time ? ` - ${esc(m.end_time.slice(0, 5))}` : ""}</strong></span>
                <span>المكان: <strong style="color:var(--text-main)">${esc(m.location)}</strong></span>
                ${m.event_title ? `<span>الفعالية: <strong style="color:var(--text-main)">${esc(m.event_title)}</strong></span>` : ""}
              </div>
            </div>
          </div>
        </div>

        ${
          details.can_view_attendance
            ? `
              <div class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">الحضور والأعذار</h2>
                    ${
                      summary
                        ? `<div class="page-subtitle">حاضر: ${summary.present} · غياب بعذر: ${summary.absent_excused} · بدون عذر: ${summary.absent_unexcused} · النسبة: ${summary.attendance_rate}%</div>`
                        : ""
                    }
                  </div>
                  ${canAttendance && invited.length ? `<button type="button" class="btn btn-primary btn-sm" id="md-save-att">حفظ كشف الحضور</button>` : ""}
                </div>
                ${
                  !invited.length && !att.length
                    ? `<div style="color:var(--text-muted);font-size:13.5px">لا توجد قائمة مدعوين مسجلة لهذا الاجتماع.</div>`
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead>
                            <tr><th>العضو</th><th>الحالة</th><th>العذر / الملاحظات</th></tr>
                          </thead>
                          <tbody>
                            ${(att.length
                              ? att.map((r) => ({ user: r.user, name: r.user_name, status: r.status, excuse: r.excuse_reason || "" }))
                              : invited.map((u) => ({ user: u.id, name: u.full_name, status: "PRESENT", excuse: "" }))
                            )
                              .map(
                                (row) => `
                                <tr class="att-row" data-user="${esc(row.user)}">
                                  <td><strong>${esc(row.name)}</strong></td>
                                  <td style="width:200px">
                                    ${
                                      canAttendance
                                        ? `<select class="select att-status">
                                            <option value="PRESENT" ${row.status === "PRESENT" ? "selected" : ""}>حاضر</option>
                                            <option value="ABSENT_EXCUSED" ${row.status === "ABSENT_EXCUSED" ? "selected" : ""}>غياب بعذر</option>
                                            <option value="ABSENT_UNEXCUSED" ${row.status === "ABSENT_UNEXCUSED" ? "selected" : ""}>غياب بدون عذر</option>
                                          </select>`
                                        : statusBadge(row.status)
                                    }
                                  </td>
                                  <td>
                                    ${
                                      canAttendance
                                        ? `<input class="input att-excuse" value="${esc(row.excuse)}" placeholder="سبب الغياب بعذر أو ملاحظة..." />`
                                        : `<span>${esc(row.excuse || "—")}</span>`
                                    }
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
            `
            : ""
        }

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">محضر الاجتماع ${min ? statusBadge(min.status) : ""}</h2>
              ${min?.written_by_name ? `<div class="page-subtitle">حرّره: ${esc(min.written_by_name)}</div>` : ""}
            </div>
            <div class="row" style="gap:8px;flex-wrap:wrap">
              ${
                canMinutes
                  ? `<button type="button" class="btn btn-secondary btn-sm" id="md-edit-min">${icon("edit", 14)} ${min ? "تعديل المحضر" : "كتابة المحضر"}</button>`
                  : ""
              }
              ${
                canMinutes && min && min.status !== "FINAL"
                  ? `<button type="button" class="btn btn-primary btn-sm" id="md-finalize-min">اعتماد المحضر</button>`
                  : ""
              }
              ${
                min
                  ? `<button type="button" class="btn btn-ghost btn-sm" id="md-dl-pdf">${icon("download", 14)} تصدير PDF</button>`
                  : ""
              }
            </div>
          </div>

          ${
            min
              ? `<div class="stack-md">
                  <div><strong style="color:var(--brand-violet)">جدول الأعمال:</strong><p style="margin:4px 0 0;white-space:pre-line">${esc(min.agenda)}</p></div>
                  <div><strong style="color:var(--brand-violet)">المناقشات:</strong><p style="margin:4px 0 0;white-space:pre-line">${esc(min.discussion)}</p></div>
                  <div><strong style="color:var(--brand-violet)">القرارات:</strong><p style="margin:4px 0 0;white-space:pre-line">${esc(min.decisions)}</p></div>
                  ${min.action_items ? `<div><strong style="color:var(--brand-violet)">بنود المتابعة:</strong><p style="margin:4px 0 0;white-space:pre-line">${esc(min.action_items)}</p></div>` : ""}
                </div>`
              : `<div style="color:var(--text-muted);font-size:13.5px">لم يُكتب محضر نصي لهذا الاجتماع بعد.</div>`
          }

          ${
            canSeeMinutesFile
              ? `<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
                  <div class="row-between" style="flex-wrap:wrap;gap:10px">
                    <div>
                      <strong>ملف المحضر المرفق:</strong>
                      <span style="color:var(--text-muted);margin-inline-start:6px">${min?.has_file ? esc(min.file_name) : "لم يتم رفع ملف"}</span>
                    </div>
                    <div class="row" style="gap:8px;flex-wrap:wrap">
                      ${
                        min?.has_file
                          ? `<button type="button" class="btn btn-secondary btn-sm" id="md-view-file">عرض المحضر</button>
                             <button type="button" class="btn btn-ghost btn-sm" id="md-dl-file">${icon("download", 14)} تحميل الملف</button>`
                          : ""
                      }
                      ${
                        canMinutes
                          ? `<label class="btn btn-primary btn-sm" style="cursor:pointer">
                              ${icon("upload", 14)} رفع ملف المحضر
                              <input type="file" id="md-upload-file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp" />
                            </label>`
                          : ""
                      }
                    </div>
                  </div>
                </div>`
              : ""
          }
        </div>
      </div>
    `;

    container.querySelector("#md-back")?.addEventListener("click", () => navigate("/meetings"));
    container.querySelector("#md-edit-min")?.addEventListener("click", openMinutesEditModal);

    container.querySelector("#md-finalize-min")?.addEventListener("click", async () => {
      try {
        await apiRequest(`/meetings/${meetingId}/minutes/finalize`, { method: "POST" });
        await load();
      } catch (err) {
        window.alert(err.message);
      }
    });

    container.querySelector("#md-dl-pdf")?.addEventListener("click", async () => {
      try {
        await downloadProtected(`/meetings/${meetingId}/minutes/pdf`, `minutes-${meetingId}.pdf`);
      } catch (err) {
        window.alert(err.message);
      }
    });

    container.querySelector("#md-view-file")?.addEventListener("click", previewMinutesFile);
    container.querySelector("#md-dl-file")?.addEventListener("click", async () => {
      try {
        await downloadProtected(`/meetings/${meetingId}/minutes/file?download=1`, min?.file_name || "minutes");
      } catch (err) {
        window.alert(err.message);
      }
    });

    container.querySelector("#md-upload-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("file", file);
      try {
        await apiRequest(`/meetings/${meetingId}/minutes/upload`, { method: "POST", body: fd });
        await load();
      } catch (err) {
        window.alert(err.message);
      }
    });

    container.querySelector("#md-save-att")?.addEventListener("click", async () => {
      const records = [];
      container.querySelectorAll(".att-row").forEach((row) => {
        records.push({
          user: row.dataset.user,
          status: row.querySelector(".att-status")?.value || "PRESENT",
          excuse_reason: row.querySelector(".att-excuse")?.value || "",
        });
      });
      try {
        await apiRequest(`/meetings/${meetingId}/attendance/bulk`, {
          method: "POST",
          body: JSON.stringify({ records }),
        });
        await load();
      } catch (err) {
        window.alert(err.message);
      }
    });
  }

  await load();
}
