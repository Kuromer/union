import { apiRequest } from "../api.js";
import { authState, can } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import {
  badge,
  closeModal,
  emptyState,
  esc,
  loadingBox,
  openModal,
} from "../ui.js";

const ROLES = [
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
  const isPresident = me?.role === "PRESIDENT";
  const canCreateUser = can("user.create");
  const canEditUser = can("user.edit");
  const canFreeze = can("user.freeze");
  const canDeactivate = can("user.deactivate");
  const canResetPwd = can("user.reset_password");
  const canManageTeams = can("team.manage");

  let activeTab = "users";
  let users = [];
  let teams = [];
  let search = "";
  let teamFilter = "";
  let roleFilter = "";

  container.innerHTML = loadingBox();

  async function loadAll() {
    const uParams = new URLSearchParams();
    if (search.trim()) uParams.set("search", search.trim());
    if (teamFilter) uParams.set("team", teamFilter);
    if (roleFilter) uParams.set("role", roleFilter);

    try {
      const [uRes, tRes] = await Promise.all([
        apiRequest(`/users/?${uParams.toString()}`),
        apiRequest(`/teams/${isPresident ? "?include_inactive=true" : ""}`),
      ]);
      users = uRes.results || [];
      teams = tRes.results || [];
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openUserModal(u = null) {
    const isEdit = Boolean(u);
    openModal(
      isEdit ? `تعديل بيانات ${u.full_name}` : "إضافة عضو جديد",
      `
        <form id="usr-form" class="stack-md">
          <div id="usr-err"></div>
          ${
            !isEdit
              ? `<div class="grid-2">
                  <div class="field"><label class="label">اسم المستخدم (Username)</label><input class="input" name="username" required /></div>
                  <div class="field"><label class="label">كلمة المرور المؤقتة</label><input class="input" type="password" name="password" required minlength="8" /></div>
                </div>`
              : ""
          }
          <div class="grid-2">
            <div class="field"><label class="label">الاسم الكامل</label><input class="input" name="full_name" required value="${esc(u?.full_name || "")}" /></div>
            <div class="field"><label class="label">البريد الإلكتروني</label><input class="input" type="email" name="email" required value="${esc(u?.email || "")}" /></div>
          </div>
          <div class="grid-3">
            <div class="field"><label class="label">رقم الهاتف</label><input class="input" name="phone" value="${esc(u?.phone || "")}" /></div>
            <div class="field">
              <label class="label">الدور</label>
              <select class="select" name="role">
                ${ROLES.map(([val, lbl]) => `<option value="${val}" ${u?.role === val ? "selected" : ""}>${lbl}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label class="label">التيم</label>
              <select class="select" name="team">
                <option value="">بدون تيم</option>
                ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(u?.team || "") ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="usr-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isEdit ? "حفظ التعديلات" : "إنشاء الحساب"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#usr-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#usr-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = Object.fromEntries(fd.entries());
          if (!payload.team) payload.team = null;
          try {
            if (isEdit) {
              await apiRequest(`/users/${u.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/users/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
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
      isEdit ? `تعديل التيم ${t.code}` : "إضافة تيم جديد",
      `
        <form id="tm-form" class="stack-md">
          <div id="tm-err"></div>
          <div class="grid-2">
            <div class="field"><label class="label">كود التيم</label><input class="input" name="code" required value="${esc(t?.code || "")}" placeholder="مثال: TECH" /></div>
            <div class="field"><label class="label">اسم التيم</label><input class="input" name="name" required value="${esc(t?.name || "")}" placeholder="تيم التقنية" /></div>
          </div>
          <div class="field"><label class="label">الوصف</label><textarea class="textarea" name="description" rows="2">${esc(t?.description || "")}</textarea></div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="tm-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isEdit ? "حفظ" : "إنشاء التيم"}</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#tm-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#tm-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(e.target).entries());
          try {
            if (isEdit) {
              await apiRequest(`/teams/${t.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest("/teams/", { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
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
            <div class="page-icon" style="background:rgba(37,99,235,0.12);color:var(--brand-blue)">${icon("users", 20)}</div>
            <div>
              <h1 class="page-title">الأعضاء والتيمات</h1>
              <div class="page-subtitle">إدارة أعضاء الاتحاد، صلاحياتهم، وتفاصيل كل تيم</div>
            </div>
          </div>
          <div class="row" style="gap:8px">
            ${canCreateUser && activeTab === "users" ? `<button type="button" class="btn btn-primary" id="btn-add-user">${icon("plus", 16)} إضافة عضو</button>` : ""}
            ${canManageTeams && activeTab === "teams" ? `<button type="button" class="btn btn-primary" id="btn-add-team">${icon("plus", 16)} تيم جديد</button>` : ""}
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="flex-wrap:wrap;gap:12px">
            <div class="tabs">
              <button type="button" class="tab ${activeTab === "users" ? "active" : ""}" data-tab="users">الأعضاء (${users.length})</button>
              <button type="button" class="tab ${activeTab === "teams" ? "active" : ""}" data-tab="teams">التيمات (${teams.length})</button>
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
                      ${ROLES.map(([val, lbl]) => `<option value="${val}" ${roleFilter === val ? "selected" : ""}>${lbl}</option>`).join("")}
                    </select>
                  </div>`
                : ""
            }
          </div>
        </div>

        ${
          activeTab === "users"
            ? `<div class="card">
                ${
                  !users.length
                    ? emptyState("لا يوجد أعضاء مطابقون", "", icon("users", 22))
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead>
                            <tr>
                              <th>الاسم</th>
                              <th>الدور</th>
                              <th>التيم</th>
                              <th>التواصل</th>
                              <th>الحالة</th>
                              <th>إجراءات</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${users
                              .map(
                                (u) => `
                                <tr>
                                  <td>
                                    <strong>${esc(u.full_name)}</strong>
                                    ${u.username ? `<div style="font-size:11.5px;color:var(--text-muted)">@${esc(u.username)}</div>` : ""}
                                  </td>
                                  <td>${badge(esc(u.role_display || u.role), "violet")}</td>
                                  <td>
                                    ${
                                      u.team
                                        ? `<a href="/teams/${esc(u.team)}" data-link="/teams/${esc(u.team)}">${badge(esc(u.team_code), "cyan")}</a>`
                                        : `<span style="color:var(--text-muted)">—</span>`
                                    }
                                  </td>
                                  <td style="font-size:12.5px">
                                    ${u.email ? `<div>${esc(u.email)}</div>` : `<span style="color:var(--text-muted)">محجوب للخصوصية</span>`}
                                    ${u.phone ? `<div style="color:var(--text-muted)">${esc(u.phone)}</div>` : ""}
                                  </td>
                                  <td>
                                    ${
                                      !u.is_active
                                        ? badge("معطل", "orange")
                                        : u.is_frozen
                                        ? badge("مجمد", "amber")
                                        : badge("نشط", "cyan")
                                    }
                                  </td>
                                  <td>
                                    <div class="row" style="gap:4px;flex-wrap:wrap">
                                      ${canEditUser ? `<button type="button" class="btn btn-ghost btn-sm usr-edit" data-id="${esc(u.id)}" title="تعديل">${icon("edit", 14)}</button>` : ""}
                                      ${
                                        canFreeze && String(u.id) !== String(me?.id)
                                          ? u.is_frozen
                                            ? `<button type="button" class="btn btn-secondary btn-sm usr-unfreeze" data-id="${esc(u.id)}">فك التجميد</button>`
                                            : `<button type="button" class="btn btn-danger btn-sm usr-freeze" data-id="${esc(u.id)}">تجميد</button>`
                                          : ""
                                      }
                                      ${canResetPwd && String(u.id) !== String(me?.id) ? `<button type="button" class="btn btn-ghost btn-sm usr-reset" data-id="${esc(u.id)}" title="تعيين كلمة مرور">${icon("key", 14)}</button>` : ""}
                                      ${canDeactivate && u.is_active && String(u.id) !== String(me?.id) ? `<button type="button" class="btn btn-ghost btn-sm usr-deact" data-id="${esc(u.id)}" title="تعطيل">${icon("trash", 14, "var(--brand-orange)")}</button>` : ""}
                                    </div>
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
            : `<div class="grid-3">
                ${teams
                  .map(
                    (t) => `
                    <div class="card">
                      <div class="row-between" style="align-items:flex-start">
                        <div>
                          ${badge(esc(t.code), "violet")}
                          <h3 style="margin:8px 0 4px;font-size:16px;font-weight:800">
                            <a href="/teams/${esc(t.id)}" data-link="/teams/${esc(t.id)}" style="color:var(--text-main)">${esc(t.name)}</a>
                          </h3>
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

    container.querySelectorAll(".usr-freeze").forEach((b) => {
      b.addEventListener("click", async () => {
        const reason = window.prompt("سبب التجميد (3 أحرف على الأقل):");
        if (!reason || reason.trim().length < 3) return;
        try {
          await apiRequest(`/users/${b.dataset.id}/freeze/`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) });
          await loadAll();
        } catch (err) {
          window.alert(err.message);
        }
      });
    });

    container.querySelectorAll(".usr-unfreeze").forEach((b) => {
      b.addEventListener("click", async () => {
        try {
          await apiRequest(`/users/${b.dataset.id}/unfreeze/`, { method: "POST" });
          await loadAll();
        } catch (err) {
          window.alert(err.message);
        }
      });
    });

    container.querySelectorAll(".usr-reset").forEach((b) => {
      b.addEventListener("click", async () => {
        const pwd = window.prompt("أدخل كلمة المرور المؤقتة الجديدة (8 أحرف فأكثر):");
        if (!pwd || pwd.length < 8) return;
        try {
          await apiRequest(`/users/${b.dataset.id}/reset-password/`, {
            method: "POST",
            body: JSON.stringify({ temporary_password: pwd }),
          });
          window.alert("تم تعيين كلمة المرور بنجاح.");
        } catch (err) {
          window.alert(err.message);
        }
      });
    });

    container.querySelectorAll(".usr-deact").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!window.confirm("تعطيل هذا الحساب؟")) return;
        try {
          await apiRequest(`/users/${b.dataset.id}/deactivate/`, { method: "POST" });
          await loadAll();
        } catch (err) {
          window.alert(err.message);
        }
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
