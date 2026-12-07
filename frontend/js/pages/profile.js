import { apiRequest, fetchProtectedBlob } from "../api.js";
import { authState, isPresidentLike, refreshMe } from "../auth.js";
import { icon } from "../icons.js";
import { badge, esc, showToast } from "../ui.js";

export async function renderProfilePage(container) {
  let user = authState.user;
  const canEditPhone = isPresidentLike(user) || user?.role === "VICE_PRESIDENT";
  let courses = Array.isArray(user?.enrolled_courses) ? [...user.enrolled_courses] : [];
  let avatarUrl = "";

  async function loadAvatar() {
    if (!user?.has_avatar) return;
    try {
      const { blob } = await fetchProtectedBlob("/me/avatar");
      avatarUrl = URL.createObjectURL(blob);
    } catch {
      avatarUrl = "";
    }
  }

  await loadAvatar();

  function render() {
    user = authState.user;
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("user", 20)}</div>
            <div>
              <h1 class="page-title">حسابي والملف الشخصي</h1>
              <div class="page-subtitle">بياناتك الأساسية، المواد الدراسية المسجلة، وتغيير كلمة المرور</div>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">البيانات الشخصية</h2></div>
            <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px">
              <div style="width:68px;height:68px;border-radius:16px;overflow:hidden;background:var(--bg-subtle);display:grid;place-items:center;border:1px solid var(--border)">
                ${
                  avatarUrl
                    ? `<img src="${avatarUrl}" alt="Avatar" style="width:100%;height:100%;object-fit:cover" />`
                    : `<strong style="font-size:24px;color:var(--brand)">${esc((user?.full_name || "U")[0])}</strong>`
                }
              </div>
              <div>
                <div style="font-weight:800;font-size:16px">${esc(user?.full_name)}</div>
                <div class="row" style="gap:6px;margin-top:4px">
                  ${badge(esc(user?.role_display), "violet")}
                  ${user?.team_code ? badge(esc(user.team_code), "cyan") : ""}
                </div>
                <label class="btn btn-secondary btn-sm" style="margin-top:8px;cursor:pointer">
                  ${icon("upload", 14)} تحديث الصورة الشخصية
                  <input type="file" id="prof-avatar-inp" hidden accept="image/*" />
                </label>
              </div>
            </div>

            <form id="prof-info-form" class="stack-md">
              <div class="field"><label class="label">الاسم الكامل</label><input class="input" name="full_name" required value="${esc(user?.full_name || "")}" /></div>
              <div class="field"><label class="label">البريد الإلكتروني</label><input class="input" value="${esc(user?.email || "")}" disabled /></div>
              <div class="field">
                <label class="label">رقم الهاتف ${!canEditPhone ? `<span style="font-size:11.5px;color:var(--text-muted)">(تعديله محصور بالرئيس ونائب الرئيس)</span>` : ""}</label>
                <input class="input" name="phone" value="${esc(user?.phone || "")}" ${!canEditPhone ? "disabled" : ""} />
              </div>
              <button type="submit" class="btn btn-primary">حفظ البيانات</button>
            </form>
          </div>

          <div class="stack-lg">
            <div class="card">
              <div class="card-header"><h2 class="card-title">المواد الدراسية المسجلة (${courses.length})</h2></div>
              <form id="prof-course-add" class="grid-3" style="gap:8px;margin-bottom:12px">
                <input class="input" name="code" required placeholder="كود المادة (CS101)" />
                <input class="input" name="name" required placeholder="اسم المادة" />
                <div class="row" style="gap:6px">
                  <input class="input" name="hours" placeholder="الساعات" value="3" />
                  <button type="submit" class="btn btn-primary btn-sm">إضافة</button>
                </div>
              </form>
              <div class="stack-sm">
                ${
                  courses.length
                    ? courses
                        .map(
                          (c, idx) => `
                          <div class="row-between" style="padding:8px 12px;border-radius:10px;background:var(--bg-subtle)">
                            <div><strong>${esc(c.code || "")}</strong> — ${esc(c.name || c)} ${c.hours ? `<span style="font-size:12px;color:var(--text-muted)">(${esc(c.hours)} ساعات)</span>` : ""}</div>
                            <button type="button" class="btn btn-ghost btn-sm prof-del-course" data-idx="${idx}">${icon("trash", 14, "var(--tone-rose)")}</button>
                          </div>
                        `
                        )
                        .join("")
                    : `<div style="font-size:13px;color:var(--text-muted)">لم يتم إضافة مواد دراسية بعد.</div>`
                }
              </div>
            </div>

            <div class="card">
              <div class="card-header"><h2 class="card-title">تغيير كلمة المرور</h2></div>
              <form id="prof-pwd-form" class="stack-md">
                <div class="field"><label class="label">كلمة المرور الحالية</label><input class="input" type="password" name="old_password" required /></div>
                <div class="field"><label class="label">كلمة المرور الجديدة</label><input class="input" type="password" name="new_password" required minlength="8" /></div>
                <button type="submit" class="btn btn-secondary">تحديث كلمة المرور</button>
              </form>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector("#prof-avatar-inp")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const fd = new FormData();
      fd.append("avatar", f);
      try {
        await apiRequest("/me", { method: "PATCH", body: fd });
        await refreshMe();
        await loadAvatar();
        showToast("تم تحديث الصورة الشخصية.", "success");
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    container.querySelector("#prof-info-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = { full_name: String(fd.get("full_name") || "").trim() };
      if (canEditPhone) body.phone = String(fd.get("phone") || "").trim();
      try {
        await apiRequest("/me", { method: "PATCH", body: JSON.stringify(body) });
        await refreshMe();
        showToast("تم حفظ البيانات بنجاح.", "success");
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    container.querySelector("#prof-course-add")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const next = [
        ...courses,
        {
          code: String(fd.get("code") || "").trim(),
          name: String(fd.get("name") || "").trim(),
          hours: String(fd.get("hours") || "3").trim(),
        },
      ];
      try {
        await apiRequest("/me", { method: "PATCH", body: JSON.stringify({ enrolled_courses: next }) });
        await refreshMe();
        courses = next;
        showToast("تمت إضافة المادة.", "success");
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    container.querySelectorAll(".prof-del-course").forEach((b) => {
      b.addEventListener("click", async () => {
        const idx = Number(b.dataset.idx);
        const next = courses.filter((_, i) => i !== idx);
        try {
          await apiRequest("/me", { method: "PATCH", body: JSON.stringify({ enrolled_courses: next }) });
          await refreshMe();
          courses = next;
          showToast("تم حذف المادة.", "success");
          render();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    container.querySelector("#prof-pwd-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await apiRequest("/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            old_password: String(fd.get("old_password") || ""),
            new_password: String(fd.get("new_password") || ""),
          }),
        });
        e.target.reset();
        showToast("تم تغيير كلمة المرور بنجاح.", "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  render();
}
