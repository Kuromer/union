import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, X } from "lucide-react";

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
  icon?: React.ReactNode;
  to?: string;
  rate?: number;
}> = ({ label, value, sub, accent = "var(--brand-violet)", icon, to, rate }) => {
  const inner = (
    <div
      className={`stat-card ${to ? "clickable-card" : ""}`}
      style={{ borderRightColor: accent, height: "100%" }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span>{label}</span>
          {to && <ArrowLeft size={13} style={{ opacity: 0.7 }} />}
        </div>
        <div className="stat-value" style={{ color: accent, marginTop: 2 }}>
          {value}
        </div>
        {sub && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>{sub}</div>}
        {rate !== undefined && (
          <div style={{ marginTop: 8 }}>
            <div
              style={{
                width: "100%",
                height: 5,
                borderRadius: 999,
                background: "var(--bg-subtle)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, Math.max(0, rate))}%`,
                  height: "100%",
                  background: accent,
                }}
              />
            </div>
          </div>
        )}
      </div>
      {icon && (
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: `${accent}1A`,
            color: accent,
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
      )}
    </div>
  );

  if (to) {
    return (
      <Link to={to} style={{ display: "block", textDecoration: "none", color: "inherit" }}>
        {inner}
      </Link>
    );
  }
  return inner;
};

export const Badge: React.FC<{
  tone?: "violet" | "orchid" | "cyan" | "blue" | "amber" | "orange";
  children: React.ReactNode;
}> = ({ tone = "violet", children }) => <span className={`badge badge-${tone}`}>{children}</span>;

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="card-header">
          <h3 className="card-title">{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} type="button">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const ProgressBar: React.FC<{ value: number; color?: string }> = ({
  value,
  color = "var(--brand-cyan)",
}) => (
  <div
    style={{
      width: "100%",
      height: 8,
      borderRadius: 999,
      background: "var(--bg-subtle)",
      overflow: "hidden",
    }}
  >
    <div
      style={{
        width: `${Math.min(100, Math.max(0, value))}%`,
        height: "100%",
        background: color,
        transition: "width 0.3s ease",
      }}
    />
  </div>
);

export const LoadingBox: React.FC<{ text?: string }> = ({ text = "جاري التحميل..." }) => (
  <div className="card" style={{ textAlign: "center", padding: 40, color: "var(--text-muted)" }}>
    {text}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
}> = ({ title, subtitle, icon }) => (
  <div className="empty-state">
    {icon && (
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          background: "var(--bg-subtle)",
          color: "var(--brand-violet)",
          display: "grid",
          placeItems: "center",
          marginBottom: 4,
        }}
      >
        {icon}
      </div>
    )}
    <strong style={{ color: "var(--text-main)", fontSize: 15 }}>{title}</strong>
    {subtitle && <span style={{ fontSize: 13 }}>{subtitle}</span>}
  </div>
);

export const STATUS_LABELS: Record<string, { label: string; tone: "violet" | "orchid" | "cyan" | "blue" | "amber" | "orange" }> = {
  NEW: { label: "جديدة", tone: "cyan" },
  IN_PROGRESS: { label: "قيد التنفيذ", tone: "blue" },
  SUBMITTED: { label: "تم التسليم", tone: "orchid" },
  RETURNED: { label: "مرتجعة", tone: "amber" },
  ACCEPTED: { label: "مقبولة", tone: "violet" },
  PENDING: { label: "معلق", tone: "amber" },
  APPROVED: { label: "موافق عليه", tone: "cyan" },
  REJECTED: { label: "مرفوض", tone: "orange" },
  CANCELLED: { label: "ملغي", tone: "orange" },
  PLANNED: { label: "مجدول", tone: "blue" },
  HELD: { label: "منعقد", tone: "cyan" },
  ACTIVE: { label: "سارية", tone: "cyan" },
  UPCOMING: { label: "قادمة", tone: "blue" },
  EXPIRED: { label: "منتهية", tone: "orange" },
  DRAFT: { label: "مسودة", tone: "amber" },
  FINAL: { label: "معتمد", tone: "violet" },
  OPEN: { label: "مفتوحة", tone: "cyan" },
  CLOSED: { label: "مغلقة", tone: "orchid" },
  CONFIRMED: { label: "مؤكدة", tone: "blue" },
  PLANNING: { label: "قيد التخطيط", tone: "orchid" },
  DONE: { label: "منتهية", tone: "violet" },
  PRESENT: { label: "حاضر", tone: "cyan" },
  ABSENT_EXCUSED: { label: "غياب بعذر", tone: "amber" },
  ABSENT_UNEXCUSED: { label: "غياب بدون عذر", tone: "orange" },
  LOW: { label: "منخفضة", tone: "cyan" },
  MEDIUM: { label: "متوسطة", tone: "blue" },
  HIGH: { label: "عالية", tone: "amber" },
  URGENT: { label: "عاجلة", tone: "orange" },
};

export function renderStatusBadge(status: string) {
  const info = STATUS_LABELS[status] || { label: status, tone: "violet" as const };
  return <Badge tone={info.tone}>{info.label}</Badge>;
}
