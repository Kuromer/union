import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  MessageSquare,
  Play,
  RotateCcw,
  Save,
  Send,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { apiRequest, downloadProtected } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState, LoadingBox, Modal, StatCard, renderStatusBadge } from "../components/UI";

export const TaskDetailPage: React.FC = () => {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const { user, can } = useAuth();

  const [details, setDetails] = useState<any>(null);
  const [teams, setTeams] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [assignFilter, setAssignFilter] = useState<"ALL" | "ACCEPTED" | "SUBMITTED" | "PENDING">("ALL");

  // Edit task modal
  const [editOpen, setEditOpen] = useState(false);
  const [eTitle, setETitle] = useState("");
  const [eDesc, setEDesc] = useState("");
  const [eTeam, setETeam] = useState("");
  const [eDeadline, setEDeadline] = useState("");
  const [eAssignWholeTeam, setEAssignWholeTeam] = useState(false);
  const [eAssignees, setEAssignees] = useState<string[]>([]);
  const [eInitialAssignees, setEInitialAssignees] = useState<string[]>([]);

  // Member submission modal
  const [submitAssignId, setSubmitAssignId] = useState<string | null>(null);
  const [subLink, setSubLink] = useState("");
  const [subNote, setSubNote] = useState("");
  const [subFile, setSubFile] = useState<File | null>(null);

  // Review return modal
  const [returnSubId, setReturnSubId] = useState<string | null>(null);
  const [returnNotes, setReturnNotes] = useState("");

  // Batch field check-off modal
  const [batchCheckOpen, setBatchCheckOpen] = useState(false);
  const [batchStatuses, setBatchStatuses] = useState<Record<string, { status: string; note: string }>>({});

  // Inline scores state keyed by `${memberId}:${kind}`
  const [inlineScores, setInlineScores] = useState<Record<string, { points: string; note: string }>>({});

  // Batch task scoring modal (HEAD or HR)
  const [scoreModalKind, setScoreModalKind] = useState<"HEAD" | "HR" | null>(null);
  const [scoreRows, setScoreRows] = useState<Record<string, { points: string; note: string }>>({});

  // Comments
  const [newComment, setNewComment] = useState("");

  const load = async () => {
    if (!taskId) return;
    setLoading(true);
    setError("");
    try {
      const reqs: Promise<any>[] = [apiRequest(`/tasks/${taskId}/details`), apiRequest("/teams/")];
      if (can("user.view")) reqs.push(apiRequest("/users/"));
      const res = await Promise.all(reqs);
      const det = res[0];
      const tmRes = res[1];
      setDetails(det);
      setTeams(tmRes.results || []);
      if (res[2]) setUsers(res[2].results || []);

      const nextInline: Record<string, { points: string; note: string }> = {};
      for (const s of det.task_scores || []) {
        nextInline[`${s.member}:${s.kind}`] = { points: String(s.points), note: s.note || "" };
      }
      setInlineScores(nextInline);
    } catch (err: any) {
      setError(err.message || "تعذر تحميل تفاصيل المهمة.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [taskId]);

  const task = details?.task;
  const assignments: any[] = task?.assignments || [];
  const submissionsMap: Record<string, any[]> = details?.submissions_by_assignment || {};
  const historyMap: Record<string, any[]> = details?.history_by_assignment || {};
  const comments: any[] = details?.comments || [];
  const taskScores: any[] = details?.task_scores || [];
  const evaluableMembers: any[] = details?.evaluable_members || [];
  const scoringPeriod = details?.scoring_period;

  const acceptedCount = useMemo(
    () => assignments.filter((a) => a.status === "ACCEPTED").length,
    [assignments]
  );
  const submittedCount = useMemo(
    () => assignments.filter((a) => a.status === "SUBMITTED").length,
    [assignments]
  );
  const remainingCount = useMemo(
    () => assignments.filter((a) => !["ACCEPTED", "SUBMITTED"].includes(a.status)).length,
    [assignments]
  );
  const completionRate = useMemo(
    () => (assignments.length ? Math.round((acceptedCount / assignments.length) * 100) : 0),
    [assignments.length, acceptedCount]
  );

  const filteredAssignments = useMemo(() => {
    if (assignFilter === "ALL") return assignments;
    if (assignFilter === "ACCEPTED") return assignments.filter((a) => a.status === "ACCEPTED");
    if (assignFilter === "SUBMITTED") return assignments.filter((a) => a.status === "SUBMITTED");
    return assignments.filter((a) => !["ACCEPTED", "SUBMITTED"].includes(a.status));
  }, [assignments, assignFilter]);

  const scoreByMemberAndKind = useMemo(() => {
    const map: Record<string, any> = {};
    for (const s of taskScores) {
      map[`${s.member}:${s.kind}`] = s;
    }
    return map;
  }, [taskScores]);

  const openEditTask = () => {
    if (!task) return;
    setETitle(task.title || "");
    setEDesc(task.description || "");
    setETeam(task.team || "");
    setEDeadline(task.deadline ? new Date(task.deadline).toISOString().slice(0, 16) : "");
    const currentIds = (task.assignments || []).map((a: any) => a.assignee);
    setEAssignees(currentIds);
    setEInitialAssignees(currentIds);
    setEAssignWholeTeam(false);
    setEditOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskId) return;
    setError("");
    setNotice("");
    try {
      await apiRequest(`/tasks/${taskId}/`, {
        method: "PATCH",
        body: JSON.stringify({
          title: eTitle,
          description: eDesc,
          priority: task?.priority || "MEDIUM",
          team: eTeam || user?.team,
          deadline: new Date(eDeadline).toISOString(),
          assign_whole_team: eAssignWholeTeam,
        }),
      });
      if (!eAssignWholeTeam && can("task.assign")) {
        const toAdd = eAssignees.filter((id) => !eInitialAssignees.includes(id));
        const toRemove = eInitialAssignees.filter((id) => !eAssignees.includes(id));
        if (toAdd.length > 0 || toRemove.length > 0) {
          await apiRequest(`/tasks/${taskId}/assign`, {
            method: "POST",
            body: JSON.stringify({ add: toAdd, remove: toRemove }),
          });
        }
      }
      setEditOpen(false);
      setNotice("تم تحديث بيانات المهمة.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleArchiveTask = async () => {
    if (!taskId) return;
    await apiRequest(`/tasks/${taskId}/archive/`, { method: "POST" });
    navigate("/tasks");
  };

  const handleStart = async (assignId: string) => {
    setError("");
    setNotice("");
    try {
      await apiRequest(`/assignments/${assignId}/start`, { method: "POST" });
      setNotice("تم بدء العمل على المهمة.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitAssignId) return;
    setError("");
    setNotice("");
    const fd = new FormData();
    if (subLink) fd.append("link", subLink);
    if (subNote) fd.append("note", subNote);
    if (subFile) fd.append("file", subFile);
    try {
      await apiRequest(`/assignments/${submitAssignId}/submit`, {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      setSubmitAssignId(null);
      setSubLink("");
      setSubNote("");
      setSubFile(null);
      setNotice("تم رفع تسليمك بنجاح.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAcceptSubmission = async (subId: string) => {
    setError("");
    await apiRequest(`/submissions/${subId}/accept`, { method: "POST", body: JSON.stringify({}) });
    setNotice("تم قبول التسليم.");
    load();
  };

  const handleReturnSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnSubId) return;
    setError("");
    await apiRequest(`/submissions/${returnSubId}/return`, {
      method: "POST",
      body: JSON.stringify({ notes: returnNotes }),
    });
    setReturnSubId(null);
    setReturnNotes("");
    setNotice("تم إرجاع التسليم مع الملاحظات.");
    load();
  };

  const handleQuickMark = async (assignmentId: string, status: "ACCEPTED" | "RETURNED", note = "") => {
    if (!taskId) return;
    setError("");
    setNotice("");
    try {
      await apiRequest(`/tasks/${taskId}/mark-completion`, {
        method: "POST",
        body: JSON.stringify({ records: [{ assignment_id: assignmentId, status, note }] }),
      });
      setNotice(
        status === "ACCEPTED" ? "تم اعتماد إنجاز العضو (سلّم عملياً)." : "تم تسجيل حالة العضو كـ لم يسلّم."
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openBatchCheckModal = () => {
    const initial: Record<string, { status: string; note: string }> = {};
    for (const a of assignments) {
      initial[a.id] = {
        status: a.status === "ACCEPTED" ? "ACCEPTED" : "RETURNED",
        note: "",
      };
    }
    setBatchStatuses(initial);
    setBatchCheckOpen(true);
  };

  const handleBatchCheckSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskId) return;
    setError("");
    setNotice("");
    try {
      await apiRequest(`/tasks/${taskId}/mark-completion`, {
        method: "POST",
        body: JSON.stringify({
          records: Object.entries(batchStatuses).map(([assignment_id, val]) => ({
            assignment_id,
            status: val.status,
            note: val.note,
          })),
        }),
      });
      setBatchCheckOpen(false);
      setNotice("تم حفظ حالة التسليم العملي لجميع الأعضاء.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveInlineScore = async (memberId: string, memberName: string, kind: "HEAD" | "HR") => {
    if (!taskId) return;
    const key = `${memberId}:${kind}`;
    const entry = inlineScores[key];
    if (!entry || entry.points === "") {
      setError("أدخل الدرجة أولاً قبل الحفظ.");
      return;
    }
    setError("");
    setNotice("");
    const endpoint = kind === "HEAD" ? `/tasks/${taskId}/score-head` : `/tasks/${taskId}/score-hr`;
    try {
      await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify({
          records: [{ member: memberId, points: entry.points, note: entry.note || "" }],
        }),
      });
      setNotice(
        `تم تسجيل درجة ${kind === "HEAD" ? "الهيد" : "الـ HR"} لـ «${memberName}» وإضافتها لعمود ${kind === "HEAD" ? "تقييم الهيد" : "تقييم الـ HR"} في السكور.`
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openScoreModal = (kind: "HEAD" | "HR") => {
    const initial: Record<string, { points: string; note: string }> = {};
    for (const m of evaluableMembers) {
      const existing = scoreByMemberAndKind[`${m.id}:${kind}`];
      initial[m.id] = {
        points: existing ? String(existing.points) : "",
        note: existing?.note || "",
      };
    }
    setScoreRows(initial);
    setScoreModalKind(kind);
  };

  const handleSaveTaskScores = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskId || !scoreModalKind) return;
    setError("");
    setNotice("");
    const records = Object.entries(scoreRows)
      .filter(([, val]) => val.points !== "")
      .map(([member, val]) => ({
        member,
        points: val.points,
        note: val.note,
      }));
    if (records.length === 0) {
      setError("أدخل درجة واحدة على الأقل قبل الحفظ.");
      return;
    }
    const endpoint =
      scoreModalKind === "HEAD" ? `/tasks/${taskId}/score-head` : `/tasks/${taskId}/score-hr`;
    try {
      await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify({ records }),
      });
      setScoreModalKind(null);
      setNotice(
        `تم حفظ تقييم ${scoreModalKind === "HEAD" ? "الهيد" : "الـ HR"} وإضافته تلقائياً إلى شهر ${scoringPeriod?.name || "الشهر"} في عمود ${scoreModalKind === "HEAD" ? "تقييم الهيد" : "تقييم الـ HR"}.`
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskId || !newComment.trim()) return;
    await apiRequest(`/tasks/${taskId}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: newComment }),
    });
    setNewComment("");
    load();
  };

  const handleDeleteComment = async (cid: string) => {
    await apiRequest(`/comments/${cid}`, { method: "DELETE" });
    load();
  };

  if (loading) return <LoadingBox />;
  if (!task) {
    return (
      <div className="card">
        <div className="alert alert-error">{error || "المهمة غير موجودة."}</div>
        <button className="btn btn-secondary" onClick={() => navigate("/tasks")} type="button">
          <ArrowRight size={15} /> العودة للمهام
        </button>
      </div>
    );
  }

  return (
    <div className="page-stack">
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {/* Header Card */}
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-ghost btn-sm" onClick={() => navigate("/tasks")} type="button">
                <ArrowRight size={15} /> كل المهام
              </button>
              <Badge tone="cyan">تيم {task.team_code}</Badge>
              {renderStatusBadge(task.overall_status)}
              {task.is_overdue && <Badge tone="orange">متأخرة</Badge>}
              {task.event_title && <Badge tone="orchid">فعالية: {task.event_title}</Badge>}
              {scoringPeriod?.name && <Badge tone="blue">فترة السكور: {scoringPeriod.name}</Badge>}
            </div>
            <h2 style={{ margin: 0, fontSize: 22 }}>{task.title}</h2>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)", whiteSpace: "pre-wrap" }}>
              {task.description || "لا يوجد وصف إضافي لهذه المهمة."}
            </p>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5, color: "var(--text-muted)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Calendar size={14} /> الموعد النهائي: {new Date(task.deadline).toLocaleString("ar-EG")}
              </span>
              {task.created_by_name && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Users size={14} /> أنشأها: {task.created_by_name}
                </span>
              )}
            </div>
          </div>

          <div className="toolbar">
            {details?.can_mark_completion && assignments.length > 0 && (
              <button type="button" className="btn btn-cyan btn-sm" onClick={openBatchCheckModal}>
                <ClipboardList size={14} /> رصد التسليم العملي للجميع
              </button>
            )}
            {details?.can_rate_head && evaluableMembers.length > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openScoreModal("HEAD")}>
                <Award size={14} /> تقييم الكل (درجات الهيد)
              </button>
            )}
            {details?.can_rate_hr && evaluableMembers.length > 0 && (
              <button type="button" className="btn btn-amber btn-sm" onClick={() => openScoreModal("HR")}>
                <Award size={14} /> تقييم الكل (درجات HR)
              </button>
            )}
            {can("task.edit") && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={openEditTask}>
                <Edit3 size={14} /> تعديل
              </button>
            )}
            {can("task.archive") && !task.is_archived && (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleArchiveTask}>
                <Trash2 size={14} /> أرشفة
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid-stats">
        <StatCard
          label="إجمالي المكلفين"
          value={assignments.length}
          sub={`نسبة الإنجاز: ${completionRate}%`}
          rate={completionRate}
          accent="var(--brand-violet)"
          icon={<Users size={20} />}
        />
        <StatCard
          label="مكتمل / تم التسليم والاعتماد"
          value={acceptedCount}
          sub="تسليم منصة أو اعتماد عملي"
          accent="var(--brand-cyan)"
          icon={<CheckCircle2 size={20} />}
        />
        <StatCard
          label="بانتظار المراجعة"
          value={submittedCount}
          sub="مرفوع ولم يُراجع بعد"
          accent="var(--brand-blue)"
          icon={<Clock size={20} />}
        />
        <StatCard
          label="لم يسلّم بعد"
          value={remainingCount}
          sub="جاري العمل أو لم يبدأ أو مرتجع"
          accent="var(--brand-orange)"
          icon={<XCircle size={20} />}
        />
      </div>

      {/* Individual Assignees & Submissions + Field Check-off + Direct Inline Task Grading */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h3 className="card-title">من سلّم، تفاصيل كل تسليم، والدرجات على المهمة</h3>
            <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              كل تفاصيل التسليم لكل فرد مع إمكانية رصد التسليم العملي وإدخال درجات الهيد أو الـ HR مباشرة
            </span>
          </div>
          {assignments.length > 1 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(
                [
                  ["ALL", `الكل (${assignments.length})`],
                  ["ACCEPTED", `مكتمل (${acceptedCount})`],
                  ["SUBMITTED", `للمراجعة (${submittedCount})`],
                  ["PENDING", `لم يسلّم (${remainingCount})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`btn btn-sm ${assignFilter === k ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setAssignFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredAssignments.length === 0 ? (
          <EmptyState title="لا توجد تكليفات مضافة" subtitle="يمكنك إسناد أعضاء من زر تعديل المهمة" />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {filteredAssignments.map((a) => {
              const subs = submissionsMap[a.id] || [];
              const hist = historyMap[a.id] || [];
              const isMine = a.assignee === user?.id;
              const isEvaluable = evaluableMembers.some((em) => em.id === a.assignee);
              const headScoreObj = scoreByMemberAndKind[`${a.assignee}:HEAD`];
              const hrScoreObj = scoreByMemberAndKind[`${a.assignee}:HR`];
              const headInput = inlineScores[`${a.assignee}:HEAD`] || { points: "", note: "" };
              const hrInput = inlineScores[`${a.assignee}:HR`] || { points: "", note: "" };

              return (
                <div
                  key={a.id}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  {/* Member Top Row */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 15.5 }}>{a.assignee_name}</strong>
                      {renderStatusBadge(a.status)}
                      {a.status === "ACCEPTED" || a.status === "SUBMITTED" ? (
                        <Badge tone="cyan">سلّم</Badge>
                      ) : (
                        <Badge tone="orange">لم يسلّم</Badge>
                      )}
                      {headScoreObj && <Badge tone="violet">درجة الهيد: {headScoreObj.points}</Badge>}
                      {hrScoreObj && <Badge tone="amber">درجة الـ HR: {hrScoreObj.points}</Badge>}
                      {a.accepted_at && (
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          • اعتُمد في {new Date(a.accepted_at).toLocaleString("ar-EG")}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {isMine && a.status === "NEW" && (
                        <button type="button" className="btn btn-cyan btn-sm" onClick={() => handleStart(a.id)}>
                          <Play size={14} /> بدء التنفيذ
                        </button>
                      )}
                      {isMine && (a.status === "IN_PROGRESS" || a.status === "RETURNED") && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setSubmitAssignId(a.id)}
                        >
                          <Send size={14} /> رفع التسليم
                        </button>
                      )}

                      {details?.can_mark_completion && (
                        <>
                          {a.status !== "ACCEPTED" ? (
                            <button
                              type="button"
                              className="btn btn-cyan btn-sm"
                              onClick={() => handleQuickMark(a.id, "ACCEPTED", "تم التسليم عملياً")}
                            >
                              <UserCheck size={14} /> اعتماد عملي (سلّم)
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleQuickMark(a.id, "RETURNED", "تحديد كـ لم يسلّم")}
                            >
                              <RotateCcw size={14} /> تحديد كـ لم يسلّم
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Submissions Details */}
                  {subs.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      {a.status === "ACCEPTED"
                        ? "تم اعتماد تسليم العضو عملياً (بدون ملفات مرفوعة على المنصة)."
                        : "لا توجد ملفات أو روابط تسليم مرفوعة من هذا العضو حتى الآن."}
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {subs.map((s) => (
                        <div
                          key={s.id}
                          style={{
                            background: "var(--bg-surface)",
                            padding: 12,
                            borderRadius: 10,
                            border: "1px solid var(--border-color)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <strong>تسليم نسخة #{s.version}</strong>
                              <Badge tone={s.is_late ? "orange" : "cyan"}>
                                {s.is_late ? "متأخر عن الموعد" : "في الموعد"}
                              </Badge>
                              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                وقت الرفع: {new Date(s.submitted_at).toLocaleString("ar-EG")}
                              </span>
                            </div>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {s.has_file && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => downloadProtected(`/submissions/${s.id}/download`, s.original_name || "submission")}
                                >
                                  <Download size={14} /> {s.original_name || "تحميل الملف"}
                                </button>
                              )}
                              {s.link && (
                                <a href={s.link} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                                  <ExternalLink size={14} /> فتح الرابط
                                </a>
                              )}
                              {can("task.review") && a.status === "SUBMITTED" && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-cyan btn-sm"
                                    onClick={() => handleAcceptSubmission(s.id)}
                                  >
                                    <Check size={14} /> قبول
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-amber btn-sm"
                                    onClick={() => setReturnSubId(s.id)}
                                  >
                                    <RotateCcw size={14} /> إرجاع
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {s.link && (
                            <div style={{ fontSize: 12.5, wordBreak: "break-all" }}>
                              <strong>الرابط:</strong>{" "}
                              <a href={s.link} target="_blank" rel="noreferrer">
                                {s.link}
                              </a>
                            </div>
                          )}
                          {s.note && (
                            <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                              <strong>ملاحظة العضو:</strong> {s.note}
                            </div>
                          )}
                          {(s.reviews || []).map((r: any) => (
                            <div
                              key={r.id}
                              style={{
                                fontSize: 12.5,
                                color: r.decision === "ACCEPTED" ? "var(--brand-cyan)" : "var(--brand-orange)",
                              }}
                            >
                              <strong>مراجعة {r.reviewer_name}:</strong>{" "}
                              {r.decision === "ACCEPTED" ? "مقبول" : "مرتجع للتعديل"}
                              {r.notes ? ` — ${r.notes}` : ""}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Direct Inline Task Grading Controls for HEAD / HR */}
                  {isEvaluable && (details?.can_rate_head || details?.can_rate_hr) && (
                    <div
                      style={{
                        background: "var(--bg-surface)",
                        border: "1px dashed var(--border-color)",
                        borderRadius: 10,
                        padding: 10,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {details?.can_rate_head && (
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, minWidth: 140, color: "var(--brand-violet)" }}>
                            درجة الهيد على التاسك:
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="50"
                            className="input"
                            style={{ width: 120 }}
                            placeholder="0 - 50"
                            value={headInput.points}
                            onChange={(e) =>
                              setInlineScores((prev) => ({
                                ...prev,
                                [`${a.assignee}:HEAD`]: { ...headInput, points: e.target.value },
                              }))
                            }
                          />
                          <input
                            className="input"
                            style={{ flex: 1, minWidth: 160 }}
                            placeholder="ملاحظة الهيد (اختياري)"
                            value={headInput.note}
                            onChange={(e) =>
                              setInlineScores((prev) => ({
                                ...prev,
                                [`${a.assignee}:HEAD`]: { ...headInput, note: e.target.value },
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSaveInlineScore(a.assignee, a.assignee_name, "HEAD")}
                          >
                            <Save size={13} /> حفظ درجة الهيد
                          </button>
                        </div>
                      )}

                      {details?.can_rate_hr && (
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, minWidth: 140, color: "var(--brand-amber)" }}>
                            درجة الـ HR على التاسك:
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="50"
                            className="input"
                            style={{ width: 120 }}
                            placeholder="0 - 50"
                            value={hrInput.points}
                            onChange={(e) =>
                              setInlineScores((prev) => ({
                                ...prev,
                                [`${a.assignee}:HR`]: { ...hrInput, points: e.target.value },
                              }))
                            }
                          />
                          <input
                            className="input"
                            style={{ flex: 1, minWidth: 160 }}
                            placeholder="ملاحظة الـ HR (اختياري)"
                            value={hrInput.note}
                            onChange={(e) =>
                              setInlineScores((prev) => ({
                                ...prev,
                                [`${a.assignee}:HR`]: { ...hrInput, note: e.target.value },
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-amber btn-sm"
                            onClick={() => handleSaveInlineScore(a.assignee, a.assignee_name, "HR")}
                          >
                            <Save size={13} /> حفظ درجة الـ HR
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* History pills for non-members */}
                  {hist.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5, color: "var(--text-muted)" }}>
                      <span>سجل تغير الحالة:</span>
                      {hist.map((h: any) => (
                        <span
                          key={h.id}
                          style={{
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "var(--bg-surface)",
                            border: "1px solid var(--border-color)",
                          }}
                        >
                          {h.to_status} ({h.changed_by_name})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fallback grading card when task has zero individual assignees yet */}
      {assignments.length === 0 && evaluableMembers.length > 0 && (details?.can_rate_head || details?.can_rate_hr) && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">تقييم أعضاء التيم على هذه المهمة ({scoringPeriod?.name})</h3>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {evaluableMembers.map((em) => {
              const headInput = inlineScores[`${em.id}:HEAD`] || { points: "", note: "" };
              const hrInput = inlineScores[`${em.id}:HR`] || { points: "", note: "" };
              return (
                <div key={em.id} style={{ padding: 12, borderRadius: 10, background: "var(--bg-subtle)", border: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: 8 }}>
                  <strong>{em.full_name}</strong>
                  {details?.can_rate_head && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, minWidth: 110 }}>درجة الهيد:</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        className="input"
                        style={{ width: 110 }}
                        value={headInput.points}
                        onChange={(e) => setInlineScores((prev) => ({ ...prev, [`${em.id}:HEAD`]: { ...headInput, points: e.target.value } }))}
                      />
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSaveInlineScore(em.id, em.full_name, "HEAD")}>
                        حفظ الهيد
                      </button>
                    </div>
                  )}
                  {details?.can_rate_hr && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, minWidth: 110 }}>درجة الـ HR:</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        className="input"
                        style={{ width: 110 }}
                        value={hrInput.points}
                        onChange={(e) => setInlineScores((prev) => ({ ...prev, [`${em.id}:HR`]: { ...hrInput, points: e.target.value } }))}
                      />
                      <button type="button" className="btn btn-amber btn-sm" onClick={() => handleSaveInlineScore(em.id, em.full_name, "HR")}>
                        حفظ الـ HR
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Comments Card */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <MessageSquare size={17} style={{ verticalAlign: "middle", marginLeft: 6 }} />
            الملاحظات والتعليقات ({comments.length})
          </h3>
        </div>
        {comments.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 12 }}>لا توجد تعليقات حتى الآن.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
            {comments.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <strong>{c.author_name}</strong>
                  {!c.is_deleted && (c.author === user?.id || can("task.review")) && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDeleteComment(c.id)}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 13.5, marginTop: 4 }}>{c.body}</div>
              </div>
            ))}
          </div>
        )}
        {can("task.comment") && (
          <form onSubmit={handleAddComment} style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              placeholder="أضف تعليقاً أو توضيحاً على المهمة..."
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
            />
            <button className="btn btn-primary" type="submit">
              إرسال
            </button>
          </form>
        )}
      </div>

      {/* Edit Task Modal */}
      <Modal open={editOpen} title="تعديل بيانات المهمة" onClose={() => setEditOpen(false)}>
        <form onSubmit={handleSaveTask}>
          <div className="field">
            <label>عنوان المهمة</label>
            <input className="input" value={eTitle} onChange={(e) => setETitle(e.target.value)} required />
          </div>
          <div className="field">
            <label>الوصف والتفاصيل</label>
            <textarea className="textarea" rows={3} value={eDesc} onChange={(e) => setEDesc(e.target.value)} />
          </div>
          <div className="grid-2">
            {user?.role === "PRESIDENT" && (
              <div className="field">
                <label>التيم</label>
                <select className="select" value={eTeam} onChange={(e) => setETeam(e.target.value)} required>
                  {teams.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.code} - {tm.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field">
              <label>الموعد النهائي</label>
              <input type="datetime-local" className="input" value={eDeadline} onChange={(e) => setEDeadline(e.target.value)} required />
            </div>
          </div>
          {can("task.assign") && (
            <div className="field">
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={eAssignWholeTeam}
                  onChange={(e) => setEAssignWholeTeam(e.target.checked)}
                />
                <span>إسناد المهمة تلقائياً لجميع أعضاء التيم (الأعضاء فقط)</span>
              </label>
              {eAssignWholeTeam ? (
                <div className="alert alert-info" style={{ marginTop: 6, marginBottom: 0 }}>
                  سيتم إسناد المهمة تلقائياً لجميع الأعضاء (بدور عضو فقط دون الهيد والفايس والاستشاري والـ HR) في التيم (
                  {
                    users.filter(
                      (u) =>
                        u.is_active &&
                        !u.is_frozen &&
                        u.role === "MEMBER" &&
                        (!eTeam ? u.team === user?.team : u.team === eTeam)
                    ).length
                  }{" "}
                  عضو).
                </div>
              ) : (
                <div
                  style={{
                    maxHeight: 150,
                    overflowY: "auto",
                    border: "1px solid var(--border-color)",
                    borderRadius: 10,
                    padding: 10,
                    marginTop: 6,
                  }}
                >
                  {users
                    .filter((u) => u.is_active && !u.is_frozen && (!eTeam || u.team === eTeam))
                    .map((u) => {
                      const existingAssign = assignments.find((a) => a.assignee === u.id);
                      const lockedSubmitted =
                        existingAssign && ["SUBMITTED", "ACCEPTED"].includes(existingAssign.status);
                      return (
                        <label
                          key={u.id}
                          style={{
                            display: "flex",
                            gap: 8,
                            alignItems: "center",
                            marginBottom: 6,
                            fontWeight: 500,
                            opacity: lockedSubmitted ? 0.7 : 1,
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={Boolean(lockedSubmitted)}
                            checked={eAssignees.includes(u.id)}
                            onChange={(e) =>
                              setEAssignees((prev) =>
                                e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                              )
                            }
                          />
                          <span>
                            {u.full_name} ({u.role_display || u.role})
                            {lockedSubmitted ? " — سلّم بالفعل" : ""}
                          </span>
                        </label>
                      );
                    })}
                </div>
              )}
            </div>
          )}
          <button className="btn btn-primary" type="submit">حفظ التعديلات</button>
        </form>
      </Modal>

      {/* Member Submit Modal */}
      <Modal open={Boolean(submitAssignId)} title="تسليم المهمة" onClose={() => setSubmitAssignId(null)}>
        <form onSubmit={handleSubmitWork}>
          <div className="field">
            <label>رابط التسليم (Google Drive / GitHub / إلخ)</label>
            <input type="url" className="input" value={subLink} onChange={(e) => setSubLink(e.target.value)} />
          </div>
          <div className="field">
            <label>أو رفع ملف</label>
            <input type="file" className="input" onChange={(e) => setSubFile(e.target.files?.[0] || null)} />
          </div>
          <div className="field">
            <label>ملاحظة</label>
            <textarea className="textarea" rows={2} value={subNote} onChange={(e) => setSubNote(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit">إرسال التسليم</button>
        </form>
      </Modal>

      {/* Return Submission Modal */}
      <Modal open={Boolean(returnSubId)} title="إرجاع التسليم للتعديل" onClose={() => setReturnSubId(null)}>
        <form onSubmit={handleReturnSubmission}>
          <div className="field">
            <label>سبب الإرجاع (مطلوب)</label>
            <textarea className="textarea" rows={3} value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} required />
          </div>
          <button className="btn btn-amber" type="submit">إرسال</button>
        </form>
      </Modal>

      {/* Batch Field/Practical Completion Modal */}
      <Modal open={batchCheckOpen} title="رصد التسليم العملي / الميداني للأعضاء" onClose={() => setBatchCheckOpen(false)}>
        <form onSubmit={handleBatchCheckSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="alert alert-info">
            للتيمات ذات العمل العملي أو الميداني: حدد من أنجز وسلم العمل ليتم اعتماده دون الحاجة لرفع ملفات.
          </div>
          {assignments.map((a) => {
            const val = batchStatuses[a.id] || { status: "RETURNED", note: "" };
            return (
              <div
                key={a.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.2fr 1fr 1.2fr",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <strong style={{ fontSize: 13 }}>{a.assignee_name}</strong>
                <select
                  className="select"
                  value={val.status}
                  onChange={(e) =>
                    setBatchStatuses((prev) => ({
                      ...prev,
                      [a.id]: { ...val, status: e.target.value },
                    }))
                  }
                >
                  <option value="ACCEPTED">سلّم / أنجز عملياً</option>
                  <option value="IN_PROGRESS">جاري العمل</option>
                  <option value="RETURNED">لم يسلّم</option>
                </select>
                <input
                  className="input"
                  placeholder="ملاحظة (اختياري)"
                  value={val.note}
                  onChange={(e) =>
                    setBatchStatuses((prev) => ({
                      ...prev,
                      [a.id]: { ...val, note: e.target.value },
                    }))
                  }
                />
              </div>
            );
          })}
          <button className="btn btn-primary" type="submit">حفظ حالات التسليم</button>
        </form>
      </Modal>

      {/* Batch Head / HR Task Scoring Modal */}
      <Modal
        open={Boolean(scoreModalKind)}
        title={`تقييم ${scoreModalKind === "HEAD" ? "الهيد" : "الـ HR"} على المهمة — ${scoringPeriod?.name || ""}`}
        onClose={() => setScoreModalKind(null)}
      >
        <form onSubmit={handleSaveTaskScores} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="alert alert-info">
            تُضاف هذه الدرجات تلقائياً إلى شهر <strong>{scoringPeriod?.name}</strong> في عمود{" "}
            <strong>{scoreModalKind === "HEAD" ? "تقييم الهيد" : "تقييم الـ HR"}</strong> بصفحة السكور.
          </div>
          {Object.entries(scoreRows).map(([memberId, val]) => {
            const mem = evaluableMembers.find((m) => m.id === memberId);
            return (
              <div
                key={memberId}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.2fr 0.8fr 1.2fr",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <strong style={{ fontSize: 13 }}>{mem?.full_name || memberId}</strong>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  className="input"
                  placeholder="النقاط (0-50)"
                  value={val.points}
                  onChange={(e) =>
                    setScoreRows((prev) => ({
                      ...prev,
                      [memberId]: { ...val, points: e.target.value },
                    }))
                  }
                />
                <input
                  className="input"
                  placeholder="ملاحظة التقييم"
                  value={val.note}
                  onChange={(e) =>
                    setScoreRows((prev) => ({
                      ...prev,
                      [memberId]: { ...val, note: e.target.value },
                    }))
                  }
                />
              </div>
            );
          })}
          <button className="btn btn-primary" type="submit">
            حفظ وإضافة للسكور تلقائياً
          </button>
        </form>
      </Modal>
    </div>
  );
};
