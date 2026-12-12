import { apiRequest, downloadProtected, fetchAllPages } from "../api.js";
import { authState, can, isPresidentLike } from "../auth.js";
import { icon } from "../icons.js";
import { badge, closeModal, emptyState, esc, fmtDateTime, loadingBox, openModal, showToast } from "../ui.js";

export async function renderScoringPage(container) {
  const user = authState.user;
  const canEditBoth = isPresidentLike(user) || user?.role === "HEAD_HR";
  const canTotal = can("score.total.view");
  const canHeadView = can("score.head.view") || can("score.head.write");
  const canHrView = can("score.hr.view") || can("score.hr.write");
  const canReportsView = can("score.hr_report.view");
  const canReportsManage = can("score.hr_report.manage");

  if (user?.role === "HR_MONITOR" && !user?.is_superuser && !(user?.monitored_team_ids || []).length) {
    container.innerHTML = `<div class="alert alert-error">لم يتم تعيينك لمراقبة أي تيم حالياً، لذا لا يمكنك الوصول لنظام السكور والتقييمات حتى يتم تعيين تيم لك.</div>`;
    return;
  }

  let activeTab = canTotal ? "leaderboard" : canHeadView ? "head" : canHrView ? "hr" : "reports";
  let periods = [];
  let selectedPeriod = "";
  let teams = [];
  let selectedTeam = "";
  let criteria = [];
  let users = [];

  let leaderboardRows = [];
  let headScores = [];
  let hrScores = [];
  let headTaskTotals = {};
  let hrTaskTotals = {};
  let reports = [];

  container.innerHTML = loadingBox();

  try {
    const [pRes, tRes, cRes, uRes] = await Promise.all([
      fetchAllPages("/scoring/periods/"),
      fetchAllPages("/teams/").catch(() => ({ results: [] })),
      fetchAllPages("/scoring/criteria/").catch(() => ({ results: [] })),
      can("user.view") ? fetchAllPages("/users/").catch(() => ({ results: [] })) : Promise.resolve({ results: [] }),
    ]);
    periods = pRes.results || [];
    teams = tRes.results || [];
    criteria = (cRes.results || []).filter((c) => c.is_active);
    users = (uRes.results || []).filter(
      (u) =>
        u.is_active &&
        !u.is_superuser &&
        !["PRESIDENT", "VICE_PRESIDENT", "CONSULTANT"].includes(u.role) &&
        String(u.id) !== String(user?.id) &&
        (user?.role !== "HR_MONITOR" || u.role === "MEMBER")
    );
    selectedPeriod = periods.find((p) => p.status === "OPEN")?.id || periods[0]?.id || "";
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    return;
  }

  async function loadData() {
    const pQuery = selectedPeriod ? `period=${encodeURIComponent(selectedPeriod)}` : "";
    const tQuery = selectedTeam ? `&team=${encodeURIComponent(selectedTeam)}` : "";

    const tasks = [];
    if (canTotal && activeTab === "leaderboard") {
      tasks.push(
        apiRequest(`/scoring/leaderboard?${pQuery}${tQuery}`).then((r) => {
          leaderboardRows = r.results || [];
        })
      );
    }
    if (canHeadView && (activeTab === "head" || (activeTab === "leaderboard" && canEditBoth))) {
      tasks.push(
        fetchAllPages(`/scoring/head/scores/?${pQuery}${tQuery}`).then((r) => {
          headScores = r.results || [];
        }),
        apiRequest(`/scoring/head/scores/task-totals?${pQuery}`)
          .then((r) => {
            headTaskTotals = r || {};
          })
          .catch(() => {
            headTaskTotals = {};
          })
      );
    }
    if (canHrView && (activeTab === "hr" || (activeTab === "leaderboard" && canEditBoth))) {
      tasks.push(
        fetchAllPages(`/scoring/hr/scores/?${pQuery}${tQuery}`).then((r) => {
          hrScores = r.results || [];
        }),
        apiRequest(`/scoring/hr/scores/task-totals?${pQuery}`)
          .then((r) => {
            hrTaskTotals = r || {};
          })
          .catch(() => {
            hrTaskTotals = {};
          })
      );
    }
    if (canReportsView && activeTab === "reports") {
      tasks.push(
        fetchAllPages(`/scoring/hr/reports/?${pQuery}`).then((r) => {
          reports = r.results || [];
        })
      );
    }

    await Promise.all(tasks);
    render();
  }

  function openScoreModal(kind, existing = null, prefillMemberId = "") {
    const crits = criteria.filter((c) => c.kind === kind);
    const canAddBonus = kind === "HEAD" && (canEditBoth || user?.role === "HR_MONITOR");
    const scoreList = kind === "HEAD" ? headScores : hrScores;
    const taskMap = kind === "HEAD" ? headTaskTotals : hrTaskTotals;
    const findExistingFor = (memId) =>
      scoreList.find((s) => String(s.member) === String(memId) && String(s.period) === String(selectedPeriod)) || null;

    const eligible = users.filter((u) => {
      if (kind === "HEAD" && !canEditBoth && user?.role !== "HR_MONITOR") {
        return String(u.team) === String(user?.team);
      }
      return true;
    });
    const initialMemberId = existing?.member || prefillMemberId || eligible[0]?.id || "";
    let activeScore = existing || findExistingFor(initialMemberId);
    const lockMemberSelect = Boolean(existing || prefillMemberId);
    const existingByCrit = new Map((activeScore?.score_items || []).map((i) => [String(i.criterion), i.points]));

    openModal(
      `${activeScore ? "تعديل" : "إضافة"} تقييم ${kind === "HEAD" ? "الهيد" : "الـ HR (السلوك والالتزام)"}`,
      `
        <form id="sc-modal-form" class="stack-md">
          <div id="sc-modal-err"></div>
          <div id="sc-cap-info" class="alert alert-info"></div>
          <div class="field">
            <label class="label">العضو</label>
            <select class="select" name="member" id="sc-member-sel" ${lockMemberSelect ? "disabled" : ""} required>
              ${eligible
                .map(
                  (u) => `<option value="${esc(u.id)}" ${String(u.id) === String(initialMemberId) ? "selected" : ""}>${esc(u.full_name)} ${u.team_code ? `(${esc(u.team_code)})` : ""}</option>`
                )
                .join("")}
            </select>
          </div>
          ${
            !crits.length
              ? `<div class="alert alert-error">لا توجد معايير نشطة من نوع ${kind}.</div>`
              : `<div class="stack-sm">
                  ${crits
                    .map(
                      (c) => `
                      <div class="row-between" style="padding:8px 10px;border:1px solid var(--border);border-radius:10px">
                        <span><strong>${esc(c.name)}</strong> <span style="font-size:12px;color:var(--text-muted)">(بحد أقصى ${esc(c.max_points)})</span></span>
                        <input class="input sc-crit-pts" data-crit="${esc(c.id)}" type="number" min="0" max="${esc(c.max_points)}" step="0.5" value="${esc(existingByCrit.get(String(c.id)) ?? 0)}" style="width:110px" required />
                      </div>
                    `
                    )
                    .join("")}
                </div>`
          }
          ${
            canAddBonus
              ? `<div class="field">
                  <label class="label">بونص إضافي من الـ HR / الإدارة (اختياري)</label>
                  <input class="input" type="number" min="0" step="0.5" name="bonus" id="sc-bonus-inp" value="${esc(activeScore?.bonus ?? 0)}" placeholder="0" />
                  <div style="font-size:11.5px;color:var(--text-muted);margin-top:3px">يُضاف فوق تقييم الهيد لمنح بونص للعضو عند الحاجة.</div>
                </div>`
              : ""
          }
          <div class="field"><label class="label">ملاحظات</label><textarea class="textarea" name="note" id="sc-note-inp" rows="2">${esc(activeScore?.note || "")}</textarea></div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="sc-modal-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary" ${!crits.length ? "disabled" : ""}>حفظ التقييم</button>
          </div>
        </form>
      `,
      (slot) => {
        const memSel = slot.querySelector("#sc-member-sel");
        const capInfo = slot.querySelector("#sc-cap-info");
        const noteInp = slot.querySelector("#sc-note-inp");
        const bonusInp = slot.querySelector("#sc-bonus-inp");

        const syncMemberState = (updateFields = false) => {
          const mid = lockMemberSelect ? initialMemberId : memSel?.value;
          activeScore = existing || findExistingFor(mid);
          const taskPts = Number(taskMap[String(mid)] || 0);
          if (capInfo) {
            if (kind === "HR") {
              capInfo.textContent = `السلوك والالتزام الشهري: بحد أقصى 20 درجة (يُضاف إلى 20 ديدلاين + 20 جودة مهام = 60 درجة · نقاط المهام الحالية: ${taskPts})${activeScore ? " — سيتم تحديث التقييم المسجل حالياً" : ""}`;
            } else {
              const allowedHead = Math.max(0, 40 - taskPts);
              capInfo.textContent = `درجات الهيد: 40 درجة شهرياً (نقاط مهام الهيد الحالية: ${taskPts} · المتاح للهيد: ${allowedHead})، ويمكن للـ HR تعديلها وإضافة بونص.${activeScore ? " — سيتم تحديث التقييم المسجل حالياً" : ""}`;
            }
          }
          if (updateFields) {
            const byCrit = new Map((activeScore?.score_items || []).map((i) => [String(i.criterion), i.points]));
            slot.querySelectorAll(".sc-crit-pts").forEach((inp) => {
              inp.value = byCrit.get(String(inp.dataset.crit)) ?? 0;
            });
            if (noteInp) noteInp.value = activeScore?.note || "";
            if (bonusInp) bonusInp.value = activeScore?.bonus ?? 0;
          }
        };

        syncMemberState(false);
        memSel?.addEventListener("change", () => syncMemberState(true));
        slot.querySelector("#sc-modal-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#sc-modal-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = slot.querySelector("#sc-modal-err");
          errEl.innerHTML = "";
          const fd = new FormData(e.target);
          const mid = lockMemberSelect ? initialMemberId : fd.get("member");
          const matched = existing || findExistingFor(mid);
          const items = Array.from(slot.querySelectorAll(".sc-crit-pts")).map((inp) => ({
            criterion: inp.dataset.crit,
            points: Number(inp.value || 0),
          }));
          const payload = {
            period: selectedPeriod,
            member: mid,
            note: String(fd.get("note") || ""),
            items,
          };
          if (canAddBonus) {
            payload.bonus = Number(fd.get("bonus") || 0);
          }
          const base = kind === "HEAD" ? "/scoring/head/scores/" : "/scoring/hr/scores/";
          try {
            if (matched) {
              await apiRequest(`${base}${matched.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
            } else {
              await apiRequest(base, { method: "POST", body: JSON.stringify(payload) });
            }
            closeModal();
            showToast("تم حفظ التقييم مباشرة.", "success");
            await loadData();
          } catch (err) {
            errEl.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function openReportUploadModal() {
    openModal(
      "رفع التقرير الشهري لحالة تيم الـ HR وأداء أعضائه",
      `
        <form id="hr-rep-form" class="stack-md">
          <div id="hr-rep-err"></div>
          <div class="field">
            <label class="label">فترة التقييم (الشهر)</label>
            <select class="select" name="period">
              ${periods.map((p) => `<option value="${esc(p.id)}" ${String(p.id) === String(selectedPeriod) ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field"><label class="label">عنوان التقرير</label><input class="input" name="title" required placeholder="مثال: تقرير أداء تيم HR لشهر ديسمبر" /></div>
          <div class="field"><label class="label">ملف التقرير (PDF / DOCX / صورة / CSV)</label><input class="input" type="file" name="file" required /></div>
          <div class="field"><label class="label">ملاحظات إضافية</label><textarea class="textarea" name="notes" rows="2"></textarea></div>
          <div class="row-end">
            <button type="button" class="btn btn-secondary" id="hr-rep-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${icon("upload", 15)} رفع التقرير</button>
          </div>
        </form>
      `,
      (slot) => {
        slot.querySelector("#hr-rep-cancel")?.addEventListener("click", closeModal);
        slot.querySelector("#hr-rep-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await apiRequest("/scoring/hr/reports/", { method: "POST", body: new FormData(e.target) });
            closeModal();
            showToast("تم رفع التقرير الشهري للـ HR بنجاح.", "success");
            await loadData();
          } catch (err) {
            slot.querySelector("#hr-rep-err").innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  function render() {
    container.innerHTML = `
      <div class="stack-lg">
        <div class="page-header">
          <div class="page-title-wrap">
            <div class="page-icon">${icon("award", 20)}</div>
            <div>
              <h1 class="page-title">نظام السكور والتقييمات الشهرية</h1>
              <div class="page-subtitle">التقييم الشهري التلقائي حسب التقويم الزمني (باستثناء الاستشاريين) + التقارير الشهرية للـ HR</div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="flex-wrap:wrap;gap:12px">
            <div class="tabs">
              ${canTotal ? `<button type="button" class="tab ${activeTab === "leaderboard" ? "active" : ""}" data-tab="leaderboard">السكور النهائي والترتيب</button>` : ""}
              ${canHeadView ? `<button type="button" class="tab ${activeTab === "head" ? "active" : ""}" data-tab="head">تقييمات الهيد</button>` : ""}
              ${canHrView ? `<button type="button" class="tab ${activeTab === "hr" ? "active" : ""}" data-tab="hr">تقييمات الـ HR</button>` : ""}
              ${canReportsView ? `<button type="button" class="tab ${activeTab === "reports" ? "active" : ""}" data-tab="reports">التقارير الشهرية للـ HR</button>` : ""}
            </div>
            <div class="row" style="gap:10px;flex-wrap:wrap">
              <select class="select" id="sc-period-sel" style="min-width:170px">
                ${periods.map((p) => `<option value="${esc(p.id)}" ${String(p.id) === String(selectedPeriod) ? "selected" : ""}>${esc(p.name)} (${p.status === "OPEN" ? "مفتوحة" : "مغلقة"})</option>`).join("")}
              </select>
              ${
                activeTab !== "reports" && teams.length > 1 && (isPresidentLike(user) || ["VICE_PRESIDENT", "HEAD_HR", "HR_MONITOR"].includes(user?.role))
                  ? `<select class="select" id="sc-team-sel" style="min-width:170px">
                      <option value="">كل التيمات</option>
                      ${teams.map((t) => `<option value="${esc(t.id)}" ${String(t.id) === String(selectedTeam) ? "selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}
                    </select>`
                  : ""
              }
            </div>
          </div>
        </div>

        ${
          activeTab === "leaderboard"
            ? `<div class="card">
                <div class="card-header">
                  <h2 class="card-title">جدول السكور النهائي</h2>
                  ${canEditBoth ? `<span style="font-size:12.5px;color:var(--text-muted)">يحق لرئيس الاتحاد وHead HR تعديل درجات الهيد والـ HR مباشرة</span>` : ""}
                </div>
                ${
                  !leaderboardRows.length
                    ? emptyState("لا توجد تقييمات مسجلة في هذه الفترة", "", icon("award", 22))
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead>
                            <tr>
                              <th>#</th><th>العضو</th><th>التيم</th><th>تقييم الهيد (أساسي + مهام)</th><th>تقييم الـ HR (أساسي + مهام)</th><th>السكور النهائي</th><th>الحالة</th>
                              ${canEditBoth ? `<th>تعديل مباشر</th>` : ""}
                            </tr>
                          </thead>
                          <tbody>
                            ${leaderboardRows
                              .map((r) => {
                                const hMatch = headScores.find((s) => String(s.member) === String(r.member_id));
                                const hrMatch = hrScores.find((s) => String(s.member) === String(r.member_id));
                                return `
                                  <tr>
                                    <td><strong>#${esc(r.rank)}</strong></td>
                                    <td><strong>${esc(r.member_name)}</strong></td>
                                    <td>${badge(esc(r.team_code || "—"), "cyan")}</td>
                                    <td><strong>${esc(r.head_score !== null && r.head_score !== undefined ? Number(r.head_score).toFixed(1) : "—")}</strong> <span style="font-size:11.5px;color:var(--text-muted)">(${esc(r.head_direct_score ?? 0)} + ${esc(r.head_task_score || 0)}${r.head_bonus ? ` · بونص +${esc(r.head_bonus)}` : ""})</span></td>
                                    <td><strong>${esc(r.hr_score !== null && r.hr_score !== undefined ? Number(r.hr_score).toFixed(1) : "—")}</strong> <span style="font-size:11.5px;color:var(--text-muted)">(سلوك ${esc(r.hr_direct_score ?? 0)} + ديدلاين ${esc(r.hr_deadline_score || 0)} + جودة ${esc(r.hr_quality_score || 0)})</span></td>
                                    <td><strong style="color:var(--brand);font-size:16px">${esc(r.total_score)}</strong></td>
                                    <td>${r.is_complete ? badge("مكتمل", "emerald") : badge("جزئي", "amber")}</td>
                                    ${
                                      canEditBoth
                                        ? `<td class="row" style="gap:6px">
                                            <button type="button" class="btn btn-ghost btn-sm pres-edit-head" data-member="${esc(r.member_id)}" data-score-id="${esc(hMatch?.id || "")}">هيد</button>
                                            <button type="button" class="btn btn-ghost btn-sm pres-edit-hr" data-member="${esc(r.member_id)}" data-score-id="${esc(hrMatch?.id || "")}">HR</button>
                                          </td>`
                                        : ""
                                    }
                                  </tr>
                                `;
                              })
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
                }
              </div>`
            : ""
        }

        ${
          activeTab === "head"
            ? `<div class="card">
                <div class="card-header">
                  <h2 class="card-title">تقييمات الهيد</h2>
                  ${can("score.head.write") ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-head">${icon("plus", 15)} تقييم عضو</button>` : ""}
                </div>
                ${
                  !headScores.length
                    ? emptyState("لا توجد تقييمات هيد مسجلة", "", icon("award", 22))
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead><tr><th>العضو</th><th>التيم</th><th>تقييم الهيد</th><th>نقاط المهام</th><th>الحالة</th><th></th></tr></thead>
                          <tbody>
                            ${headScores
                              .map(
                                (s) => `
                                <tr>
                                  <td><strong>${esc(s.member_name)}</strong></td>
                                  <td>${badge(esc(s.member_team_code || "—"), "cyan")}</td>
                                  <td><strong>${esc(s.total)}</strong>${Number(s.bonus || 0) > 0 ? ` ${badge(`بونص +${esc(s.bonus)}`, "emerald")}` : ""}</td>
                                  <td>${esc(headTaskTotals[String(s.member)] ?? 0)}</td>
                                  <td>${badge(s.status === "SUBMITTED" ? "معتمد" : "مسودة", s.status === "SUBMITTED" ? "violet" : "amber")}</td>
                                  <td class="row" style="gap:6px">
                                    ${can("score.head.write") && (s.status !== "SUBMITTED" || canEditBoth || user?.role === "HR_MONITOR") ? `<button type="button" class="btn btn-ghost btn-sm edit-head-btn" data-id="${esc(s.id)}">${icon("edit", 14)}</button>` : ""}
                                    ${can("score.head.write") && s.status !== "SUBMITTED" ? `<button type="button" class="btn btn-secondary btn-sm submit-head-btn" data-id="${esc(s.id)}">إرسال نهائي</button>` : ""}
                                  </td>
                                </tr>
                              `
                              )
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
                }
              </div>`
            : ""
        }

        ${
          activeTab === "hr"
            ? `<div class="card">
                <div class="card-header">
                  <h2 class="card-title">تقييمات الـ HR (السلوك والالتزام الشهري / 20)</h2>
                  ${can("score.hr.write") ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-hr">${icon("plus", 15)} تقييم عضو</button>` : ""}
                </div>
                ${
                  !hrScores.length
                    ? emptyState("لا توجد تقييمات HR مسجلة", "", icon("award", 22))
                    : `<div class="table-wrap">
                        <table class="table">
                          <thead><tr><th>العضو</th><th>التيم</th><th>السلوك والالتزام (20)</th><th>نقاط المهام (40)</th><th>المقيّم</th><th></th></tr></thead>
                          <tbody>
                            ${hrScores
                              .map(
                                (s) => `
                                <tr>
                                  <td><strong>${esc(s.member_name)}</strong></td>
                                  <td>${badge(esc(s.member_team_code || "—"), "cyan")}</td>
                                  <td><strong>${esc(s.total)}</strong></td>
                                  <td>${esc(hrTaskTotals[String(s.member)] ?? 0)}</td>
                                  <td>${esc(s.monitor_name || "—")}</td>
                                  <td>${can("score.hr.write") ? `<button type="button" class="btn btn-ghost btn-sm edit-hr-btn" data-id="${esc(s.id)}">${icon("edit", 14)}</button>` : ""}</td>
                                </tr>
                              `
                              )
                              .join("")}
                          </tbody>
                        </table>
                      </div>`
                }
              </div>`
            : ""
        }

        ${
          activeTab === "reports"
            ? `<div class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">التقارير الشهرية لحالة تيم الـ HR وأداء الأعضاء</h2>
                    <div class="page-subtitle">يرفعها Head HR ويطلع عليها الرئيس ونائب الرئيس وHead HR</div>
                  </div>
                  ${canReportsManage ? `<button type="button" class="btn btn-primary btn-sm" id="btn-upload-hr-report">${icon("upload", 15)} رفع تقرير شهري</button>` : ""}
                </div>
                ${
                  !reports.length
                    ? emptyState("لا توجد تقارير شهرية مرفوعة لهذه الفترة", "", icon("fileText", 22))
                    : `<div class="stack-sm">
                        ${reports
                          .map(
                            (rep) => `
                            <div class="row-between" style="padding:12px 14px;border:1px solid var(--border);border-radius:12px;background:var(--bg-subtle);flex-wrap:wrap;gap:10px">
                              <div>
                                <div class="row" style="gap:8px;flex-wrap:wrap">
                                  <strong>${esc(rep.title)}</strong>
                                  ${badge(esc(rep.period_name), "violet")}
                                </div>
                                <div style="font-size:12.5px;color:var(--text-muted);margin-top:4px">
                                  الملف: <strong>${esc(rep.original_name || "report")}</strong> · رفع بواسطة: ${esc(rep.uploaded_by_name)} · ${esc(fmtDateTime(rep.created_at))}
                                </div>
                                ${rep.notes ? `<div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${esc(rep.notes)}</div>` : ""}
                              </div>
                              <div class="row" style="gap:6px">
                                <button type="button" class="btn btn-secondary btn-sm btn-dl-rep" data-id="${esc(rep.id)}" data-name="${esc(rep.original_name || "hr_report")}">${icon("download", 14)} تحميل التقرير</button>
                                ${canReportsManage ? `<button type="button" class="btn btn-ghost btn-sm btn-del-rep" data-id="${esc(rep.id)}">${icon("trash", 14, "var(--tone-rose)")}</button>` : ""}
                              </div>
                            </div>
                          `
                          )
                          .join("")}
                      </div>`
                }
              </div>`
            : ""
        }
      </div>
    `;

    container.querySelectorAll(".tab[data-tab]").forEach((t) => {
      t.addEventListener("click", () => {
        activeTab = t.dataset.tab;
        loadData();
      });
    });
    container.querySelector("#sc-period-sel")?.addEventListener("change", (e) => {
      selectedPeriod = e.target.value;
      loadData();
    });
    container.querySelector("#sc-team-sel")?.addEventListener("change", (e) => {
      selectedTeam = e.target.value;
      loadData();
    });

    container.querySelector("#btn-add-head")?.addEventListener("click", () => openScoreModal("HEAD"));
    container.querySelector("#btn-add-hr")?.addEventListener("click", () => openScoreModal("HR"));
    container.querySelector("#btn-upload-hr-report")?.addEventListener("click", openReportUploadModal);

    container.querySelectorAll(".edit-head-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = headScores.find((x) => String(x.id) === String(btn.dataset.id));
        if (s) openScoreModal("HEAD", s);
      });
    });
    container.querySelectorAll(".edit-hr-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = hrScores.find((x) => String(x.id) === String(btn.dataset.id));
        if (s) openScoreModal("HR", s);
      });
    });
    container.querySelectorAll(".pres-edit-head").forEach((btn) => {
      btn.addEventListener("click", () => {
        const existing = headScores.find((x) => String(x.id) === String(btn.dataset.scoreId)) || null;
        openScoreModal("HEAD", existing, btn.dataset.member);
      });
    });
    container.querySelectorAll(".pres-edit-hr").forEach((btn) => {
      btn.addEventListener("click", () => {
        const existing = hrScores.find((x) => String(x.id) === String(btn.dataset.scoreId)) || null;
        openScoreModal("HR", existing, btn.dataset.member);
      });
    });
    container.querySelectorAll(".submit-head-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("إرسال التقييم نهائياً؟")) return;
        try {
          await apiRequest(`/scoring/head/scores/${btn.dataset.id}/submit/`, { method: "POST" });
          showToast("تم اعتماد تقييم الهيد.", "success");
          await loadData();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
    container.querySelectorAll(".btn-dl-rep").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await downloadProtected(`/scoring/hr/reports/${btn.dataset.id}/download`, btn.dataset.name);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
    container.querySelectorAll(".btn-del-rep").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("حذف هذا التقرير؟")) return;
        try {
          await apiRequest(`/scoring/hr/reports/${btn.dataset.id}/`, { method: "DELETE" });
          showToast("تم حذف التقرير.", "success");
          await loadData();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  await loadData();
}
