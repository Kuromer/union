import { apiRequest } from "../api.js";
import { authState } from "../auth.js";
import { icon } from "../icons.js";
import { badge, emptyState, esc, loadingBox } from "../ui.js";

export async function renderMyTeamPage(container) {
  const user = authState.user;
  if (!user?.team) {
    container.innerHTML = emptyState("لا ينتمي حسابك لتيم حالياً", "", icon("users", 22));
    return;
  }

  container.innerHTML = loadingBox();
  try {
    const res = await apiRequest(`/teams/${user.team}/roster`);
    const team = res.team || {};
    const members = res.members || [];

    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("users", 20)}</div>
            <div>
              <h1 class="page-title">أعضاء فريقي — ${esc(team.name || "")} (${esc(team.code || "")})</h1>
              <div class="page-subtitle">قائمة الزملاء والقيادات داخل التيم (عرض الأسماء والأدوار فقط لحماية الخصوصية)</div>
            </div>
          </div>
        </div>

        <div class="card">
          ${
            !members.length
              ? emptyState("لا يوجد أعضاء مسجلون في هذا التيم", "", icon("users", 22))
              : `<div class="grid-3">
                  ${members
                    .map(
                      (m) => `
                      <div style="padding:14px 16px;border-radius:12px;background:var(--bg-subtle);border:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px">
                        <strong style="font-size:14.5px">${esc(m.full_name)}</strong>
                        ${badge(esc(m.role_display || m.role), m.role === "MEMBER" ? "cyan" : "violet")}
                      </div>
                    `
                    )
                    .join("")}
                </div>`
          }
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
  }
}
