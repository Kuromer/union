import { apiRequest, fetchAllPages } from "../api.js";
import { authState, can, isPresidentLike, isSuperuser } from "../auth.js";
import { openHRAssignmentModal } from "../hrAssignModal.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, closeModal, emptyState, esc, loadingBox, openModal, showToast } from "../ui.js";

const ALL_ROLES = [
  ["MEMBER", "عضو"],
  ["VICE", "نائب رئيس تيم (Vice)"],
  ["CONSULTANT", "استشاري تيم"],
  ["HEAD", "رئيس تيم (Head)"],
  ["HR_MONITOR", "مراقب HR"],
  ["HEAD_HR", "رئيس لجنة HR"],
  ["VICE_PRESIDENT", "نائب رئيس الاتحاد"],
  ["PRESIDENT", "رئيس الاتحاد"],
];

export async function renderUsersTeamsPage(container) {
  const me = authState.user;
  const role = me?.role;
  const isSuper = isSuperuser(me);
  const isPresident = isPresidentLike(me);
  const isHeadHR = role === "HEAD_HR";
  const isConsultant = role === "CONSULTANT";
  const isHead = role === "HEAD";
  const isVP = role === "VICE_PRESIDENT";

  const canCreateUser = can("user.create") || isVP;
  const canEditUser = can("user.edit") || isVP;
  const canFreeze = can("user.freeze") || isVP;
  const canManageTeams = can("team.manage") || isVP;
  const canManageHR = isSuper || isPresident || isVP || isHeadHR || can("hr.assign");
  const canResetPwd = isPresident || isConsultant;
  const userActionsNeedCR = isHeadHR || isVP;

  let activeTab = "users";
  let users = [];
  let hrMonitorUsers = [];
  let teams = [];
  let hrAssignments = [];
  let search = "";
  let teamFilter = "";
  let roleFilter = "";

  container.innerHTML = loadingBox();

  function assignableRoles() {
    if (isSuper) return ALL_ROLES;
    if (isPresident || isVP) return ALL_ROLES.filter(([v]) => v !== "PRESIDENT" && v !== "VICE_PRESIDENT");
    if (isHeadHR) return ALL_ROLES.filter(([v]) => !["PRESIDENT", "VICE_PRESIDENT", "CONSULTANT"].includes(v));
    if (isConsultant) return ALL_ROLES.filter(([v]) => ["MEMBER", "VICE", "HEAD"].includes(v));
    return ALL_ROLES.filter(([v]) => ["MEMBER", "VICE"].includes(v));
  }

  function canTouchTarget(target) {
    if (String(target.id) === String(me?.id)) return false;
    if (isPresident) return true;
    if (isVP) return !["PRESIDENT", "VICE_PRESIDENT"].includes(target.role);
    if (isHeadHR) return !["PRESIDENT", "VICE_PRESIDENT", "CONSULTANT"].includes(target.role);
    if (isConsultant || isHead) {
      return (
        String(target.team) === String(me?.team) &&
        !["PRESIDENT", "VICE_PRESIDENT", "CONSULTANT", "HEAD_HR"].includes(target.role)
      );
    }
    return false;
  }

  async function loadAll() {
    const uParams = new URLSearchParams();
    if (search.trim()) uParams.set("search", search.trim());
    if (teamFilter) uParams.set("team", teamFilter);
    if (roleFilter) uParams.set("role", roleFilter);

    try {
      const [uRes, hrUsersRes, tRes, hrRes] = await Promise.all([
        fetchAllPages(`/users/?${uParams.toString()}`),
        canManageHR ? fetchAllPages("/users/?role=HR_MONITOR&is_active=true").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
        fetchAllPages(`/teams/${isPresident ? "?include_inactive=true" : ""}`),
        canManageHR ? fetchAllPages("/hr-assignments/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
      ]);
      users = uRes.results || [];
      hrMonitorUsers = hrUsersRes.results || [];
      teams = tRes.results || [];
      hrAssignments = hrRes.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openUserModal(u = null) {
    const isEdit = Boolean(u);
    const rolesList = assignableRoles();
    const lockTeam = isConsultant || isHead;
    const defaultTeam = u?.team || (lockTeam ? me?.team : teams[0]?.id || "");

    openModal(
      isEdit ? `تعديل بيانات ${u.full_name}` : "إضافة عضو جديد",
      `
        <form id="usr-form" class="stack-md">
          <div id="usr-err"></div>
          ${userActionsNeedCR ? `<div class="alert alert-info">أي إضافة أو تعديل على الأعضاء يُرسل لرئيس الاتحاد للموافقة قبل التنفيذ.</div>` : ""}
          ${
            !isEdit
              ? `<div class="grid-2">
                  <div class="field"><label class="label">اسم المستخدم (Username)</label><input class="input" name="username" required /></div>
                  <div class="field">
                    <label class="label">كلمة المرور الأولية (المؤقتة)</label>
                    <input class="input" type="password" name="password" required minlength="8" placeholder="8 أحرف فأكثر" />
                    <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px">سيُطلب من المستخدم تغييرها فور أول تسجيل دخول.</div>
                  </div>
                </div>`
              : ""
          }
          <div class="grid-2">
            <div class="field"><label class="label">الاسم الكامل</label><input class="input" name="full_name" required value="${esc(u?.full_name || "")}" /></div>
            <div class="field"><label class="label">البريد الإلكتروني</label><input class="input" type="email" name="email" ${!isEdit || u?.email ? "required" : ""} value="${esc(u?.email || "")}" placeholder="${isEdit && !u?.email ? "اتركه فارغاً لعدم تغييره" : ""}" /></div>
          </div>
          <div class="grid-3">
            <div class="field"><label class="label">رقم الهاتف</label><input class="input" name="phone" value="${esc(u?.phone || "")}" /></div>
            <div class="field">
              <label class="label">الدور</label>
              <select class="select" name="role">
                ${rolesList.map(([val, lbl]) => `<option value="${val}" ${u?.role === val ? "selected" : ""}>${lbl}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label class="label">التيم</label>
              <select class="select" name="team" ${lockTeam ? "disabled" : ""}>
                <option value="">بدون تيم</option>
                ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(defaultTeam) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
              </select>
            </div>
          </div>
          ${userActionsNeedCR ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>` : ""}
          ${
            isSuper && isEdit
              ? `<label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                  <input type="checkbox" name="is_active" ${u?.is_active ? "checked" : ""} />
                  <span>الحساب نشط (مفعّل)</span>
                </label>`
              : ""
          }
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="usr-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${userActionsNeedCR ? "إرسال طلب للرئيس" : isEdit ? "حفظ التعديلات" : "إنشاء الحساب"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#usr-cancel")?.addEventListener("click", closeModal);
        if (!lockTeam) {
          const roleSel = slot.querySelector('select[name="role"]');
          const teamSel = slot.querySelector('select[name="team"]');
          roleSel?.addEventListener("change", () => {
            if (["HR_MONITOR", "HEAD_HR"].includes(roleSel.value) && teamSel) {
              const hrTeam = teams.find((t) => String(t.code).toUpperCase() === "HR");
              if (hrTeam) teamSel.value = String(hrTeam.id);
            }
          });
        }
        slot.querySelector("#usr-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(e.target).entries());
          if (lockTeam) payload.team = me.team;
          if (!payload.team) payload.team = null;
          if (isSuper && isEdit) payload.is_active = Boolean(slot.querySelector('input[name="is_active"]')?.checked);
          if (isEdit && !payload.email) delete payload.email;
          if (isEdit && !payload.phone) delete payload.phone;
          try {
            if (isVP) {
              const reason = String(payload.reason || "").trim();
              delete payload.reason;
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: isEdit ? "UPDATE" : "CREATE",
                  target_model: "accounts.User",
                  ...(isEdit ? { target_object_id: u.id } : {}),
                  payload,
                  reason,
                }),
              });
              closeModal();
              showToast(
                isEdit
                  ? "تم إرسال طلب تعديل بيانات العضو إلى رئيس الاتحاد للموافقة قبل التنفيذ."
                  : "تم إرسال طلب إضافة العضو إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                "info"
              );
              await loadAll();
              return;
            }
            const res = isEdit
              ? await apiRequest(`/users/${u.id}/`, { method: "PATCH", body: JSON.stringify(payload) })
              : await apiRequest("/users/", { method: "POST", body: JSON.stringify(payload) });
            closeModal();
            if (res?.pending_approval) {
              showToast(res.detail || "تم إرسال الطلب إلى رئيس الاتحاد للموافقة قبل التنفيذ.", "info");
            } else {
              showToast(isEdit ? "تم تحديث الحساب بنجاح." : "تم إنشاء الحساب بنجاح.", "success");
            }
            await loadAll();
          } catch (err) {
            slot.querySelector("#usr-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function openTeamModal(t = null) {
    const isEdit = Boolean(t);
    openModal(
      isVP ? (isEdit ? "اقتراح تعديل التيم (يُرسل للرئيس)" : "اقتراح تيم جديد (يُرسل للرئيس)") : isEdit ? `تعديل التيم ${t.code}` : "إضافة تيم جديد",
      `
        <form id="tm-form" class="stack-md">
          <div id="tm-err"></div>
          <div class="grid-2">
            <div class="field"><label class="label">كود التيم</label><input class="input" name="code" required value="${esc(t?.code || "")}" placeholder="مثال: Media" /></div>
            <div class="field"><label class="label">اسم التيم</label><input class="input" name="name" required value="${esc(t?.name || "")}" /></div>
          </div>
          <div class="field"><label class="label">الوصف</label><textarea class="textarea" name="description" rows="2">${esc(t?.description || "")}</textarea></div>
          ${
            isSuper && isEdit
              ? `<label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                  <input type="checkbox" name="is_active" ${t?.is_active !== false ? "checked" : ""} />
                  <span>التيم نشط</span>
                </label>`
              : ""
          }
          ${isVP ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب الطلب (يمكنك تركه فارغاً)..." /></div>` : ""}
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="tm-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال للرئيس" : isEdit ? "حفظ" : "إنشاء التيم"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#tm-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#tm-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(e.target).entries());
          const reason = String(payload.reason || "").trim();
          delete payload.reason;
          if (isSuper && isEdit) payload.is_active = Boolean(slot.querySelector('input[name="is_active"]')?.checked);
          try {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: isEdit ? "UPDATE" : "CREATE",
                  target_model: "teams.Team",
                  ...(isEdit ? { target_object_id: t.id } : {}),
                  payload,
                  reason,
                }),
              });
              closeModal();
              showToast("تم إرسال طلب التيم إلى رئيس الاتحاد.", "success");
              return;
            }
            if (isEdit) {
              await apiRequest(`/teams/${t.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/teams/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            showToast("تم حفظ التيم.", "success");
            await loadAll();
          } catch (err) {
            slot.querySelector("#tm-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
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
            <div class="page-icon">${icon("users", 20)}</div>
            <div>
              <h1 class="page-title">الأعضاء والتيمات</h1>
              <div class="page-subtitle">إدارة أعضاء الاتحاد، صلاحياتهم، وتفاصيل كل تيم حسب الضوابط</div>
            </div>
          </div>
          <div class="row" style="gap:8px">
            ${canCreateUser && activeTab === "users" ? `<button type="button" class="btn btn-primary" id="btn-add-user">${icon("plus", 16)} ${userActionsNeedCR ? "طلب إضافة عضو" : "إضافة عضو"}</button>` : ""}
            ${canManageTeams && activeTab === "teams" ? `<button type="button" class="btn btn-primary" id="btn-add-team">${icon("plus", 16)} ${isVP ? "اقتراح تيم" : "تيم جديد"}</button>` : ""}
            ${canManageHR && activeTab === "hr" ? `<button type="button" class="btn btn-primary" id="btn-add-hr">${icon("plus", 16)} تعيين مراقب HR</button>` : ""}
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="flex-wrap:wrap;gap:12px">
            <div class="tabs">
              <button type="button" class="tab ${activeTab === "users" ? "active" : ""}" data-tab="users">الأعضاء (${users.length})</button>
              <button type="button" class="tab ${activeTab === "teams" ? "active" : ""}" data-tab="teams">التيمات (${teams.length})</button>
              ${canManageHR ? `<button type="button" class="tab ${activeTab === "hr" ? "active" : ""}" data-tab="hr">مراقبو HR (${hrAssignments.length})</button>` : ""}
            </div>
            ${
              activeTab === "users"
                ? `<div class="row" style="gap:8px;flex-wrap:wrap">
                    <input class="input" id="usr-search" placeholder="ابحث بالاسم..." value="${esc(search)}" style="max-width:200px" />
                    <select class="select" id="usr-team-f" style="max-width:170px">
                      <option value="">كل التيمات</option>
                      ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(teamFilter) ? "selected" : ""}>${esc(t.code)}</option>`).join("")}
                    </select>
                    <select class="select" id="usr-role-f" style="max-width:170px">
                      <option value="">كل الأدوار</option>
                      ${ALL_ROLES.map(([val, lbl]) => `<option value="${val}" ${roleFilter === val ? "selected" : ""}>${lbl}</option>`).join("")}
                    </select>
                  </div>`
                : ""
            }
          </div>
        </div>

        ${
          activeTab === "hr" && canManageHR
            ? `<div class="card">
                ${
                  !hrAssignments.length
                    ? emptyState("لا توجد تعيينات HR مسجلة", "عيّن مراقب HR لأي تيم من الزر أعلاه", icon("users", 22))
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead><tr><th>مراقب الـ HR</th><th>التيم المراقب</th><th>تاريخ البداية</th><th>الحالة</th><th>إجراء</th></tr></thead>
                          <tbody>
                            ${hrAssignments
                              .map(
                                (a) => `
                                <tr>
                                  <td><strong>${esc(a.hr_user_name)}</strong>${a.hr_username ? `<div style="font-size:11.5px;color:var(--text-muted)">@${esc(a.hr_username)}</div>` : ""}</td>
                                  <td>${badge(esc(a.monitored_team_code), "cyan")} ${esc(a.monitored_team_name)}</td>
                                  <td>${esc(a.start_date || "—")}</td>
                                  <td>${a.is_active ? badge("نشط", "emerald") : badge("متوقف", "orange")}</td>
                                  <td class="row" style="gap:6px">
                                    <button type="button" class="btn btn-ghost btn-sm hr-edit" data-id="${esc(a.id)}" title="تعديل / تغيير التيم أو المراقب">${icon("edit", 14)}</button>
                                    <button type="button" class="btn btn-secondary btn-sm hr-toggle" data-id="${esc(a.id)}" data-active="${a.is_active ? "1" : "0"}">${a.is_active ? "إيقاف" : "تفعيل"}</button>
                                    <button type="button" class="btn btn-ghost btn-sm hr-del" data-id="${esc(a.id)}" title="حذف">${icon("trash", 14, "var(--tone-rose)")}</button>
                                  </td>
                                </tr>
                              `
                              )
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
                }
              </div>`
            : activeTab === "users"
            ? `<div class="card">
                ${
                  !users.length
                    ? emptyState("لا يوجد أعضاء مطابقون", "", icon("users", 22))
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead><tr><th>الاسم</th><th>الدور</th><th>التيم</th><th>التواصل</th><th>الحالة</th><th>إجراءات</th></tr></thead>
                          <tbody>
                            ${users
                              .map((u) => {
                                const allowed = canTouchTarget(u);
                                const monitoredList = u.role === "HR_MONITOR"
                                  ? hrAssignments.filter((a) => a.is_active && String(a.hr_user) === String(u.id))
                                  : [];
                                return `
                                  <tr>
                                    <td><strong>${esc(u.full_name)}</strong>${u.username ? `<div style="font-size:11.5px;color:var(--text-muted)">@${esc(u.username)}</div>` : ""}</td>
                                    <td>${badge(esc(u.role_display || u.role), "violet")}</td>
                                    <td>${u.team ? `<a href="/teams/${esc(u.team)}" data-link="/teams/${esc(u.team)}">${badge(esc(u.team_code), "cyan")}</a>` : `<span style="color:var(--text-muted)">—</span>`}${monitoredList.length ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:2px">يراقب: ${esc(monitoredList.map((m) => m.monitored_team_code).join("، "))}</div>` : ""}</td>
                                    <td style="font-size:12.5px">
                                      ${
                                        !("phone" in u) && !("email" in u)
                                          ? `<span style="color:var(--text-muted)">محجوب للخصوصية</span>`
                                          : `${u.email ? `<div>${esc(u.email)}</div>` : ""}${
                                              u.phone
                                                ? `<div style="color:${u.email ? "var(--text-muted)" : "var(--text-main)"}">${esc(u.phone)}</div>`
                                                : !u.email
                                                  ? `<span style="color:var(--text-muted)">لا يوجد رقم</span>`
                                                  : ""
                                            }`
                                      }
                                    </td>
                                    <td>${!u.is_active ? badge("معطل", "orange") : u.is_frozen ? badge("مجمد", "amber") : badge("نشط", "emerald")}</td>
                                    <td>
                                      <div class="row" style="gap:4px;flex-wrap:wrap">
                                        ${canEditUser && allowed ? `<button type="button" class="btn btn-ghost btn-sm usr-edit" data-id="${esc(u.id)}" title="تعديل">${icon("edit", 14)}</button>` : ""}
                                        ${
                                          canFreeze && allowed
                                            ? u.is_frozen
                                              ? !isHead
                                                ? `<button type="button" class="btn btn-secondary btn-sm usr-unfreeze" data-id="${esc(u.id)}">${userActionsNeedCR ? "طلب فك التجميد" : "فك التجميد"}</button>`
                                                : ""
                                              : `<button type="button" class="btn btn-danger btn-sm usr-freeze" data-id="${esc(u.id)}">${userActionsNeedCR || isHead ? "طلب تجميد" : "تجميد"}</button>`
                                            : ""
                                        }
                                        ${canResetPwd && allowed ? `<button type="button" class="btn btn-ghost btn-sm usr-reset" data-id="${esc(u.id)}" title="تعيين كلمة مرور">${icon("key", 14)}</button>` : ""}
                                        ${canFreeze && allowed && u.is_active ? `<button type="button" class="btn btn-ghost btn-sm usr-deact" data-id="${esc(u.id)}" title="${userActionsNeedCR || isHead ? "طلب حذف/تعطيل" : "تعطيل"}">${icon("trash", 14, "var(--tone-rose)")}</button>` : ""}
                                      </div>
                                    </td>
                                  </tr>
                                `;
                              })
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
                }
              </div>`
            : `<div class="grid-3">
                ${teams
                  .map(
                    (t) => `
                    <div class="card">
                      <div class="row-between" style="align-items:flex-start">
                        <div>
                          ${badge(esc(t.code), "violet")}
                          <h3 style="margin:8px 0 4px;font-size:16px;font-weight:800"><a href="/teams/${esc(t.id)}" data-link="/teams/${esc(t.id)}" style="color:var(--text-main)">${esc(t.name)}</a></h3>
                          <p style="margin:0;font-size:12.5px;color:var(--text-muted)">${esc(t.description || "لا يوجد وصف")}</p>
                        </div>
                        ${canManageTeams ? `<button type="button" class="btn btn-ghost btn-sm tm-edit" data-id="${esc(t.id)}">${icon("edit", 14)}</button>` : ""}
                      </div>
                      <div class="row-between" style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border)">
                        <span style="font-size:12.5px;color:var(--text-muted)">الأعضاء: <strong>${esc(t.member_count ?? 0)}</strong></span>
                        <a href="/teams/${esc(t.id)}" data-link="/teams/${esc(t.id)}" class="btn btn-secondary btn-sm">صفحة التيم</a>
                      </div>
                    </div>
                  `
                  )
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

    container.querySelectorAll(".tab[data-tab]").forEach((t) => {
      t.addEventListener("click", () => {
        activeTab = t.dataset.tab;
        render();
      });
    });

    container.querySelector("#btn-add-user")?.addEventListener("click", () => openUserModal(null));
    container.querySelector("#btn-add-team")?.addEventListener("click", () => openTeamModal(null));
    container.querySelector("#btn-add-hr")?.addEventListener("click", () => {
      openHRAssignmentModal({
        hrUsers: hrMonitorUsers,
        teams,
        hrAssignments,
        onSaved: loadAll,
      });
    });
    container.querySelectorAll(".hr-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const existing = hrAssignments.find((a) => String(a.id) === String(b.dataset.id));
        if (existing) {
          openHRAssignmentModal({
            hrUsers: hrMonitorUsers,
            teams,
            hrAssignments,
            existing,
            onSaved: loadAll,
          });
        }
      });
    });
    container.querySelectorAll(".hr-toggle").forEach((b) => {
      b.addEventListener("click", async () => {
        try {
          await apiRequest(`/hr-assignments/${b.dataset.id}/`, {
            method: "PATCH",
            body: JSON.stringify({ is_active: b.dataset.active !== "1" }),
          });
          await loadAll();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
    container.querySelectorAll(".hr-del").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("حذف تعيين مراقب الـ HR؟")) return;
        try {
          await apiRequest(`/hr-assignments/${b.dataset.id}/`, { method: "DELETE" });
          await loadAll();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelector("#usr-team-f")?.addEventListener("change", (e) => {
      teamFilter = e.target.value;
      loadAll();
    });
    container.querySelector("#usr-role-f")?.addEventListener("change", (e) => {
      roleFilter = e.target.value;
      loadAll();
    });
    let st = null;
    container.querySelector("#usr-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      clearTimeout(st);
      st = setTimeout(loadAll, 280);
    });

    container.querySelectorAll(".usr-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const u = users.find((x) => String(x.id) === String(b.dataset.id));
        if (u) openUserModal(u);
      });
    });

    function openActionReasonModal({ title, notice = "", submitLabel, btnClass = "btn-primary", onSubmit }) {
      openModal(
        title,
        `
          <form id="usr-act-form" class="stack-md">
            <div id="usr-act-err"></div>
            ${notice ? `<div class="alert alert-info">${esc(notice)}</div>` : ""}
            <div class="field">
              <label class="label">سبب الطلب / الإجراء (اختياري)</label>
              <input class="input" name="reason" placeholder="أدخل السبب (يمكنك تركه فارغاً)..." />
            </div>
            <div class="row-end">
              <button type="button" class="btn btn-secondary" id="usr-act-cancel">إلغاء</button>
              <button type="submit" class="btn ${btnClass}">${esc(submitLabel)}</button>
            </div>
          </form>
        `,
        (slot) => {
          slot.querySelector("#usr-act-cancel")?.addEventListener("click", closeModal);
          slot.querySelector("#usr-act-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const reason = String(fd.get("reason") || "").trim();
            try {
              await onSubmit(reason);
              closeModal();
            } catch (err) {
              slot.querySelector("#usr-act-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
            }
          });
        }
      );
    }

    container.querySelectorAll(".usr-freeze").forEach((b) => {
      b.addEventListener("click", () => {
        const target = users.find((x) => String(x.id) === String(b.dataset.id));
        const needsCR = userActionsNeedCR || isHead;
        openActionReasonModal({
          title: needsCR ? `طلب تجميد حساب ${target?.full_name || ""}` : `تجميد حساب ${target?.full_name || ""}`,
          notice: needsCR ? "سيتم إرسال طلب التجميد إلى رئيس الاتحاد للموافقة قبل التنفيذ." : "",
          submitLabel: needsCR ? "إرسال الطلب للرئيس" : "تأكيد التجميد",
          btnClass: "btn-danger",
          onSubmit: async (reason) => {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: "UPDATE",
                  target_model: "accounts.User",
                  target_object_id: b.dataset.id,
                  payload: { operation: "freeze", reason },
                  reason,
                }),
              });
              showToast("تم إرسال طلب تجميد الحساب إلى رئيس الاتحاد للموافقة قبل التنفيذ.", "info");
              await loadAll();
              return;
            }
            const res = await apiRequest(`/users/${b.dataset.id}/freeze/`, { method: "POST", body: JSON.stringify({ reason }) });
            showToast(res?.pending_approval ? res.detail : "تم تجميد الحساب.", res?.pending_approval ? "info" : "success");
            await loadAll();
          },
        });
      });
    });

    container.querySelectorAll(".usr-unfreeze").forEach((b) => {
      b.addEventListener("click", async () => {
        if (userActionsNeedCR) {
          const target = users.find((x) => String(x.id) === String(b.dataset.id));
          openActionReasonModal({
            title: `طلب فك تجميد حساب ${target?.full_name || ""}`,
            notice: "سيتم إرسال طلب فك التجميد إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
            submitLabel: "إرسال الطلب للرئيس",
            onSubmit: async (reason) => {
              if (isVP) {
                await apiRequest("/change-requests/", {
                  method: "POST",
                  body: JSON.stringify({
                    action: "UPDATE",
                    target_model: "accounts.User",
                    target_object_id: b.dataset.id,
                    payload: { operation: "unfreeze" },
                    reason,
                  }),
                });
                showToast("تم إرسال طلب فك التجميد إلى رئيس الاتحاد للموافقة قبل التنفيذ.", "info");
                await loadAll();
                return;
              }
              const res = await apiRequest(`/users/${b.dataset.id}/unfreeze/`, { method: "POST", body: JSON.stringify({ reason }) });
              showToast(res?.pending_approval ? res.detail : "تم فك التجميد.", res?.pending_approval ? "info" : "success");
              await loadAll();
            },
          });
          return;
        }
        try {
          const res = await apiRequest(`/users/${b.dataset.id}/unfreeze/`, { method: "POST" });
          showToast(res?.pending_approval ? res.detail : "تم فك التجميد.", res?.pending_approval ? "info" : "success");
          await loadAll();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelectorAll(".usr-reset").forEach((b) => {
      b.addEventListener("click", () => {
        const target = users.find((x) => String(x.id) === String(b.dataset.id));
        openModal(
          `تعيين كلمة مرور أولية — ${target?.full_name || ""}`,
          `
            <form id="usr-reset-form" class="stack-md">
              <div id="usr-reset-err"></div>
              <div class="alert alert-info">عند تسجيل دخول العضو بهذه الكلمة الأولية، ستظهر له صفحة تغيير كلمة المرور تلقائياً.</div>
              <div class="field">
                <label class="label">كلمة المرور الأولية الجديدة</label>
                <input class="input" type="password" name="temporary_password" required minlength="8" placeholder="8 أحرف فأكثر" />
              </div>
              <div class="row-end">
                <button type="button" class="btn btn-secondary" id="usr-reset-cancel">إلغاء</button>
                <button type="submit" class="btn btn-primary">تعيين كلمة المرور</button>
              </div>
            </form>
          `,
          (slot) => {
            slot.querySelector("#usr-reset-cancel")?.addEventListener("click", closeModal);
            slot.querySelector("#usr-reset-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const pwd = String(new FormData(e.target).get("temporary_password") || "");
              try {
                await apiRequest(`/users/${b.dataset.id}/reset-password/`, {
                  method: "POST",
                  body: JSON.stringify({ temporary_password: pwd }),
                });
                closeModal();
                showToast("تم تعيين كلمة المرور الأولية بنجاح.", "success");
              } catch (err) {
                slot.querySelector("#usr-reset-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
              }
            });
          }
        );
      });
    });

    container.querySelectorAll(".usr-deact").forEach((b) => {
      b.addEventListener("click", () => {
        const target = users.find((x) => String(x.id) === String(b.dataset.id));
        const needsCR = userActionsNeedCR || isHead;
        openActionReasonModal({
          title: needsCR ? `طلب حذف / تعطيل حساب ${target?.full_name || ""}` : `تعطيل حساب ${target?.full_name || ""}`,
          notice: needsCR ? "سيتم إرسال طلب الحذف/التعطيل إلى رئيس الاتحاد للموافقة قبل التنفيذ." : "هل أنت متأكد من تعطيل هذا الحساب؟",
          submitLabel: needsCR ? "إرسال الطلب للرئيس" : "تأكيد التعطيل",
          btnClass: "btn-danger",
          onSubmit: async (reason) => {
            if (isVP) {
              await apiRequest("/change-requests/", {
                method: "POST",
                body: JSON.stringify({
                  action: "DELETE",
                  target_model: "accounts.User",
                  target_object_id: b.dataset.id,
                  payload: {},
                  reason,
                }),
              });
              showToast("تم إرسال طلب تعطيل الحساب إلى رئيس الاتحاد للموافقة قبل التنفيذ.", "info");
              await loadAll();
              return;
            }
            const res = await apiRequest(`/users/${b.dataset.id}/deactivate/`, {
              method: "POST",
              body: JSON.stringify({ reason }),
            });
            showToast(res?.pending_approval ? res.detail : "تم تعطيل الحساب.", res?.pending_approval ? "info" : "success");
            await loadAll();
          },
        });
      });
    });

    container.querySelectorAll(".tm-edit").forEach((b) => {
      b.addEventListener("click", () => {
        const t = teams.find((x) => String(x.id) === String(b.dataset.id));
        if (t) openTeamModal(t);
      });
    });
  }

  await loadAll();
}
