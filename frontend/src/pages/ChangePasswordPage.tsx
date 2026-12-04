import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export const ChangePasswordPage: React.FC = () => {
  const { refreshMe, logout } = useAuth();
  const navigate = useNavigate();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword !== confirm) {
      setError("كلمة المرور الجديدة وتأكيدها غير متطابقتين.");
      return;
    }
    setSaving(true);
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });
      await refreshMe();
      navigate("/", { replace: true });
    } catch (err: any) {
      setError(err.message || "تعذر تغيير كلمة المرور.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 20,
        background: "linear-gradient(135deg, var(--brand-violet), var(--brand-blue))",
      }}
    >
      <div className="card" style={{ maxWidth: 440, width: "100%", padding: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <KeyRound size={24} color="var(--brand-amber)" />
          <h2 style={{ margin: 0, fontSize: 20 }}>تغيير كلمة المرور الإجباري</h2>
        </div>
        <p style={{ fontSize: 13.5, color: "var(--text-muted)", marginBottom: 18 }}>
          يجب تعيين كلمة مرور شخصية جديدة (10 أحرف على الأقل) قبل متابعة استخدام المنصة.
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>كلمة المرور الحالية / المؤقتة</label>
            <input
              type="password"
              className="input"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>كلمة المرور الجديدة</label>
            <input
              type="password"
              className="input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={10}
              required
            />
          </div>
          <div className="field">
            <label>تأكيد كلمة المرور الجديدة</label>
            <input
              type="password"
              className="input"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={10}
              required
            />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn btn-primary" type="submit" disabled={saving} style={{ flex: 1 }}>
              {saving ? "جاري الحفظ..." : "حفظ ومتابعة"}
            </button>
            <button className="btn btn-ghost" type="button" onClick={logout}>
              خروج
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
