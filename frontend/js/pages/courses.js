import { apiRequest } from "../api.js";
import { authState, isPresidentLike } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, closeModal, emptyState, esc, loadingBox, openModal, showToast, statCard } from "../ui.js";

function courseKey(c) {
  if (!c) return "";
  if (typeof c === "string") return `::${c.trim().toLowerCase()}`;
  const code = String(c.code || "").trim().toLowerCase();
  const name = String(c.name || "").trim().toLowerCase();
  return `${code}::${name}`;
}

export async function renderCoursesPage(container) {
  const me = authState.user;
  const isPres = isPresidentLike(me);
  const isVP = me?.role === "VICE_PRESIDENT";

  if (!isPres && !isVP) {
    container.innerHTML = `<div class="alert alert-error">قسم المواد الدراسية متاح لحساب الإدارة العليا ورئيس الاتحاد ونائب الرئيس فقط.</div>`;
    return;
  }

  let courses = [];
  let users = [];
  let teams = [];
  let selectedCourseKey = "";
  let selectedTeam = "";
  let search = "";

  container.innerHTML = loadingBox("جاري تحميل سجل المواد والأعضاء...");

  async function loadAll() {
    try {
      const [crsRes, tmRes] = await Promise.all([
        apiRequest("/users/courses"),
        apiRequest("/teams/").catch(() => ({ results: [] })),
      ]);
      courses = crsRes.courses || [];
      users = crsRes.users || [];
      teams = tmRes.results || [];
      if (selectedCourseKey && !courses.some((c) => c.key === selectedCourseKey)) {
        selectedCourseKey = "";
      }
      render();
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function openEditCoursesModal(targetUser) {
    let draft = (targetUser.enrolled_courses || []).map((c) =>
      typeof c === "string"
        ? { code: "", name: c, hours: "" }
        : { code: c.code || "", name: c.name || "", hours: c.hours || "" }
    );

    const drawModal = (slot) => {
      slot.innerHTML = `
        <form id="crs-edit-form" class="stack-md">
          <div id="crs-edit-err"></div>
          ${
            isVP
              ? `<div class="alert alert-info">أي تعديل للمواد من نائب الرئيس يُرسل إلى رئيس الاتحاد للموافقة قبل التنفيذ.</div>`
              : ""
          }
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-subtle)">
            <div>
              <strong>${esc(targetUser.full_name)}</strong>
              <div style="font-size:12px;color:var(--text-muted)">${esc(targetUser.role_display)}${targetUser.team_code ? ` · ${esc(targetUser.team_code)}` : ""}</div>
            </div>
            ${badge(`${draft.length} مادة`, "cyan")}
          </div>

          <div class="grid-3" style="gap:8px;align-items:end">
            <div class="field"><label class="label">كود المادة</label><input class="input" id="crs-new-code" placeholder="مثال: CS301" /></div>
            <div class="field"><label class="label">اسم المادة</label><input class="input" id="crs-new-name" placeholder="اسم المادة" /></div>
            <div class="row" style="gap:6px">
              <div class="field" style="flex:1"><label class="label">الساعات</label><input class="input" id="crs-new-hours" placeholder="3" value="3" /></div>
              <button type="button" class="btn btn-secondary btn-sm" id="crs-add-row" style="height:36px">${icon("plus", 14)} إضافة</button>
            </div>
          </div>

          <div class="stack-sm" style="max-height:220px;overflow-y:auto">
            ${
              draft.length
                ? draft
                    .map(
                      (c, idx) => `
                      <div class="row-between" style="padding:8px 12px;border-radius:10px;border:1px solid var(--border);gap:8px">
                        <div style="font-size:13px">
                          ${c.code ? `<strong>${esc(c.code)}</strong> — ` : ""}<span>${esc(c.name)}</span>
                          ${c.hours ? `<span style="font-size:12px;color:var(--text-muted)">(${esc(c.hours)} س)</span>` : ""}
                        </div>
                        <button type="button" class="btn btn-ghost btn-sm crs-rm-row" data-idx="${idx}">${icon("trash", 14, "var(--tone-rose)")}</button>
                      </div>
                    `
                    )
                    .join("")
                : `<div style="font-size:13px;color:var(--text-muted);text-align:center;padding:10px">لا توجد مواد مسجلة لهذا العضو.</div>`
            }
          </div>

          ${
            isVP
              ? `<div class="field"><label class="label">سبب الطلب للرئيس (اختياري)</label><input class="input" name="reason" placeholder="أدخل سبب تعديل المواد (يمكنك تركه فارغاً)..." /></div>`
              : ""
          }

          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="crs-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${isVP ? "إرسال الطلب للرئيس" : "حفظ التعديلات"}</button>
          </div>
        </form>
      `;

      slot.querySelector("#crs-cancel")?.addEventListener("click", closeModal);
      slot.querySelector("#crs-add-row")?.addEventListener("click", () => {
        const code = String(slot.querySelector("#crs-new-code")?.value || "").trim();
        const name = String(slot.querySelector("#crs-new-name")?.value || "").trim();
        const hours = String(slot.querySelector("#crs-new-hours")?.value || "").trim();
        if (!name) {
          slot.querySelector("#crs-edit-err").innerHTML = `<div class="alert alert-error">اسم المادة إجباري عند الإضافة.</div>`;
          return;
        }
        draft.push({ code, name, hours });
        drawModal(slot);
      });
      slot.querySelectorAll(".crs-rm-row").forEach((b) => {
        b.addEventListener("click", () => {
          draft.splice(Number(b.dataset.idx), 1);
          drawModal(slot);
        });
      });
      slot.querySelector("#crs-edit-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = slot.querySelector("#crs-edit-err");
        errEl.innerHTML = "";
        const fd = new FormData(e.target);
        try {
          if (isVP) {
            await apiRequest("/change-requests/", {
              method: "POST",
              body: JSON.stringify({
                action: "UPDATE",
                target_model: "accounts.User",
                target_object_id: targetUser.id,
                payload: { enrolled_courses: draft },
                reason: String(fd.get("reason") || "").trim(),
              }),
            });
            closeModal();
            showToast("تم إرسال طلب تعديل المواد إلى رئيس الاتحاد للموافقة.", "success");
            return;
          }
          await apiRequest(`/users/${targetUser.id}/`, {
            method: "PATCH",
            body: JSON.stringify({ enrolled_courses: draft }),
          });
          closeModal();
          showToast("تم تحديث المواد الدراسية بنجاح.", "success");
          await loadAll();
        } catch (err) {
          errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
        }
      });
    };

    openModal(
      isVP ? `طلب تعديل مواد ${targetUser.full_name}` : `تعديل المواد الدراسية — ${targetUser.full_name}`,
      `<div id="crs-modal-slot"></div>`,
      (slot) => drawModal(slot)
    );
  }

  function render() {
    const usersWithCourses = users.filter((u) => (u.enrolled_courses || []).length > 0);
    const totalRegistrations = users.reduce((acc, u) => acc + (u.enrolled_courses || []).length, 0);

    const filteredUsers = users.filter((u) => {
      const uCourses = u.enrolled_courses || [];
      if (selectedCourseKey && !uCourses.some((c) => courseKey(c) === selectedCourseKey)) {
        return false;
      }
      if (selectedTeam && String(u.team || "") !== String(selectedTeam)) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          u.full_name,
          u.username,
          u.email,
          u.phone,
          u.team_code,
          u.team_name,
          ...uCourses.map((c) => `${c.code || ""} ${c.name || c}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("book", 20)}</div>
            <div>
              <h1 class="page-title">المواد الدراسية للأعضاء</h1>
              <div class="page-subtitle">
                ${
                  isVP
                    ? "عرض مواد وحسابات الأعضاء مع إرسال طلب تعديل لرئيس الاتحاد عند التحديث"
                    : "متابعة المواد المسجلة لكل حساب والفلترة حسب المادة مع إمكانية التعديل المباشر"
                }
              </div>
            </div>
          </div>
          ${isVP ? badge("التعديل يتطلب موافقة الرئيس", "amber") : badge("تعديل مباشر", "emerald")}
        </div>

        <div class="grid-stats">
          ${statCard({ label: "إجمالي المواد المسجلة (فريدة)", value: courses.length, sub: "تُضاف تلقائياً للفلتر", accent: "var(--brand)" })}
          ${statCard({ label: "حسابات مسجّلة لمواد", value: usersWithCourses.length, sub: `من أصل ${users.length} حساب`, accent: "var(--tone-cyan)" })}
          ${statCard({ label: "إجمالي التسجيلات", value: totalRegistrations, sub: "مجموع المواد عبر الحسابات", accent: "var(--tone-emerald)" })}
          ${statCard({ label: "نتائج العرض الحالية", value: filteredUsers.length, sub: selectedCourseKey ? "مسجّلون في المادة المختارة" : "كافة الحسابات", accent: "var(--tone-amber)" })}
        </div>

        <div class="card">
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <select class="select" id="crs-filter" style="min-width:250px;max-width:340px">
              <option value="">كل المواد المسجلة (${courses.length})</option>
              ${courses
                .map(
                  (c) =>
                    `<option value="${esc(c.key)}" ${selectedCourseKey === c.key ? "selected" : ""}>${c.code ? `${esc(c.code)} — ` : ""}${esc(c.name)} (${esc(c.users_count)})</option>`
                )
                .join("")}
            </select>
            <select class="select" id="crs-team-filter" style="max-width:190px">
              <option value="">كل التيمات</option>
              ${teams.map((t) => `<option value="${esc(t.id)}" ${String(selectedTeam) === String(t.id) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
            </select>
            <input class="input" id="crs-search" value="${esc(search)}" placeholder="بحث بالاسم أو المادة أو الكود..." style="max-width:260px" />
          </div>
        </div>

        <div class="card">
          ${
            !filteredUsers.length
              ? emptyState("لا توجد حسابات مطابقة للفلتر", "اختر مادة أخرى أو عدّل كلمات البحث", icon("book", 22))
              : `<div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr>
                        <th>الحساب</th>
                        <th>التيم</th>
                        <th>تفاصيل التواصل</th>
                        <th>المواد المسجلة</th>
                        <th>إجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${filteredUsers
                        .map((u) => {
                          const uCourses = u.enrolled_courses || [];
                          return `
                            <tr>
                              <td>
                                <strong>${esc(u.full_name)}</strong>
                                <div style="font-size:11.5px;color:var(--text-muted)">@${esc(u.username || "")}</div>
                                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                                  ${badge(esc(u.role_display || u.role), "violet")}
                                  ${!u.is_active ? badge("معطل", "orange") : u.is_frozen ? badge("مجمد", "amber") : badge("نشط", "emerald")}
                                </div>
                              </td>
                              <td>${u.team ? `<a href="/teams/${esc(u.team)}" data-link="/teams/${esc(u.team)}">${badge(esc(u.team_code || u.team_name), "cyan")}</a>` : `<span style="color:var(--text-muted)">—</span>`}</td>
                              <td style="font-size:12.5px">
                                ${u.email ? `<div>${esc(u.email)}</div>` : ""}
                                ${u.phone ? `<div style="color:var(--text-muted)">${esc(u.phone)}</div>` : ""}
                                ${!u.email && !u.phone ? `<span style="color:var(--text-muted)">—</span>` : ""}
                              </td>
                              <td>
                                ${
                                  uCourses.length
                                    ? `<div style="display:flex;flex-wrap:wrap;gap:6px">
                                        ${uCourses
                                          .map((c) => {
                                            const active = selectedCourseKey && courseKey(c) === selectedCourseKey;
                                            const lbl = `${c.code ? `${c.code} - ` : ""}${c.name || c}${c.hours ? ` (${c.hours} س)` : ""}`;
                                            return badge(esc(lbl), active ? "emerald" : "blue");
                                          })
                                          .join("")}
                                      </div>`
                                    : `<span style="font-size:12.5px;color:var(--text-muted)">لا توجد مواد مسجلة</span>`
                                }
                              </td>
                              <td>
                                <button type="button" class="btn btn-secondary btn-sm crs-edit-btn" data-id="${esc(u.id)}">
                                  ${icon("edit", 14)} ${isVP ? "طلب تعديل" : "تعديل المواد"}
                                </button>
                              </td>
                            </tr>
                          `;
                        })
                        .join("")}
                    </tbody>
                  </table>
                </div>`
          }
        </div>
      </div>
    `;

    container.querySelectorAll("[data-link]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(el.getAttribute("data-link"));
      });
    });

    container.querySelector("#crs-filter")?.addEventListener("change", (e) => {
      selectedCourseKey = e.target.value;
      render();
    });
    container.querySelector("#crs-team-filter")?.addEventListener("change", (e) => {
      selectedTeam = e.target.value;
      render();
    });
    container.querySelector("#crs-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      render();
    });
    container.querySelectorAll(".crs-edit-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const targetUser = users.find((x) => String(x.id) === String(b.dataset.id));
        if (targetUser) openEditCoursesModal(targetUser);
      });
    });
  }

  await loadAll();
}
