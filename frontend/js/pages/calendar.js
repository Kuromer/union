import { apiRequest } from "../api.js";
import { can } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { badge, emptyState, esc, fmtDateTime, loadingBox } from "../ui.js";

export async function renderCalendarPage(container) {
  const canViewAll = can("task.view_all") || can("meeting.view");
  const now = new Date();
  let curYear = now.getFullYear();
  let curMonth = now.getMonth(); // 0-indexed
  let filterTeam = "";
  let selectedTypes = new Set(["task", "meeting", "event"]);
  let teams = [];
  let items = [];

  container.innerHTML = loadingBox();
  try {
    const tRes = await apiRequest("/teams/").catch(() => ({ results: [] }));
    teams = tRes.results || [];
  } catch {
    teams = [];
  }

  async function loadMonth() {
    const start = new Date(curYear, curMonth, 1).toISOString().slice(0, 10);
    const end = new Date(curYear, curMonth + 1, 0).toISOString().slice(0, 10);
    const params = new URLSearchParams({ from: start, to: end });
    if (selectedTypes.size > 0) params.set("types", Array.from(selectedTypes).join(","));
    if (filterTeam) params.set("team", filterTeam);
    const res = await apiRequest(`/calendar?${params.toString()}`);
    items = res.results || [];
    render();
  }

  function targetLink(it) {
    if (it.type === "task") return `/tasks/${it.id}`;
    if (it.type === "meeting") return `/meetings/${it.id}`;
    if (it.type === "event") return `/events`;
    return "";
  }

  function typeBadge(type) {
    if (type === "task") return badge("تسليم مهمة", "blue");
    if (type === "meeting") return badge("اجتماع", "cyan");
    if (type === "event") return badge("فعالية", "violet");
    return badge(esc(type), "orchid");
  }

  function render() {
    const monthLabel = new Date(curYear, curMonth, 1).toLocaleDateString("ar-EG", {
      month: "long",
      year: "numeric",
    });

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon" style="background:rgba(91,70,196,0.12);color:var(--brand-violet)">${icon("calendar", 20)}</div>
            <div>
              <h1 class="page-title">التقويم الموحد</h1>
              <div class="page-subtitle">مواعيد تسليم المهام والاجتماعات والفعاليات على مستوى التيمات والاتحاد</div>
            </div>
          </div>
          <div class="row" style="gap:8px">
            <button type="button" class="btn btn-secondary btn-sm" id="cal-prev">الشهر السابق</button>
            <strong style="padding:0 10px">${esc(monthLabel)}</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="cal-next">الشهر التالي</button>
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="flex-wrap:wrap;gap:12px">
            <div class="row" style="gap:14px;flex-wrap:wrap">
              <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;cursor:pointer">
                <input type="checkbox" class="cal-type-cb" value="task" ${selectedTypes.has("task") ? "checked" : ""} />
                <span>المهام (Deadline)</span>
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;cursor:pointer">
                <input type="checkbox" class="cal-type-cb" value="meeting" ${selectedTypes.has("meeting") ? "checked" : ""} />
                <span>الاجتماعات</span>
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:13.5px;cursor:pointer">
                <input type="checkbox" class="cal-type-cb" value="event" ${selectedTypes.has("event") ? "checked" : ""} />
                <span>الفعاليات</span>
              </label>
            </div>
            ${
              canViewAll && teams.length > 1
                ? `<select class="select" id="cal-team" style="max-width:220px">
                    <option value="">كل التيمات والاتحاد</option>
                    ${teams
                      .map(
                        (t) =>
                          `<option value="${esc(t.id)}" ${String(t.id) === String(filterTeam) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`
                      )
                      .join("")}
                  </select>`
                : ""
            }
          </div>
        </div>

        ${
          !items.length
            ? emptyState("لا توجد مواعيد في هذا الشهر", "اختر شهراً آخر أو عدّل فلاتر العرض", icon("calendar", 22))
            : `<div class="stack-md">
                ${items
                  .map((it) => {
                    const link = targetLink(it);
                    const teamTags = (it.teams || []).map((tc) => badge(esc(tc), "cyan")).join(" ");
                    return `
                      <div class="card" style="padding:14px 18px">
                        <div class="row-between" style="flex-wrap:wrap;gap:10px">
                          <div style="min-width:0;flex:1">
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                              ${typeBadge(it.type)}
                              <a href="${esc(link)}" data-link="${esc(link)}" style="font-weight:800;font-size:15px;color:var(--text-main)">
                                ${esc(it.title)}
                              </a>
                              ${it.scope_label ? badge(esc(it.scope_label), "violet") : teamTags}
                              ${it.is_overdue ? badge("متأخر", "orange") : ""}
                            </div>
                            <div style="font-size:12.5px;color:var(--text-muted);margin-top:6px">
                              الموعد: <strong style="color:var(--text-secondary)">${esc(fmtDateTime(it.start))}</strong>
                              ${it.location ? ` · المكان: <strong>${esc(it.location)}</strong>` : ""}
                            </div>
                          </div>
                          ${link ? `<a href="${esc(link)}" data-link="${esc(link)}" class="btn btn-secondary btn-sm">فتح</a>` : ""}
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
        }
      </div>
    `;

    container.querySelectorAll("[data-link]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(el.getAttribute("data-link"));
      });
    });

    container.querySelector("#cal-prev")?.addEventListener("click", () => {
      curMonth -= 1;
      if (curMonth < 0) {
        curMonth = 11;
        curYear -= 1;
      }
      loadMonth();
    });
    container.querySelector("#cal-next")?.addEventListener("click", () => {
      curMonth += 1;
      if (curMonth > 11) {
        curMonth = 0;
        curYear += 1;
      }
      loadMonth();
    });
    container.querySelector("#cal-team")?.addEventListener("change", (e) => {
      filterTeam = e.target.value;
      loadMonth();
    });
    container.querySelectorAll(".cal-type-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        if (cb.checked) selectedTypes.add(cb.value);
        else selectedTypes.delete(cb.value);
        loadMonth();
      });
    });
  }

  await loadMonth();
}
