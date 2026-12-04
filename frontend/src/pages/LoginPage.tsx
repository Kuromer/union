import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, LogIn, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ThemeToggle } from "../components/ThemeToggle";

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await login(username.trim(), password);
      if (user.must_change_password) {
        navigate("/change-password", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (err: any) {
      setError(err.message || "بيانات غير صحيحة.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 20,
        background:
          "radial-gradient(circle at 15% 15%, rgba(12,162,216,0.22), transparent 40%), radial-gradient(circle at 85% 85%, rgba(211,97,37,0.18), transparent 40%), linear-gradient(135deg, #6a38bc 0%, #9557b1 50%, #086ed2 100%)",
      }}
    >
      <div style={{ position: "fixed", top: 18, left: 18, zIndex: 30 }}>
        <ThemeToggle />
      </div>
      <div
        className="card"
        style={{
          maxWidth: 440,
          width: "100%",
          padding: 32,
          borderRadius: 22,
          boxShadow: "0 20px 60px rgba(27,23,48,0.28)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div
            style={{
              width: 64,
              height: 64,
              margin: "0 auto 14px",
              borderRadius: 18,
              background: "linear-gradient(135deg, #6a38bc, #0ca2d8)",
              color: "#fff",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 8px 24px rgba(106,56,188,0.3)",
            }}
          >
            <ShieldCheck size={32} />
          </div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: "var(--brand-violet)" }}>
            UNION Platform
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--text-muted)" }}>
            بوابة إدارة الاتحاد الطلابي — تسجيل الدخول الآمن
          </p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>اسم المستخدم</label>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="مثال: president"
              required
              autoFocus
            />
          </div>

          <div className="field">
            <label>كلمة المرور</label>
            <input
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••"
              required
            />
          </div>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={submitting}
            style={{ width: "100%", padding: "11px 16px", fontSize: 15, marginTop: 6 }}
          >
            <LogIn size={18} />
            {submitting ? "جاري التحقق..." : "تسجيل الدخول"}
          </button>
        </form>

        <div
          style={{
            marginTop: 20,
            paddingTop: 14,
            borderTop: "1px solid var(--border-color)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            fontSize: 12,
            color: "var(--text-muted)",
          }}
        >
          <Lock size={13} />
          <span>محمي بنظام JWT مع عزل كامل للصلاحيات والسكور</span>
        </div>
      </div>
    </div>
  );
};
