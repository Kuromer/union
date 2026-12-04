import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

export const ThemeToggle: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`theme-toggle-btn ${isDark ? "is-dark" : "is-light"}`}
      aria-label={isDark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي"}
      title={isDark ? "التبديل للوضع النهاري" : "التبديل للوضع الليلي"}
    >
      <span className="theme-toggle-track">
        <span className="theme-toggle-thumb">
          <span className="theme-icon-sun">
            <Sun size={14} />
          </span>
          <span className="theme-icon-moon">
            <Moon size={14} />
          </span>
        </span>
      </span>
      <span className="theme-toggle-label">{isDark ? "الوضع الليلي" : "الوضع النهاري"}</span>
    </button>
  );
};
