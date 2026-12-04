import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Camera, KeyRound, Mail, Phone, Plus, Save, ShieldCheck, Trash2, UserCircle } from "lucide-react";
import { apiRequest, getTokens } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState } from "../components/UI";

interface CourseItem {
  code: string;
  name: string;
  hours: string;
}

export const ProfilePage: React.FC = () => {
  const { user, refreshMe } = useAuth();
  const canEditPhone = user?.role === "PRESIDENT" || user?.role === "VICE_PRESIDENT";
  const [phone, setPhone] = useState(user?.phone || "");
  const [avatar, setAvatar] = useState<File | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [courses, setCourses] = useState<CourseItem[]>(user?.enrolled_courses || []);
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [courseHours, setCourseHours] = useState("3");

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    setPhone(user?.phone || "");
    setCourses(user?.enrolled_courses || []);
  }, [user]);

  useEffect(() => {
    let activeUrl: string | null = null;
    const loadAvatar = async () => {
      if (!user) return;
      try {
        const { access } = getTokens();
        const resp = await fetch("/api/v1/me/avatar", {
          headers: access ? { Authorization: `Bearer ${access}` } : {},
        });
        if (resp.ok) {
          const blob = await resp.blob();
          activeUrl = URL.createObjectURL(blob);
          setAvatarUrl(activeUrl);
        } else {
          setAvatarUrl(null);
        }
      } catch {
        setAvatarUrl(null);
      }
    };
    loadAvatar();
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [user]);

  const totalHours = useMemo(
    () => courses.reduce((sum, c) => sum + (Number(c.hours) || 0), 0),
    [courses]
  );

  const initials = useMemo(() => {
    const parts = (user?.full_name || "U").trim().split(/\s+/);
    return parts.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  }, [user?.full_name]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const fd = new FormData();
      if (canEditPhone) {
        fd.append("phone", phone);
      }
      if (avatar) fd.append("avatar", avatar);
      await apiRequest("/me", { method: "PATCH", body: fd, isFormData: true });
      setAvatar(null);
      await refreshMe();
      setMsg("تم تحديث بياناتك الشخصية بنجاح.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const saveCoursesList = async (updatedList: CourseItem[]) => {
    setMsg("");
    setErr("");
    try {
      await apiRequest("/me", {
        method: "PATCH",
        body: JSON.stringify({ enrolled_courses: updatedList }),
      });
      setCourses(updatedList);
      await refreshMe();
      setMsg("تم تحديث قائمة المواد المسجلة بنجاح.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseName.trim()) return;
    const next = [...courses, { code: courseCode.trim(), name: courseName.trim(), hours: courseHours.trim() }];
    await saveCoursesList(next);
    setCourseCode("");
    setCourseName("");
    setCourseHours("3");
  };

  const handleRemoveCourse = async (idx: number) => {
    const next = courses.filter((_, i) => i !== idx);
    await saveCoursesList(next);
  };

  const changePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });
      setOldPassword("");
      setNewPassword("");
      setMsg("تم تغيير كلمة المرور بنجاح.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="page-stack">
      {msg && <div className="alert alert-success">{msg}</div>}
      {err && <div className="alert alert-error">{err}</div>}

      {/* Hero Profile Header */}
      <div
        className="card"
        style={{
          padding: 24,
          background:
            "linear-gradient(135deg, rgba(106, 56, 188, 0.08) 0%, rgba(12, 162, 216, 0.08) 100%)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 18,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
            <div
              style={{
                width: 82,
                height: 82,
                borderRadius: 22,
                overflow: "hidden",
                background: "linear-gradient(135deg, var(--brand-violet), var(--brand-cyan))",
                color: "#fff",
                display: "grid",
                placeItems: "center",
                fontSize: 26,
                fontWeight: 800,
                boxShadow: "var(--shadow-md)",
                flexShrink: 0,
              }}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={user?.full_name || "الصورة الشخصية"}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                initials
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: 22 }}>{user?.full_name}</h2>
                <Badge tone="violet">{user?.role_display}</Badge>
                {user?.team_code && <Badge tone="cyan">تيم {user.team_code}</Badge>}
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 16,
                  flexWrap: "wrap",
                  fontSize: 13,
                  color: "var(--text-muted)",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <UserCircle size={14} /> @{user?.username}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Mail size={14} /> {user?.email}
                </span>
                {user?.phone && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Phone size={14} /> {user.phone}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div
              style={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border-color)",
                borderRadius: 12,
                padding: "10px 16px",
                textAlign: "center",
                minWidth: 110,
              }}
            >
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700 }}>المواد المسجلة</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--brand-violet)" }}>{courses.length}</div>
            </div>
            <div
              style={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border-color)",
                borderRadius: 12,
                padding: "10px 16px",
                textAlign: "center",
                minWidth: 110,
              }}
            >
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700 }}>الساعات المعتمدة</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--brand-cyan)" }}>{totalHours}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Contact + Security */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div className="page-title-wrap">
              <div className="page-icon">
                <Camera size={18} color="var(--brand-violet)" />
              </div>
              <div>
                <h3 className="card-title">تحديث البيانات والصورة</h3>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  رقم التواصل والصورة الشخصية في المنصة
                </span>
              </div>
            </div>
          </div>
          <form onSubmit={saveProfile}>
            <div className="field">
              <label>رقم الهاتف</label>
              <input
                className="input"
                placeholder={canEditPhone ? "مثال: 010xxxxxxxx" : "غير مسموح بالتعديل"}
                value={phone}
                disabled={!canEditPhone}
                onChange={(e) => setPhone(e.target.value)}
              />
              {!canEditPhone && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  تعديل رقم الهاتف متاح لرئيس الاتحاد ونائب الرئيس فقط.
                </span>
              )}
            </div>
            <div className="field">
              <label>الصورة الشخصية (PNG / JPG / WEBP بحد أقصى 5MB)</label>
              <input
                type="file"
                accept="image/*"
                className="input"
                onChange={(e) => setAvatar(e.target.files?.[0] || null)}
              />
            </div>
            <button className="btn btn-primary" type="submit">
              <Save size={15} /> حفظ التغييرات
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="page-title-wrap">
              <div className="page-icon">
                <ShieldCheck size={18} color="var(--brand-blue)" />
              </div>
              <div>
                <h3 className="card-title">الأمان وكلمة المرور</h3>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  حماية حسابك وتحديث كلمة المرور الدورية
                </span>
              </div>
            </div>
          </div>
          <form onSubmit={changePass}>
            <div className="field">
              <label>كلمة المرور الحالية</label>
              <input
                type="password"
                className="input"
                placeholder="أدخل كلمة المرور الحالية"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>كلمة المرور الجديدة (10 أحرف على الأقل)</label>
              <input
                type="password"
                className="input"
                minLength={10}
                placeholder="كلمة مرور قوية جديدة"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <button className="btn btn-secondary" type="submit">
              <KeyRound size={15} /> تحديث كلمة المرور
            </button>
          </form>
        </div>
      </div>

      {/* Courses Section */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div className="page-title-wrap">
            <div className="page-icon">
              <BookOpen size={18} color="var(--brand-cyan)" />
            </div>
            <div>
              <h3 className="card-title">المواد الدراسية المسجلة</h3>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                أضف موادك الدراسية الحالية وساعاتها المعتمدة لتنسيق المهام والاجتماعات
              </span>
            </div>
          </div>
          <Badge tone="cyan">{courses.length} مادة • {totalHours} ساعة</Badge>
        </div>

        <form onSubmit={handleAddCourse} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
          <input
            className="input"
            style={{ flex: 2, minWidth: 200 }}
            placeholder="اسم المادة (مثال: هندسة البرمجيات)"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            required
          />
          <input
            className="input"
            style={{ width: 130 }}
            placeholder="الكود (CS301)"
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
          />
          <input
            className="input"
            type="number"
            min="1"
            max="12"
            style={{ width: 110 }}
            placeholder="الساعات"
            value={courseHours}
            onChange={(e) => setCourseHours(e.target.value)}
          />
          <button className="btn btn-primary" type="submit">
            <Plus size={15} /> إضافة مادة
          </button>
        </form>

        {courses.length === 0 ? (
          <EmptyState
            title="لا توجد مواد دراسية مضافة"
            subtitle="استخدم النموذج بالأعلى لإضافة مواد الفصل الدراسي الحالي"
            icon={<BookOpen size={22} />}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>كود المادة</th>
                  <th>اسم المادة</th>
                  <th>الساعات المعتمدة</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c, idx) => (
                  <tr key={`${c.name}-${idx}`}>
                    <td><Badge tone="orchid">{c.code || "—"}</Badge></td>
                    <td><strong>{c.name}</strong></td>
                    <td>{c.hours ? `${c.hours} ساعات` : "—"}</td>
                    <td>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleRemoveCourse(idx)}>
                        <Trash2 size={13} /> حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
