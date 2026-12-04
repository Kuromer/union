import React, { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ShieldX } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { UserProfile } from "../types";
import { LoadingBox } from "./UI";

export const ProtectedRoute: React.FC<{
  requiredPermission?: string;
  children: React.ReactNode;
}> = ({ requiredPermission, children }) => {
  const { user, setUserDirectly, logout } = useAuth();
  const location = useLocation();
  const [status, setStatus] = useState<"checking" | "allowed" | "forbidden" | "unauth" | "pw_change">("checking");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    const verify = async () => {
      setStatus("checking");
      try {
        const q = requiredPermission ? `?permission=${encodeURIComponent(requiredPermission)}` : "";
        const res = await apiRequest<{ authorized: boolean; user: UserProfile }>(`/auth/verify-access${q}`);
        if (!active) return;
        setUserDirectly(res.user);
        setStatus("allowed");
      } catch (err: any) {
        if (!active) return;
        if (err?.code === "PASSWORD_CHANGE_REQUIRED") {
          setStatus("pw_change");
        } else if (err?.status === 401 || err?.code === "ACCOUNT_FROZEN") {
          await logout();
          setStatus("unauth");
        } else if (err?.status === 403) {
          setErrorMsg(err.message || "ليس لديك صلاحية للوصول إلى هذه الصفحة.");
          setStatus("forbidden");
        } else {
          setStatus("unauth");
        }
      }
    };
    verify();
    return () => {
      active = false;
    };
  }, [location.pathname, requiredPermission]);

  if (!user || status === "unauth") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (status === "pw_change" || user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  if (status === "checking") {
    return <LoadingBox text="جاري التحقق من الهوية والصلاحيات..." />;
  }

  if (status === "forbidden") {
    return (
      <div className="card" style={{ textAlign: "center", padding: 48, maxWidth: 520, margin: "40px auto" }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            background: "rgba(211, 97, 37, 0.14)",
            color: "var(--brand-orange)",
            display: "grid",
            placeItems: "center",
            margin: "0 auto 16px",
          }}
        >
          <ShieldX size={32} />
        </div>
        <h2 style={{ margin: "0 0 8px", color: "var(--brand-orange)" }}>غير مصرح لك بالوصول</h2>
        <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>{errorMsg}</p>
        <Link to="/" className="btn btn-primary">
          العودة إلى لوحة التحكم
        </Link>
      </div>
    );
  }

  return <>{children}</>;
};
