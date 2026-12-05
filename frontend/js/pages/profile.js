import { apiRequest, fetchProtectedBlob } from "../api.js";
import { authState, refreshMe } from "../auth.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc } from "../ui.js";

export async function renderProfilePage(container) {
  let user = authState.user;
  const canEditPhone = user?.role === "PRESIDENT" || user?.role === "VICE_PRESIDENT";
  let courses = Array.isArray(user?.enrolled_courses) ? [...user.enrolled_courses] : [];
  let avatarBlobUrl = null;
  let notice = "";
  let error = "";

  try {
    const blob = await fetchProtectedBlob("/me/avatar");
    avatarBlobUrl = URL.createObjectURL(blob);
  } catch {
    avatarBlobUrl = null;
  }

  const paint = () => {
    user = authState.user;
    const totalHours = courses.reduce((s, c) => s + (Number(c.hours) || 0), 0);
    const initials = (user?.full_name || "U").trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

    container.innerHTML = `
      <div class="page-stack">
        ${notice ? `<div class="alert alert-success">${esc(notice)}</div>` : ""}
        ${error ? `<div class="alert alert-error">${esc(error)}</div>` : ""}

        <div class="card" style="padding:24px;background:linear-gradient(135deg,rgba(91,70,196,0.06),rgba(8,145,178,0.06))">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:18px">
            <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">
              <div style="width:82px;height:82px;border-radius:22px;overflow:hidden;background:linear-gradient(135deg,var(--brand-violet),var(--brand-cyan));color:#fff;display:grid;place-items:center;font-size:26px;font-weight:800;flex-shrink:0">
                ${avatarBlobUrl ? `<img src="${avatarBlobUrl}" style="width:100%;height:100%;object-fit:cover" alt="avatar" />` : esc(initials)}
              </div>
              <div style="display:flex;flex-direction:column;gap:6px">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <h2 style="margin:0;font-size:22px">${esc(user?.full_name)}</h2>
                  ${badge(esc(user?.role_display), "violet")}
                  ${user?.team_code ? badge(`تيم ${esc(user.team_code)}`, "cyan") : ""}
                </div>
                <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--text-muted)">
                  <span>@${esc(user?.username)}</span>
                  <span>${esc(user?.email)}</span>
                  ${user?.phone ? `<span>${esc(user.phone)}</span>` : ""}
                </div>
              </div>
            </div>
            <div style="display:flex;gap:12px;flex-wrap:wrap">
              <div style="background:var(--bg-surface);border:1px solid var(--border-color);border-radius:12px;padding:10px 16px;text-align:center;min-width:110px">
                <div style="font-size:11.5px;color:var(--text-muted);font-weight:700">المواد المسجلة</div>
                <div style="font-size:20px;font-weight:800;color:var(--brand-violet)">${courses.length}</div>
              </div>
              <div style="background:var(--bg-surface);border:1px solid var(--border-color);border-radius:12px;padding:10px 16px;text-align:center;min-width:110px">
                <div style="font-size:11.5px;color:var(--text-muted);font-weight:700">الساعات المعتمدة</div>
                <div style="font-size:20px;font-weight:800;color:var(--brand-cyan)">${totalHours}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div class="page-title-wrap">
                <div class="page-icon" style="color:var(--brand-violet)">${icon("user", 18)}</div>
                <div>
                  <h3 class="card-title">تحديث البيانات والصورة</h3>
                  <span style="font-size:12px;color:var(--text-muted)">رقم التواصل والصورة الشخصية في المنصة</span>
                </div>
              </div>
            </div>
            <form id="profile-info-form">
              <div class="field">
                <label>رقم الهاتف</label>
                <input class="input" id="prof-phone" value="${esc(user?.phone || "")}" ${canEditPhone ? "" : "disabled"} placeholder="${canEditPhone ? "010xxxxxxxx" : "غير مسموح بالتعديل"}" />
                ${!canEditPhone ? `<span style="font-size:12px;color:var(--text-muted)">تعديل رقم الهاتف متاح لرئيس الاتحاد ونائب الرئيس فقط.</span>` : ""}
              </div>
              <div class="field">
                <label>الصورة الشخصية (PNG / JPG / WEBP بحد أقصى 5MB)</label>
                <input type="file" accept="image/*" class="input" id="prof-avatar" />
              </div>
              <button type="submit" class="btn btn-primary">حفظ التغييرات</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <div class="page-title-wrap">
                <div class="page-icon" style="color:var(--brand-blue)">${icon("key", 18)}</div>
                <div>
                  <h3 class="card-title">الأمان وكلمة المرور</h3>
                  <span style="font-size:12px;color:var(--text-muted)">تحديث كلمة المرور الدورية للحساب</span>
                </div>
              </div>
            </div>
            <form id="profile-pass-form">
              <div class="field">
                <label>كلمة المرور الحالية</label>
                <input type="password" class="input" id="prof-old-pass" required />
              </div>
              <div class="field">
                <label>كلمة المرور الجديدة (10+ أحرف)</label>
                <input type="password" class="input" id="prof-new-pass" minlength="10" required />
              </div>
              <button type="submit" class="btn btn-secondary">تحديث كلمة المرور</button>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="page-title-wrap">
              <div class="page-icon" style="color:var(--brand-cyan)">${icon("book", 18)}</div>
              <div>
                <h3 class="card-title">المواد الدراسية المسجلة</h3>
                <span style="font-size:12px;color:var(--text-muted)">أضف موادك الدراسية الحالية وساعاتها المعتمدة</span>
              </div>
            </div>
            ${badge(`${courses.length} مادة • ${totalHours} ساعة`, "cyan")}
          </div>

          <form id="add-course-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
            <input class="input" id="course-name" style="flex:2;min-width:200px" placeholder="اسم المادة (مثال: هندسة البرمجيات)" required />
            <input class="input" id="course-code" style="width:130px" placeholder="الكود (CS301)" />
            <input class="input" id="course-hours" type="number" min="1" max="12" value="3" style="width:100px" />
            <button type="submit" class="btn btn-primary">${icon("plus", 15)} إضافة مادة</button>
          </form>

          ${
            courses.length === 0
              ? emptyState("لا توجد مواد دراسية مضافة", "استخدم النموذج بالأعلى لإضافة مواد الفصل الحالي", icon("book", 22))
              : `<div class="table-wrap"><table><thead><tr><th>كود المادة</th><th>اسم المادة</th><th>الساعات</th><th>إجراء</th></tr></thead><tbody>
                ${courses
                  .map(
                    (c, idx) => `
                  <tr>
                    <td>${badge(esc(c.code || "—"), "orchid")}</td>
                    <td><strong>${esc(c.name)}</strong></td>
                    <td>${c.hours ? `${esc(c.hours)} ساعات` : "—"}</td>
                    <td><button type="button" class="btn btn-danger btn-sm" data-rm-course="${idx}">${icon("trash", 13)} حذف</button></td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody></table></div>`
          }
        </div>
      </div>
    `;

    document.getElementById("profile-info-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      notice = "";
      error = "";
      try {
        const fd = new FormData();
        if (canEditPhone) fd.append("phone", document.getElementById("prof-phone").value.trim());
        const file = document.getElementById("prof-avatar").files?.[0];
        if (file) fd.append("avatar", file);
        await apiRequest("/me", { method: "PATCH", body: fd, isFormData: true });
        await refreshMe();
        try {
          const blob = await fetchProtectedBlob("/me/avatar");
          if (avatarBlobUrl) URL.revokeObjectURL(avatarBlobUrl);
          avatarBlobUrl = URL.createObjectURL(blob);
        } catch {
          // ignore
        }
        notice = "تم تحديث بياناتك الشخصية بنجاح.";
      } catch (err) {
        error = err.message;
      }
      paint();
    });

    document.getElementById("profile-pass-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      notice = "";
      error = "";
      try {
        await apiRequest("/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            old_password: document.getElementById("prof-old-pass").value,
            new_password: document.getElementById("prof-new-pass").value,
          }),
        });
        notice = "تم تغيير كلمة المرور بنجاح.";
      } catch (err) {
        error = err.message;
      }
      paint();
    });

    document.getElementById("add-course-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("course-name").value.trim();
      const code = document.getElementById("course-code").value.trim();
      const hours = document.getElementById("course-hours").value.trim();
      if (!name) return;
      notice = "";
      error = "";
      try {
        const updated = [...courses, { code, name, hours }];
        await apiRequest("/me", { method: "PATCH", body: JSON.stringify({ enrolled_courses: updated }) });
        courses = updated;
        await refreshMe();
        notice = "تم تحديث قائمة المواد المسجلة بنجاح.";
      } catch (err) {
        error = err.message;
      }
      paint();
    });

    container.querySelectorAll("[data-rm-course]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.getAttribute("data-rm-course"));
        notice = "";
        error = "";
        try {
          const updated = courses.filter((_, i) => i !== idx);
          await apiRequest("/me", { method: "PATCH", body: JSON.stringify({ enrolled_courses: updated }) });
          courses = updated;
          await refreshMe();
          notice = "تم حذف المادة من القائمة.";
        } catch (err) {
          error = err.message;
        }
        paint();
      });
    });
  };

  paint();
}
