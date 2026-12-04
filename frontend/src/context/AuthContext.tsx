import React, { createContext, useContext, useEffect, useState } from "react";
import { apiRequest, clearTokens, getTokens, setTokens } from "../api/client";
import { UserProfile } from "../types";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  can: (permCode: string) => boolean;
  setUserDirectly: (u: UserProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = async () => {
    const { access } = getTokens();
    if (!access) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiRequest<UserProfile>("/me");
      setUser(me);
    } catch (err: any) {
      if (err?.code === "PASSWORD_CHANGE_REQUIRED") {
        // Keep partial state so ChangePasswordPage renders
        setUser((prev) => prev || ({ must_change_password: true } as UserProfile));
      } else {
        clearTokens();
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshMe();
    const handleInvalid = () => {
      clearTokens();
      setUser(null);
      setLoading(false);
    };
    window.addEventListener("union:auth-invalid", handleInvalid);
    return () => window.removeEventListener("union:auth-invalid", handleInvalid);
  }, []);

  const login = async (username: string, password: string) => {
    const data = await apiRequest<{ access: string; refresh: string; user: UserProfile }>(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      }
    );
    setTokens(data.access, data.refresh);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    const { refresh } = getTokens();
    if (refresh) {
      try {
        await apiRequest("/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refresh }),
        });
      } catch {
        // ignore network errors on logout
      }
    }
    clearTokens();
    setUser(null);
  };

  const can = (permCode: string) => {
    if (!user || !user.permissions) return false;
    const scope = user.permissions[permCode];
    return Boolean(scope && scope !== "NONE");
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, logout, refreshMe, can, setUserDirectly: setUser }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
