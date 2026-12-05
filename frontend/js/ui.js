import { icon } from "./icons.js";

export function esc(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export const STATUS_LABELS = {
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

export function badge(text, tone = "violet") {
  return `<span class="badge badge-${tone}">${text}</span>`;
}

export function statusBadge(status) {
  const info = STATUS_LABELS[status] || { label: status || "—", tone: "violet" };
  return badge(esc(info.label), info.tone);
}

export function progressBar(value, color = "var(--brand-cyan)") {
  const pct = Math.min(100, Math.max(0, Number(value) || 0));
  return `
    <div style="width:100%;height:7px;border-radius:999px;background:var(--bg-subtle);overflow:hidden">
      <div style="width:${pct}%;height:100%;background:${color};transition:width 0.3s ease"></div>
    </div>
  `;
}

export function statCard({ label, value, sub = "", accent = "var(--brand-violet)", iconHtml = "", to = "", rate = undefined }) {
  const cardHtml = `
    <div class="stat-card" style="border-right-color:${accent};height:100%">
      <div style="min-width:0;flex:1">
        <div class="stat-label" style="display:flex;align-items:center;gap:6px">
          <span>${esc(label)}</span>
          ${to ? icon("arrowLeft", 13) : ""}
        </div>
        <div class="stat-value" style="color:${accent};margin-top:3px">${esc(value)}</div>
        ${sub ? `<div style="font-size:12px;color:var(--text-muted);margin-top:4px">${esc(sub)}</div>` : ""}
        ${rate !== undefined ? `<div style="margin-top:8px">${progressBar(rate, accent)}</div>` : ""}
      </div>
      ${
        iconHtml
          ? `<div style="width:42px;height:42px;border-radius:12px;background:var(--bg-subtle);color:${accent};display:grid;place-items:center;flex-shrink:0">${iconHtml}</div>`
          : ""
      }
    </div>
  `;
  if (to) {
    return `<a href="${esc(to)}" data-link="${esc(to)}" class="clickable-card">${cardHtml}</a>`;
  }
  return cardHtml;
}

export function loadingBox(text = "جاري التحميل...") {
  return `<div class="card" style="text-align:center;padding:40px;color:var(--text-muted)">${esc(text)}</div>`;
}

export function emptyState(title, subtitle = "", iconHtml = "") {
  return `
    <div class="empty-state">
      ${iconHtml ? `<div class="page-icon" style="color:var(--brand-violet)">${iconHtml}</div>` : ""}
      <strong style="color:var(--text-main);font-size:15px">${esc(title)}</strong>
      ${subtitle ? `<span style="font-size:13px">${esc(subtitle)}</span>` : ""}
    </div>
  `;
}

export function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("ar-EG");
}

export function fmtDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("ar-EG");
}

let modalRootEl = null;

function ensureModalRoot() {
  if (!modalRootEl) {
    modalRootEl = document.getElementById("modal-root");
    if (!modalRootEl) {
      modalRootEl = document.createElement("div");
      modalRootEl.id = "modal-root";
      document.body.appendChild(modalRootEl);
    }
  }
  return modalRootEl;
}

export function closeModal() {
  const root = ensureModalRoot();
  root.innerHTML = "";
}

export function openModal(title, bodyHtml, onMount) {
  const root = ensureModalRoot();
  root.innerHTML = `
    <div class="modal-backdrop" id="active-modal-backdrop">
      <div class="modal-box" id="active-modal-box">
        <div class="card-header">
          <h3 class="card-title">${esc(title)}</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="modal-close-btn">${icon("x", 16)}</button>
        </div>
        <div id="modal-body-slot">${bodyHtml}</div>
      </div>
    </div>
  `;
  const backdrop = document.getElementById("active-modal-backdrop");
  const box = document.getElementById("active-modal-box");
  document.getElementById("modal-close-btn")?.addEventListener("click", closeModal);
  backdrop?.addEventListener("click", closeModal);
  box?.addEventListener("click", (e) => e.stopPropagation());
  if (onMount) onMount(document.getElementById("modal-body-slot"));
}
