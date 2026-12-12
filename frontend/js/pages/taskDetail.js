import { apiRequest, downloadProtected, fetchAllPages } from "../api.js";
import { authState, can, isPresidentLike } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import {
  badge,
  closeModal,
  esc,
  fmtDateTime,
  loadingBox,
  openModal,
  showToast,
  statusBadge,
} from "../ui.js";

function toLocalInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export async function renderTaskDetailPage(container, params) {
  const taskId = params.id;
  const user = authState.user;
  const isVP = user?.role === "VICE_PRESIDENT";
  const canEdit = can("task.edit");
  const canViewUsers = can("user.view");
  const canComment = can("task.comment");

  let details = null;
  let teams = [];
  let events = [];
  let users = [];

  async function load() {
    container.innerHTML = loadingBox();
    try {
      const [det, tRes, eRes, uRes] = await Promise.all([
        apiRequest(`/tasks/${taskId}/details`),
        canEdit || isVP ? fetchAllPages("/teams/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        canEdit || isVP ? fetchAllPages("/events/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        (canEdit || isVP) && canViewUsers ? fetchAllPages("/users/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
      ]);
      details = det;
      teams = tRes.results || [];
      events = eRes.results || [];
      users = uRes.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openEditModal() {
    const task = details.task;
    const existingIds = new Set((task.assignments || []).map((a) => String(a.assignee)));

    openModal(
      isVP ? "اقتراح تعديل المهمة (يُرسل للرئيس)" : "تعديل المهمة",
      `
        <form id="td-edit-form" class="stack-md">
          <div id="td-edit-err"></div>
          <div class="field"><label class="label">عنوان المهمة</label><input class="input" name="title" required value="${esc(task.title)}" /></div>
          <div class="field"><label class="label">الوصف</label><textarea class="textarea" name="description" rows="3">${esc(task.description || "")}</textarea></div>
          <div class="grid-2">
            <div class="field">
              <label class="label">التيم</label>
              <select class="select" name="team" id="td-edit-team" ${!(isPresidentLike(user) || user?.role === "VICE_PRESIDENT") ? "disabled" : ""}>
                ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(task.team) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label class="label">الفعالية</label>
              <select class="select" name="event">
                <option value="">بدون فعالية</option>
                ${events.map((ev) => `<option value="${esc(ev.id)}" ${String(ev.id) === String(task.event || "") ? "selected" : ""}>${esc(ev.title)}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="field"><label class="label">الموعد النهائي</label><input class="input" type="datetime-local" name="deadline" required value="${esc(toLocalInputValue(task.deadline))}" /></div>
          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer;padding:10px;border-radius:10px;background:var(--bg-subtle)">
            <input type="checkbox" id="td-edit-whole" />
            <span>تعيين جميع أعضاء التيم (الأعضاء فقط دون الهيد والفايس والاستشاري والـ HR)</span>
          </label>
          <div class="field" id="td-edit-assign-wrap">
            <label class="label">تعديل الأعضاء المعيّنين</label>
            <div id="td-edit-members" class="grid-2" style="max-height:170px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:10px"></div>
          </div>
          ${isVP ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>` : ""}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="td-edit-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : "حفظ التعديلات"}</button>
          </div>
        </form>
      `,
      (slot) => {
        const teamSel = slot.querySelector("#td-edit-team");
        const wholeCb = slot.querySelector("#td-edit-whole");
        const memEl = slot.querySelector("#td-edit-members");
        const wrapEl = slot.querySelector("#td-edit-assign-wrap");

        function refreshMembers() {
          const tid = teamSel?.value || task.team;
          const list = users.filter((u) => String(u.team) === String(tid) && u.is_active && !u.is_frozen && u.role === "MEMBER");
          wrapEl.style.display = wholeCb.checked ? "none" : "flex";
          if (!canViewUsers) {
            memEl.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted)">استخدم خيار تعيين التيم بالكامل.</div>`;
            return;
          }
          memEl.innerHTML = list.length
            ? list
                .map(
                  (m) => `<label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" name="assignees" value="${esc(m.id)}" ${existingIds.has(String(m.id)) ? "checked" : ""} /><span>${esc(m.full_name)}</span></label>`
                )
                .join("")
            : `<div style="font-size:12.5px;color:var(--text-muted)">لا يوجد أعضاء في هذا التيم.</div>`;
        }

        refreshMembers();
        teamSel?.addEventListener("change", refreshMembers);
        wholeCb?.addEventListener("change", refreshMembers);
        slot.querySelector("#td-edit-cancel")?.addEventListener("click", closeModal);

        slot.querySelector("#td-edit-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#td-edit-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          const payload = {
            title: String(fd.get("title") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            team: isPresidentLike(user) || user?.role === "VICE_PRESIDENT" ? fd.get("team") : task.team,
            event: fd.get("event") || null,
            deadline: new Date(String(fd.get("deadline"))).toISOString(),
            assign_whole_team: wholeCb.checked,
          };
          if (!wholeCb.checked && canViewUsers) {
            payload.assignees = Array.from(slot.querySelectorAll('input[name="assignees"]:checked')).map((c) => c.value);
          }
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: "UPDATE",
                  target_model: "tasks.Task",
                  target_object_id: task.id,
                  payload,
                  reason: String(fd.get("reason") || "").trim(),
                }),
              });
              closeModal();
              showToast("تم إرسال طلب تعديل المهمة إلى رئيس الاتحاد.", "success");
              return;
            }
            await apiRequest(`/tasks/${task.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            closeModal();
            showToast("تم تعديل المهمة بنجاح.", "success");
            await load();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function openSubmitModal(assignment) {
    openModal(
      `تسليم المهمة — ${assignment.assignee_name}`,
      `
        <form id="td-submit-form" class="stack-md">
          <div id="td-submit-err"></div>
          <div class="field"><label class="label">رفع ملف (اختياري إذا أضفت رابطاً)</label><input class="input" type="file" name="file" /></div>
          <div class="field"><label class="label">رابط العمل / Drive / GitHub (اختياري إذا رفعت ملفاً)</label><input class="input" type="url" name="link" placeholder="https://..." /></div>
          <div class="field"><label class="label">ملاحظات التسليم</label><textarea class="textarea" name="note" rows="3" placeholder="أي تفاصيل إضافية..."></textarea></div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="td-submit-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${icon("upload", 15)} إرسال التسليم</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#td-submit-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#td-submit-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#td-submit-err");
          errEl.innerHTML = "";
          try {
            await apiRequest(`/assignments/${assignment.id}/submit`, { method: "POST", body: new FormData(e.target) });
            closeModal();
            showToast("تم تسليم المهمة بنجاح.", "success");
            await load();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function openReturnModal(submissionId) {
    openModal(
      "إرجاع التسليم للتعديل",
      `
        <form id="td-ret-form" class="stack-md">
          <div id="td-ret-err"></div>
          <div class="field"><label class="label">سبب الإرجاع والملاحظات</label><textarea class="textarea" name="notes" rows="3" required placeholder="اكتب التعديلات المطلوبة..."></textarea></div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="td-ret-cancel">إلغاء</button>
            <button type="submit" class="btn btn-danger">إرجاع</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#td-ret-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#td-ret-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await apiRequest(`/submissions/${submissionId}/return`, {
              method: "POST",
              body: JSON.stringify({ notes: String(fd.get("notes") || "").trim() }),
            });
            closeModal();
            showToast("تم إرجاع التسليم.", "success");
            await load();
          } catch (err) {
            slot.querySelector("#td-ret-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function render() {
    const task = details.task;
    const assignments = task.assignments || [];
    const subsMap = details.submissions_by_assignment || {};
    const histMap = details.history_by_assignment || {};
    const comments = details.comments || [];
    const canMark = details.can_mark_completion;
    const canHead = details.can_rate_head;
    const canHr = details.can_rate_hr;
    const scores = details.task_scores || [];
    const evaluable = details.evaluable_members || [];

    const headScoreByMem = new Map(scores.filter((s) => s.kind === "HEAD").map((s) => [String(s.member), s]));
    const hrScoreByMem = new Map(scores.filter((s) => s.kind === "HR").map((s) => [String(s.member), s]));

    container.innerHTML = `
      <div class="stack-lg">
        <div class="row-between" style="flex-wrap:wrap;gap:10px">
          <button type="button" class="btn btn-ghost btn-sm" id="td-back">${icon("arrowRight", 15)} العودة للمهام</button>
          ${canEdit || isVP ? `<button type="button" class="btn btn-secondary btn-sm" id="td-edit-btn">${icon("edit", 15)} ${isVP ? "اقتراح تعديل للرئيس" : "تعديل المهمة"}</button>` : ""}
        </div>

        <div class="card">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h1 class="page-title">${esc(task.title)}</h1>
            ${statusBadge(task.overall_status)}
            ${task.is_overdue ? badge("متأخرة", "orange") : ""}
          </div>
          ${task.description ? `<p style="margin:10px 0 0;color:var(--text-secondary)">${esc(task.description)}</p>` : ""}
          <div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);font-size:13px;color:var(--text-muted)">
            <span>التيم: <strong style="color:var(--text-main)">${esc(task.team_name)} (${esc(task.team_code)})</strong></span>
            <span>الموعد النهائي: <strong style="color:var(--text-main)">${esc(fmtDateTime(task.deadline))}</strong></span>
            ${task.event_title ? `<span>الفعالية: <strong style="color:var(--text-main)">${esc(task.event_title)}</strong></span>` : ""}
            <span>أنشأها: <strong style="color:var(--text-main)">${esc(task.created_by_name || "—")}</strong></span>
            <span>فترة التقييم: <strong style="color:var(--brand)">${esc(details.scoring_period?.name || "—")}</strong></span>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">التسليمات ومتابعة التنفيذ (${assignments.length})</h2></div>
          ${
            !assignments.length
              ? `<div style="color:var(--text-muted);font-size:13.5px">لا توجد تكليفات معيّنة لك/لهذه المهمة حالياً.</div>`
              : `<div class="stack-md">
                  ${assignments
                    .map((a) => {
                      const isMine = String(a.assignee) === String(user?.id) && can("task.submit");
                      const subs = subsMap[String(a.id)] || [];
                      const hist = histMap[String(a.id)] || [];
                      return `
                        <div style="border:1px solid var(--border);border-radius:12px;padding:14px 16px;background:var(--bg-subtle)">
                          <div class="row-between" style="flex-wrap:wrap;gap:10px">
                            <div style="display:flex;align-items:center;gap:10px">
                              <strong>${esc(a.assignee_name)}</strong>
                              ${statusBadge(a.status)}
                              <span style="font-size:12px;color:var(--text-muted)">تعيين: ${esc(fmtDateTime(a.assigned_at))}</span>
                            </div>
                            <div class="row" style="gap:6px;flex-wrap:wrap">
                              ${isMine && a.status === "NEW" ? `<button type="button" class="btn btn-secondary btn-sm btn-start-assign" data-id="${esc(a.id)}">بدء العمل</button>` : ""}
                              ${isMine ? `<button type="button" class="btn btn-primary btn-sm btn-open-submit" data-id="${esc(a.id)}">${icon("upload", 14)} تسليم / رفع نسخة</button>` : ""}
                              ${
                                canMark
                                  ? `
                                    <select class="select td-mark-status" data-id="${esc(a.id)}" style="width:auto;padding:5px 10px;font-size:12.5px">
                                      <option value="NEW" ${a.status === "NEW" ? "selected" : ""}>جديدة</option>
                                      <option value="IN_PROGRESS" ${a.status === "IN_PROGRESS" ? "selected" : ""}>قيد التنفيذ</option>
                                      <option value="RETURNED" ${a.status === "RETURNED" ? "selected" : ""}>مرتجعة</option>
                                      <option value="ACCEPTED" ${a.status === "ACCEPTED" ? "selected" : ""}>تم التنفيذ (عمل ميداني / مقبول)</option>
                                    </select>
                                    <button type="button" class="btn btn-secondary btn-sm btn-save-mark" data-id="${esc(a.id)}">تحديث الحالة</button>
                                  `
                                  : ""
                              }
                            </div>
                          </div>

                          ${
                            subs.length
                              ? `<div class="stack-sm" style="margin-top:12px">
                                  ${subs
                                    .map(
                                      (s) => `
                                      <div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:10px;padding:10px 12px">
                                        <div class="row-between" style="flex-wrap:wrap;gap:8px">
                                          <div style="font-size:13px">
                                            <strong>نسخة #${esc(s.version)}</strong> · ${esc(fmtDateTime(s.submitted_at))}
                                            ${s.is_late ? badge("متأخر", "orange") : badge("في الموعد", "emerald")}
                                            ${s.original_name ? `· <span style="color:var(--brand)">${esc(s.original_name)}</span>` : ""}
                                          </div>
                                          <div class="row" style="gap:6px">
                                            ${s.has_file ? `<button type="button" class="btn btn-ghost btn-sm btn-dl-sub" data-id="${esc(s.id)}" data-name="${esc(s.original_name || "submission")}">${icon("download", 14)} تحميل الملف</button>` : ""}
                                            ${s.link ? `<a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">فتح الرابط</a>` : ""}
                                            ${
                                              canMark && a.status !== "ACCEPTED"
                                                ? `<button type="button" class="btn btn-primary btn-sm btn-accept-sub" data-id="${esc(s.id)}">اعتماد</button>
                                                   <button type="button" class="btn btn-danger btn-sm btn-return-sub" data-id="${esc(s.id)}">إرجاع</button>`
                                                : ""
                                            }
                                          </div>
                                        </div>
                                        ${s.note ? `<div style="font-size:12.5px;color:var(--text-secondary);margin-top:5px">${esc(s.note)}</div>` : ""}
                                        ${
                                          (s.reviews || []).length
                                            ? `<div style="margin-top:6px;font-size:12px;color:var(--text-muted)">
                                                ${s.reviews
                                                  .map((r) => `<div>• مراجعة <strong>${esc(r.reviewer_name)}</strong>: ${esc(r.decision === "ACCEPT" ? "اعتماد" : "إرجاع")} ${r.notes ? `— ${esc(r.notes)}` : ""}</div>`)
                                                  .join("")}
                                              </div>`
                                            : ""
                                        }
                                      </div>
                                    `
                                    )
                                    .join("")}
                                </div>`
                              : `<div style="margin-top:8px;font-size:12.5px;color:var(--text-muted)">لا توجد تسليمات مرفوعة بعد.</div>`
                          }

                          ${
                            hist.length
                              ? `<details style="margin-top:8px;font-size:12px;color:var(--text-muted)">
                                  <summary style="cursor:pointer">سجل تغير الحالة (${hist.length})</summary>
                                  <div style="margin-top:5px">
                                    ${hist
                                      .map((h) => `<div>• ${esc(fmtDateTime(h.changed_at))}: ${esc(h.from_status || "—")} ← ${esc(h.to_status)} (${esc(h.changed_by_name || "")})</div>`)
                                      .join("")}
                                  </div>
                                </details>`
                              : ""
                          }
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
          }
        </div>

        ${
          canHead || canHr
            ? `<div class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">تقييم الأداء على المهمة (${esc(details.scoring_period?.name || "الشهر الحالي")})</h2>
                    <div class="page-subtitle">تُضاف الدرجات تلقائياً إلى نظام السكور والتقييمات دون تقييم الاستشاريين</div>
                  </div>
                </div>
                <div id="td-score-msg"></div>
                ${
                  canHead
                    ? `<div style="margin-bottom:18px">
                        <h3 style="font-size:14.5px;font-weight:700;margin:0 0 10px;color:var(--brand)">درجات الهيد على المهمة (الحد الشهري للهيد: 40 درجة)</h3>
                        <div class="table-wrap">
                          <table class="table">
                            <thead><tr><th>العضو</th><th>النقاط</th><th>ملاحظة</th></tr></thead>
                            <tbody>
                              ${evaluable
                                .map((m) => {
                                  const existing = headScoreByMem.get(String(m.id));
                                  return `
                                    <tr class="head-score-row" data-member="${esc(m.id)}">
                                      <td><strong>${esc(m.full_name)}</strong></td>
                                      <td style="width:140px"><input class="input hs-pts" type="number" min="0" max="40" step="0.5" value="${existing ? esc(existing.points) : ""}" placeholder="0" /></td>
                                      <td><input class="input hs-note" value="${existing ? esc(existing.note || "") : ""}" placeholder="ملاحظة اختيارية..." /></td>
                                    </tr>
                                  `;
                                })
                                .join("")}
                            </tbody>
                          </table>
                        </div>
                        <div class="row-end" style="margin-top:10px"><button type="button" class="btn btn-primary btn-sm" id="btn-save-head-scores">حفظ درجات الهيد</button></div>
                      </div>`
                    : ""
                }
                ${
                  canHr
                    ? `<div>
                        <h3 style="font-size:14.5px;font-weight:700;margin:0 0 10px;color:var(--tone-cyan)">درجات الـ HR على المهمة (5 ديدلاين + 5 جودة = 10 للمهمة)</h3>
                        <div class="table-wrap">
                          <table class="table">
                            <thead><tr><th>العضو</th><th>الديدلاين (0-5)</th><th>الجودة (0-5)</th><th>ملاحظة</th></tr></thead>
                            <tbody>
                              ${evaluable
                                .map((m) => {
                                  const existing = hrScoreByMem.get(String(m.id));
                                  const defaultDl = existing ? existing.deadline_points : (m.submitted_on_time ? 5 : "");
                                  const defaultQl = existing ? existing.quality_points : "";
                                  return `
                                    <tr class="hr-score-row" data-member="${esc(m.id)}">
                                      <td>
                                        <strong>${esc(m.full_name)}</strong>
                                        ${m.submitted_on_time ? `<div style="font-size:11px;color:var(--tone-emerald)">سلم قبل الديدلاين</div>` : m.has_submission ? `<div style="font-size:11px;color:var(--tone-amber)">تسليم متأخر</div>` : `<div style="font-size:11px;color:var(--text-muted)">لم يسلم بعد</div>`}
                                      </td>
                                      <td style="width:120px"><input class="input hr-dl-pts" type="number" min="0" max="5" step="0.5" value="${esc(defaultDl)}" placeholder="0-5" /></td>
                                      <td style="width:120px"><input class="input hr-ql-pts" type="number" min="0" max="5" step="0.5" value="${esc(defaultQl)}" placeholder="0-5" /></td>
                                      <td><input class="input hr-note" value="${existing ? esc(existing.note || "") : ""}" placeholder="ملاحظة اختيارية..." /></td>
                                    </tr>
                                  `;
                                })
                                .join("")}
                            </tbody>
                          </table>
                        </div>
                        <div class="row-end" style="margin-top:10px"><button type="button" class="btn btn-primary btn-sm" id="btn-save-hr-scores">حفظ درجات الـ HR</button></div>
                      </div>`
                    : ""
                }
              </div>`
            : ""
        }

        <div class="card">
          <div class="card-header"><h2 class="card-title">التعليقات والنقاش (${comments.length})</h2></div>
          <div class="stack-sm" style="margin-bottom:14px">
            ${
              comments.length
                ? comments
                    .map(
                      (c) => `
                      <div style="padding:10px 14px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border)">
                        <div class="row-between">
                          <strong style="font-size:13px">${esc(c.author_name)}</strong>
                          <div class="row" style="gap:8px">
                            <span style="font-size:11.5px;color:var(--text-muted)">${esc(fmtDateTime(c.created_at))}</span>
                            ${
                              String(c.author) === String(user?.id) || isPresidentLike(user)
                                ? `<button type="button" class="btn btn-ghost btn-sm btn-del-comment" data-id="${esc(c.id)}">${icon("trash", 13, "var(--tone-rose)")}</button>`
                                : ""
                            }
                          </div>
                        </div>
                        <div style="font-size:13.5px;margin-top:5px">${esc(c.body)}</div>
                      </div>
                    `
                    )
                    .join("")
                : `<div style="color:var(--text-muted);font-size:13px">لا توجد تعليقات بعد.</div>`
            }
          </div>
          ${
            canComment
              ? `<form id="td-comment-form" class="row" style="gap:8px">
                  <input class="input" name="body" required placeholder="أضف تعليقاً أو استفساراً..." style="flex:1" />
                  <button type="submit" class="btn btn-primary">إرسال</button>
                </form>`
              : ""
          }
        </div>
      </div>
    `;

    container.querySelector("#td-back")?.addEventListener("click", () => navigate("/tasks"));
    container.querySelector("#td-edit-btn")?.addEventListener("click", openEditModal);

    container.querySelectorAll(".btn-start-assign").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/assignments/${btn.dataset.id}/start`, { method: "POST" });
          await load();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelectorAll(".btn-open-submit").forEach((btn) => {
      btn.addEventListener("click", () => {
        const assign = assignments.find((x) => String(x.id) === String(btn.dataset.id));
        if (assign) openSubmitModal(assign);
      });
    });

    container.querySelectorAll(".btn-save-mark").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const aid = btn.dataset.id;
        const sel = container.querySelector(`.td-mark-status[data-id="${aid}"]`);
        try {
          await apiRequest(`/tasks/${taskId}/mark-completion`, {
            method: "POST",
            body: JSON.stringify({ records: [{ assignment_id: aid, status: sel.value }] }),
          });
          showToast("تم تحديث حالة الإنجاز.", "success");
          await load();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelectorAll(".btn-dl-sub").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await downloadProtected(`/submissions/${btn.dataset.id}/download`, btn.dataset.name);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelectorAll(".btn-accept-sub").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/submissions/${btn.dataset.id}/accept`, { method: "POST", body: JSON.stringify({ notes: "" }) });
          showToast("تم اعتماد التسليم.", "success");
          await load();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelectorAll(".btn-return-sub").forEach((btn) => {
      btn.addEventListener("click", () => openReturnModal(btn.dataset.id));
    });

    container.querySelector("#btn-save-head-scores")?.addEventListener("click", async () => {
      const records = [];
      container.querySelectorAll(".head-score-row").forEach((row) => {
        const ptsRaw = row.querySelector(".hs-pts")?.value;
        if (ptsRaw !== "" && ptsRaw !== undefined) {
          records.push({ member: row.dataset.member, points: Number(ptsRaw), note: row.querySelector(".hs-note")?.value || "" });
        }
      });
      if (!records.length) return;
      try {
        await apiRequest(`/tasks/${taskId}/score-head`, { method: "POST", body: JSON.stringify({ records }) });
        showToast("تم حفظ درجات الهيد وإضافتها لنظام السكور.", "success");
        await load();
      } catch (err) {
        container.querySelector("#td-score-msg").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      }
    });

    container.querySelector("#btn-save-hr-scores")?.addEventListener("click", async () => {
      const records = [];
      container.querySelectorAll(".hr-score-row").forEach((row) => {
        const dlRaw = row.querySelector(".hr-dl-pts")?.value;
        const qlRaw = row.querySelector(".hr-ql-pts")?.value;
        if ((dlRaw !== "" && dlRaw !== undefined) || (qlRaw !== "" && qlRaw !== undefined)) {
          records.push({
            member: row.dataset.member,
            deadline_points: Number(dlRaw || 0),
            quality_points: Number(qlRaw || 0),
            note: row.querySelector(".hr-note")?.value || "",
          });
        }
      });
      if (!records.length) return;
      try {
        await apiRequest(`/tasks/${taskId}/score-hr`, { method: "POST", body: JSON.stringify({ records }) });
        showToast("تم حفظ درجات الـ HR وإضافتها لنظام السكور.", "success");
        await load();
      } catch (err) {
        container.querySelector("#td-score-msg").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      }
    });

    container.querySelector("#td-comment-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await apiRequest(`/tasks/${taskId}/comments`, {
          method: "POST",
          body: JSON.stringify({ body: String(fd.get("body") || "").trim() }),
        });
        await load();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    container.querySelectorAll(".btn-del-comment").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/comments/${btn.dataset.id}`, { method: "DELETE" });
          await load();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  await load();
}
