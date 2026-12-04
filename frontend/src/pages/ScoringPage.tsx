import React, { useEffect, useState } from "react";
import { Award, Calendar, CheckCircle2, Edit3, Plus, Send, Trophy } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState, LoadingBox, Modal, renderStatusBadge } from "../components/UI";

export const ScoringPage: React.FC = () => {
  const { user, can } = useAuth();
  const isPresident = user?.role === "PRESIDENT";
  const canViewTotals = can("score.total.view");
  const canViewHR = can("score.hr.view");
  const canWriteHR = can("score.hr.write");
  const canViewHead = can("score.head.view");
  const canWriteHead = can("score.head.write");

  const [periods, setPeriods] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState("");
  const [selectedTeam, setSelectedTeam] = useState("");
  const [criteria, setCriteria] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);

  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [hrScores, setHrScores] = useState<any[]>([]);
  const [headScores, setHeadScores] = useState<any[]>([]);
  const [headTaskTotals, setHeadTaskTotals] = useState<Record<string, number>>({});
  const [hrTaskTotals, setHrTaskTotals] = useState<Record<string, number>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Single unified modal for creating or editing a score (HR or HEAD)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalKind, setModalKind] = useState<"HR" | "HEAD">("HEAD");
  const [editingScoreObj, setEditingScoreObj] = useState<any>(null);
  const [modalMemberId, setModalMemberId] = useState("");
  const [modalMemberName, setModalMemberName] = useState("");
  const [pointsMap, setPointsMap] = useState<Record<string, string>>({});
  const [scoreNote, setScoreNote] = useState("");

  const loadBase = async () => {
    setLoading(true);
    setError("");
    try {
      const [pRes, cRes, tRes] = await Promise.all([
        apiRequest("/scoring/periods/"),
        apiRequest("/scoring/criteria/"),
        apiRequest("/teams/"),
      ]);
      const pList = pRes.results || [];
      setPeriods(pList);
      setCriteria(cRes.results || []);
      setTeams(tRes.results || []);
      const activeP = selectedPeriod || pList.find((p: any) => p.status === "OPEN")?.id || pList[0]?.id || "";
      setSelectedPeriod(activeP);
      if (can("user.view")) {
        const uRes = await apiRequest("/users/");
        setUsers(uRes.results || []);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBase();
  }, []);

  const loadScores = async (periodId: string, teamId: string) => {
    if (!periodId) return;
    setError("");
    const teamQ = teamId ? `&team=${teamId}` : "";
    try {
      const reqs: Promise<void>[] = [];
      if (canViewTotals) {
        reqs.push(
          apiRequest(`/scoring/leaderboard?period=${periodId}${teamQ}`).then((res) =>
            setLeaderboard(res.results || [])
          )
        );
      }
      if (canViewHR) {
        reqs.push(
          apiRequest(`/scoring/hr/scores/?period=${periodId}${teamQ}`).then((res) =>
            setHrScores(res.results || [])
          ),
          apiRequest(`/scoring/hr/scores/task-totals?period=${periodId}${teamQ}`).then((res) =>
            setHrTaskTotals(res || {})
          )
        );
      }
      if (canViewHead) {
        reqs.push(
          apiRequest(`/scoring/head/scores/?period=${periodId}${teamQ}`).then((res) =>
            setHeadScores(res.results || [])
          ),
          apiRequest(`/scoring/head/scores/task-totals?period=${periodId}${teamQ}`).then((res) =>
            setHeadTaskTotals(res || {})
          )
        );
      }
      await Promise.all(reqs);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    if (selectedPeriod) loadScores(selectedPeriod, selectedTeam);
  }, [selectedPeriod, selectedTeam]);

  // Evaluable members exclude PRESIDENT, VICE_PRESIDENT, CONSULTANT
  const evaluableUsers = users.filter(
    (u) =>
      u.is_active &&
      !["PRESIDENT", "VICE_PRESIDENT", "CONSULTANT"].includes(u.role) &&
      u.id !== user?.id &&
      (!selectedTeam || u.team === selectedTeam)
  );

  const openRateModal = (
    kind: "HR" | "HEAD",
    memberId: string,
    memberName: string,
    existingScore: any | null
  ) => {
    setModalKind(kind);
    setModalMemberId(memberId);
    setModalMemberName(memberName);
    setEditingScoreObj(existingScore);
    const map: Record<string, string> = {};
    const activeCrits = criteria.filter((c) => c.kind === kind && c.is_active);
    for (const c of activeCrits) {
      const found = (existingScore?.score_items || []).find((si: any) => si.criterion === c.id);
      map[c.id] = found ? String(found.points) : "";
    }
    setPointsMap(map);
    setScoreNote(existingScore?.note || "");
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const activeCrits = criteria.filter((c) => c.kind === modalKind && c.is_active);
    const items = activeCrits.map((c) => ({
      criterion: c.id,
      points: pointsMap[c.id] || "0",
    }));
    try {
      if (editingScoreObj) {
        const endpoint =
          modalKind === "HR"
            ? `/scoring/hr/scores/${editingScoreObj.id}/`
            : `/scoring/head/scores/${editingScoreObj.id}/`;
        await apiRequest(endpoint, {
          method: "PATCH",
          body: JSON.stringify({ note: scoreNote, items }),
        });
      } else {
        const endpoint = modalKind === "HR" ? "/scoring/hr/scores/" : "/scoring/head/scores/";
        await apiRequest(endpoint, {
          method: "POST",
          body: JSON.stringify({
            period: selectedPeriod,
            member: modalMemberId,
            note: scoreNote,
            items,
          }),
        });
      }
      setModalOpen(false);
      setSuccess("تم حفظ التقييم بنجاح.");
      loadScores(selectedPeriod, selectedTeam);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSubmitHeadScore = async (id: string) => {
    setError("");
    setSuccess("");
    try {
      await apiRequest(`/scoring/head/scores/${id}/submit/`, { method: "POST" });
      setSuccess("تم إرسال تقييم الهيد إلى الـ HR بنجاح.");
      loadScores(selectedPeriod, selectedTeam);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const currentPeriodObj = periods.find((p) => p.id === selectedPeriod);
  const headByMember: Record<string, any> = {};
  for (const s of headScores) headByMember[s.member] = s;
  const hrByMember: Record<string, any> = {};
  for (const s of hrScores) hrByMember[s.member] = s;

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <Award size={20} color="var(--brand-violet)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>نظام السكور والتقييم</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              الفترات الشهرية تعمل تلقائياً حسب التقويم الزمني الفعلي (بدون تقييم للاستشاريين)
            </span>
          </div>
        </div>
        <div className="toolbar">
          {teams.length > 1 && (
            <select
              className="select"
              style={{ width: 160 }}
              value={selectedTeam}
              onChange={(e) => setSelectedTeam(e.target.value)}
            >
              <option value="">كل التيمات</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  تيم {t.code}
                </option>
              ))}
            </select>
          )}
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Calendar size={16} color="var(--brand-violet)" />
            <select
              className="select"
              style={{ width: 210 }}
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.status === "OPEN" ? "مفتوح للتقييم" : "مغلق"})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {loading ? (
        <LoadingBox />
      ) : canViewTotals ? (
        /* Unified Leaderboard + Head + HR columns for President, VP, Head HR */
        <div className="card">
          <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Trophy size={18} color="var(--brand-amber)" />
              <h3 className="card-title">
                الاسكور النهائي — {currentPeriodObj?.name || "الشهر الحالي"}
              </h3>
            </div>
            <Badge tone="orchid">
              {selectedTeam ? `تيم ${teams.find((t) => t.id === selectedTeam)?.code}` : "كل التيمات"}
            </Badge>
          </div>

          {leaderboard.length === 0 ? (
            <EmptyState
              title="لا توجد بيانات تقييم لهذا الشهر"
              subtitle="تأكد من وجود أعضاء نشطين في التيم المختار"
              icon={<Award size={22} />}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>الترتيب</th>
                    <th>العضو</th>
                    <th>التيم</th>
                    <th>تقييم الهيد</th>
                    <th>تقييم الـ HR</th>
                    <th>الاسكور النهائي</th>
                    <th>اكتمال التقييم</th>
                    {(isPresident || canWriteHR) && <th>تقييم / تعديل</th>}
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((row) => {
                    const hsObj = headByMember[row.member_id] || null;
                    const hrsObj = hrByMember[row.member_id] || null;
                    return (
                      <tr key={row.member_id}>
                        <td>
                          <Badge tone={row.rank <= 3 ? "amber" : "violet"}>#{row.rank}</Badge>
                        </td>
                        <td>
                          <strong>{row.member_name}</strong>
                        </td>
                        <td>{row.team_code ? <Badge tone="cyan">تيم {row.team_code}</Badge> : "—"}</td>
                        <td>
                          {row.head_score !== null && row.head_score !== undefined ? (
                            <div>
                              <strong>{row.head_score}</strong>
                              {row.head_status === "DRAFT" && (
                                <span style={{ marginRight: 6 }}>
                                  <Badge tone="amber">مسودة</Badge>
                                </span>
                              )}
                              {row.head_task_score > 0 && (
                                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  من التاسكات: {row.head_task_score}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>لم يقيّم</span>
                          )}
                        </td>
                        <td>
                          {row.hr_score !== null && row.hr_score !== undefined ? (
                            <div>
                              <strong>{row.hr_score}</strong>
                              {row.hr_task_score > 0 && (
                                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  من التاسكات: {row.hr_task_score}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>لم يقيّم</span>
                          )}
                        </td>
                        <td>
                          <strong style={{ fontSize: 16, color: "var(--brand-violet)" }}>
                            {row.total_score}
                          </strong>
                        </td>
                        <td>
                          <Badge tone={row.is_complete ? "cyan" : "amber"}>{row.completion_status}</Badge>
                        </td>
                        {(isPresident || canWriteHR) && (
                          <td>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {isPresident && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => openRateModal("HEAD", row.member_id, row.member_name, hsObj)}
                                >
                                  <Edit3 size={13} /> {hsObj ? "تعديل الهيد" : "تقييم الهيد"}
                                </button>
                              )}
                              {canWriteHR && row.member_id !== user?.id && (
                                <button
                                  type="button"
                                  className="btn btn-cyan btn-sm"
                                  onClick={() => openRateModal("HR", row.member_id, row.member_name, hrsObj)}
                                >
                                  <Edit3 size={13} /> {hrsObj ? "تعديل HR" : "تقييم HR"}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Unified single-screen evaluation table for HEAD or HR_MONITOR (without clutter tabs) */
        <div className="card">
          <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3 className="card-title">
                {canWriteHead
                  ? `تقييم الهيد لأعضاء التيم — ${currentPeriodObj?.name || ""}`
                  : `تقييم الـ HR للأعضاء — ${currentPeriodObj?.name || ""}`}
              </h3>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                الاستشاريون غير مشمولين في التقييم الشهري
              </span>
            </div>
            <Badge tone="cyan">{evaluableUsers.length} عضو خاضع للتقييم</Badge>
          </div>

          {evaluableUsers.length === 0 ? (
            <EmptyState
              title="لا يوجد أعضاء خاضعون للتقييم"
              subtitle="تأكد من اختيار الشهر أو التيم الصحيح"
              icon={<CheckCircle2 size={22} />}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>العضو</th>
                    <th>التيم</th>
                    {canViewHead && <th>تقييم الهيد</th>}
                    {canViewHR && <th>تقييم الـ HR</th>}
                    <th>الحالة</th>
                    <th>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluableUsers.map((m) => {
                    const hsObj = headByMember[m.id] || null;
                    const hrsObj = hrByMember[m.id] || null;
                    const taskH = headTaskTotals[m.id] || 0;
                    const taskHr = hrTaskTotals[m.id] || 0;
                    const combinedHead = (hsObj ? Number(hsObj.total) : 0) + taskH;
                    const combinedHr = (hrsObj ? Number(hrsObj.total) : 0) + taskHr;
                    const hasHeadAny = Boolean(hsObj) || taskH > 0;
                    const hasHrAny = Boolean(hrsObj) || taskHr > 0;
                    return (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.full_name}</strong>
                        </td>
                        <td>{m.team_code ? <Badge tone="orchid">تيم {m.team_code}</Badge> : "—"}</td>
                        {canViewHead && (
                          <td>
                            {hasHeadAny ? (
                              <div>
                                <strong>{combinedHead}</strong>
                                {taskH > 0 && (
                                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                    من التاسكات: {taskH}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>لم يقيّم</span>
                            )}
                          </td>
                        )}
                        {canViewHR && (
                          <td>
                            {hasHrAny ? (
                              <div>
                                <strong>{combinedHr}</strong>
                                {taskHr > 0 && (
                                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                    من التاسكات: {taskHr}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>لم يقيّم</span>
                            )}
                          </td>
                        )}
                        <td>
                          {canWriteHead
                            ? hsObj
                              ? renderStatusBadge(hsObj.status)
                              : <Badge tone="amber">بانتظار التقييم</Badge>
                            : hrsObj
                              ? <Badge tone="cyan">تم التقييم</Badge>
                              : <Badge tone="amber">بانتظار التقييم</Badge>}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {canWriteHead && (!hsObj || hsObj.status === "DRAFT") && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openRateModal("HEAD", m.id, m.full_name, hsObj)}
                              >
                                {hsObj ? <Edit3 size={13} /> : <Plus size={13} />} {hsObj ? "تعديل" : "تقييم"}
                              </button>
                            )}
                            {canWriteHead && hsObj?.status === "DRAFT" && (
                              <button
                                type="button"
                                className="btn btn-cyan btn-sm"
                                onClick={() => handleSubmitHeadScore(hsObj.id)}
                              >
                                <Send size={13} /> إرسال للـ HR
                              </button>
                            )}
                            {canWriteHR && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => openRateModal("HR", m.id, m.full_name, hrsObj)}
                              >
                                {hrsObj ? <Edit3 size={13} /> : <Plus size={13} />} {hrsObj ? "تعديل HR" : "تقييم HR"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Unified Rate / Edit Modal */}
      <Modal
        open={modalOpen}
        title={`${editingScoreObj ? "تعديل" : "تسجيل"} تقييم ${modalKind === "HR" ? "الـ HR" : "الهيد"} — ${modalMemberName}`}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveModal}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {criteria
              .filter((c) => c.kind === modalKind && c.is_active)
              .map((c) => (
                <div className="field" key={c.id} style={{ marginBottom: 6 }}>
                  <label>
                    {c.name} (الحد الأقصى {c.max_points})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max={c.max_points}
                    className="input"
                    value={pointsMap[c.id] ?? ""}
                    onChange={(e) => setPointsMap((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    required
                  />
                </div>
              ))}
            <div className="field">
              <label>ملاحظة (اختياري)</label>
              <input className="input" value={scoreNote} onChange={(e) => setScoreNote(e.target.value)} />
            </div>
            <button className="btn btn-primary" type="submit">
              حفظ التقييم
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
