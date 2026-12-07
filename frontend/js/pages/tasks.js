import { apiRequest, fetchAllPages } from "../api.js";
import { authState, can, isPresidentLike } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import {
  badge,
  closeModal,
  emptyState,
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

export async function renderTasksPage(container) {
  const user = authState.user;
  const isVP = user?.role === "VICE_PRESIDENT";
  const canCreate = can("task.create") || isVP;
  const canEdit = can("task.edit");
  const canArchive = can("task.archive");
  const canViewUsers = can("user.view");

  let teams = [];
  let events = [];
  let users = [];
  let tasks = [];
  let filterTeam = "";
  let filterStatus = "";
  let showArchived = false;
  let search = "";

  container.innerHTML = loadingBox();

  try {
    const [teamsRes, evRes, usersRes] = await Promise.all([
      fetchAllPages("/teams/").catch(() => ({ results: [] })),
      fetchAllPages("/events/").catch(() => ({ results: [] })),
      canViewUsers ? fetchAllPages("/users/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
    ]);
    teams = teamsRes.results || [];
    events = evRes.results || [];
    users = usersRes.results || [];
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    return;
  }

  async function loadTasks() {
    const params = new URLSearchParams();
    if (filterTeam) params.set("team", filterTeam);
    if (filterStatus) params.set("status", filterStatus);
    params.set("is_archived", showArchived ? "true" : "false");
    if (search.trim()) params.set("search", search.trim());
    const res = await apiRequest(`/tasks/?${params.toString()}`);
    tasks = res.results || [];
    render();
  }

  function openTaskFormModal(task = null) {
    const isEdit = Boolean(task);
    const defaultTeamId = task?.team || user?.team || (teams[0]?.id || "");
    const existingAssigneeIds = new Set((task?.assignments || []).map((a) => String(a.assignee)));

    openModal(
      isVP ? (isEdit ? "اقتراح تعديل مهمة (يُرسل للرئيس)" : "اقتراح مهمة جديدة (يُرسل للرئيس)") : isEdit ? "تعديل المهمة" : "إنشاء مهمة جديدة",
      `
        <form id="task-modal-form" class="stack-md">
          <div id="task-modal-err"></div>
          ${isVP ? `<div class="alert alert-info">سيُرسل هذا الطلب إلى رئيس الاتحاد لاعتماده قبل التنفيذ.</div>` : ""}
          <div class="field">
            <label class="label">عنوان المهمة</label>
            <input class="input" name="title" required value="${esc(task?.title || "")}" placeholder="مثال: تجهيز خطة الشهر" />
          </div>
          <div class="field">
            <label class="label">الوصف والتعليمات</label>
            <textarea class="textarea" name="description" rows="3" placeholder="تفاصيل المهمة المطلوبة...">${esc(task?.description || "")}</textarea>
          </div>
          <div class="grid-2">
            <div class="field">
              <label class="label">التيم</label>
              <select class="select" name="team" id="task-form-team" ${!(isPresidentLike(user) || user?.role === "VICE_PRESIDENT") ? "disabled" : ""}>
                ${teams
                  .map(
                    (t) =>
                      `<option value="${esc(t.id)}" ${String(t.id) === String(defaultTeamId) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`
                  )
                  .join("")}
              </select>
            </div>
            <div class="field">
              <label class="label">الفعالية المرتبطة (اختياري)</label>
              <select class="select" name="event">
                <option value="">بدون فعالية</option>
                ${events
                  .map(
                    (ev) =>
                      `<option value="${esc(ev.id)}" ${String(ev.id) === String(task?.event || "") ? "selected" : ""}>${esc(ev.title)}</option>`
                  )
                  .join("")}
              </select>
            </div>
          </div>
          <div class="field">
            <label class="label">الموعد النهائي للتسليم</label>
            <input class="input" type="datetime-local" name="deadline" required value="${esc(toLocalInputValue(task?.deadline))}" />
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer;padding:10px 12px;border-radius:10px;background:var(--bg-subtle)">
            <input type="checkbox" name="assign_whole_team" id="task-whole-team" ${!isEdit ? "checked" : ""} />
            <span>تعيين المهمة تلقائياً لأعضاء التيم فقط (دون الهيد والفايس والاستشاري والـ HR)</span>
          </label>
          <div class="field" id="task-assignees-wrap">
            <label class="label">أو اختيار أعضاء محددين</label>
            <div id="task-assignees-list" class="grid-2" style="max-height:170px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:10px"></div>
          </div>
          ${
            isVP
              ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>`
              : ""
          }
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="task-modal-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : isEdit ? "حفظ التعديلات" : "إنشاء المهمة"}</button>
          </div>
        </form>
      `,
      (slot) => {
        const teamSel = slot.querySelector("#task-form-team");
        const wholeCb = slot.querySelector("#task-whole-team");
        const listEl = slot.querySelector("#task-assignees-list");
        const wrapEl = slot.querySelector("#task-assignees-wrap");

        function renderMembersCheckboxes() {
          const tId = teamSel?.value || defaultTeamId;
          const teamMembers = users.filter(
            (u) => String(u.team) === String(tId) && u.is_active && !u.is_frozen && u.role === "MEMBER"
          );
          wrapEl.style.display = wholeCb.checked ? "none" : "flex";
          if (!canViewUsers) {
            listEl.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted)">استخدم خيار تعيين التيم بالكامل.</div>`;
            return;
          }
          if (!teamMembers.length) {
            listEl.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted)">لا يوجد أعضاء (MEMBER) نشطون في هذا التيم.</div>`;
            return;
          }
          listEl.innerHTML = teamMembers
            .map(
              (m) => `
              <label style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer">
                <input type="checkbox" name="assignees" value="${esc(m.id)}" ${existingAssigneeIds.has(String(m.id)) ? "checked" : ""} />
                <span>${esc(m.full_name)}</span>
              </label>
            `
            )
            .join("");
        }

        renderMembersCheckboxes();
        teamSel?.addEventListener("change", renderMembersCheckboxes);
        wholeCb?.addEventListener("change", renderMembersCheckboxes);
        slot.querySelector("#task-modal-cancel")?.addEventListener("click", closeModal);

        slot.querySelector("#task-modal-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#task-modal-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          const teamId = isPresidentLike(user) || user?.role === "VICE_PRESIDENT" ? fd.get("team") : defaultTeamId;
          const payload = {
            title: String(fd.get("title") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            team: teamId,
            event: fd.get("event") || null,
            deadline: new Date(String(fd.get("deadline"))).toISOString(),
            assign_whole_team: wholeCb.checked,
          };
          if (!wholeCb.checked) {
            payload.assignees = Array.from(slot.querySelectorAll('input[name="assignees"]:checked')).map((c) => c.value);
          }
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: isEdit ? "UPDATE" : "CREATE",
                  target_model: "tasks.Task",
                  ...(isEdit ? { target_object_id: task.id } : {}),
                  payload,
                  reason: String(fd.get("reason") || "").trim(),
                }),
              });
              closeModal();
              showToast("تم إرسال طلب المهمة إلى رئيس الاتحاد للموافقة.", "success");
              return;
            }
            if (isEdit) {
              await apiRequest(`/tasks/${task.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/tasks/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            showToast(isEdit ? "تم تحديث المهمة بنجاح." : "تم إنشاء المهمة بنجاح.", "success");
            await loadTasks();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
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
            <div class="page-icon">${icon("tasks", 20)}</div>
            <div>
              <h1 class="page-title">المهام والتسليمات</h1>
              <div class="page-subtitle">متابعة مهام التيمات، تسليمات الأعضاء، الأعمال الميدانية، والتقييم</div>
            </div>
          </div>
          ${canCreate ? `<button type="button" class="btn btn-primary" id="btn-add-task">${icon("plus", 16)} ${isVP ? "اقتراح مهمة للرئيس" : "مهمة جديدة"}</button>` : ""}
        </div>

        <div class="card">
          <div class="row-between" style="flex-wrap:wrap;gap:10px">
            <div class="row" style="flex-wrap:wrap;gap:10px;flex:1">
              <input class="input" id="tasks-search" placeholder="ابحث بعنوان المهمة..." value="${esc(search)}" style="max-width:240px" />
              ${
                teams.length > 1 && (isPresidentLike(user) || ["VICE_PRESIDENT", "HEAD_HR", "HR_MONITOR"].includes(user?.role))
                  ? `<select class="select" id="tasks-filter-team" style="max-width:200px">
                      <option value="">كل التيمات</option>
                      ${teams
                        .map(
                          (t) =>
                            `<option value="${esc(t.id)}" ${String(t.id) === String(filterTeam) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`
                        )
                        .join("")}
                    </select>`
                  : ""
              }
              <select class="select" id="tasks-filter-status" style="max-width:170px">
                <option value="">كل الحالات</option>
                <option value="NEW" ${filterStatus === "NEW" ? "selected" : ""}>جديدة</option>
                <option value="IN_PROGRESS" ${filterStatus === "IN_PROGRESS" ? "selected" : ""}>قيد التنفيذ</option>
                <option value="SUBMITTED" ${filterStatus === "SUBMITTED" ? "selected" : ""}>تم التسليم</option>
                <option value="RETURNED" ${filterStatus === "RETURNED" ? "selected" : ""}>مرتجعة</option>
                <option value="ACCEPTED" ${filterStatus === "ACCEPTED" ? "selected" : ""}>مقبولة</option>
              </select>
            </div>
            ${
              user?.is_superuser || user?.role !== "MEMBER"
                ? `<label style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer">
                    <input type="checkbox" id="tasks-show-archived" ${showArchived ? "checked" : ""} />
                    <span>عرض المؤرشفة</span>
                  </label>`
                : ""
            }
          </div>
        </div>

        ${
          !tasks.length
            ? emptyState("لا توجد مهام مطابقة", "جرّب تغيير الفلاتر أو انتظار تكليفات التيم", icon("tasks", 22))
            : `<div class="stack-md">
                ${tasks
                  .map((t) => {
                    const totalAssign = (t.assignments || []).length;
                    const doneAssign = (t.assignments || []).filter((a) => a.status === "ACCEPTED").length;
                    const subAssign = (t.assignments || []).filter((a) => a.status === "SUBMITTED").length;
                    return `
                      <div class="card" style="padding:16px 20px">
                        <div class="row-between" style="align-items:flex-start">
                          <div style="min-width:0;flex:1">
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                              <a href="/tasks/${esc(t.id)}" data-link="/tasks/${esc(t.id)}" style="font-size:16px;font-weight:800;color:var(--text-main)">
                                ${esc(t.title)}
                              </a>
                              ${statusBadge(t.overall_status)}
                              ${t.is_overdue ? badge("متأخرة", "orange") : ""}
                              ${t.is_archived ? badge("مؤرشفة", "amber") : ""}
                            </div>
                            ${t.description ? `<p style="margin:6px 0 0;font-size:13.5px;color:var(--text-secondary)">${esc(t.description)}</p>` : ""}
                            <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:10px;font-size:12.5px;color:var(--text-muted)">
                              <span>التيم: <strong>${esc(t.team_code || t.team_name)}</strong></span>
                              <span>الموعد النهائي: <strong>${esc(fmtDateTime(t.deadline))}</strong></span>
                              ${t.event_title ? `<span>الفعالية: <strong>${esc(t.event_title)}</strong></span>` : ""}
                              ${user?.is_superuser || user?.role !== "MEMBER" ? `<span>المعيّنون: <strong>${totalAssign}</strong> (مقبول ${doneAssign} · قيد المراجعة ${subAssign})</span>` : ""}
                            </div>
                          </div>
                          <div class="row" style="gap:6px;flex-shrink:0">
                            <a href="/tasks/${esc(t.id)}" data-link="/tasks/${esc(t.id)}" class="btn btn-secondary btn-sm">التفاصيل والتسليم</a>
                            ${(canEdit || isVP) && !t.is_archived ? `<button type="button" class="btn btn-ghost btn-sm btn-edit-task" data-id="${esc(t.id)}">${icon("edit", 15)}</button>` : ""}
                            ${canArchive && !t.is_archived ? `<button type="button" class="btn btn-ghost btn-sm btn-archive-task" data-id="${esc(t.id)}" title="أرشفة">${icon("trash", 15, "var(--tone-rose)")}</button>` : ""}
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll("[data-link]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(el.getAttribute("data-link"));
      });
    });

    container.querySelector("#btn-add-task")?.addEventListener("click", () => openTaskFormModal(null));
    container.querySelector("#tasks-filter-team")?.addEventListener("change", (e) => {
      filterTeam = e.target.value;
      loadTasks();
    });
    container.querySelector("#tasks-filter-status")?.addEventListener("change", (e) => {
      filterStatus = e.target.value;
      loadTasks();
    });
    container.querySelector("#tasks-show-archived")?.addEventListener("change", (e) => {
      showArchived = e.target.checked;
      loadTasks();
    });

    let searchTimer = null;
    container.querySelector("#tasks-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadTasks, 280);
    });

    container.querySelectorAll(".btn-edit-task").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = tasks.find((x) => String(x.id) === String(btn.dataset.id));
        if (t) openTaskFormModal(t);
      });
    });

    container.querySelectorAll(".btn-archive-task").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("أرشفة هذه المهمة؟")) return;
        try {
          await apiRequest(`/tasks/${btn.dataset.id}/archive/`, { method: "POST" });
          showToast("تمت أرشفة المهمة.", "success");
          await loadTasks();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  await loadTasks();
}
