import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckSquare,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  Snowflake,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal, StatCard, renderStatusBadge } from "../components/UI";

export const TeamDetailPage: React.FC = () => {
  const { teamId } = useParams<{ teamId: string }>();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const isPresident = user?.role === "PRESIDENT";
  const canViewMemberPrivate = ["PRESIDENT", "VICE_PRESIDENT", "HEAD", "VICE"].includes(user?.role || "");

  const [details, setDetails] = useState<any>(null);
  const [allTeams, setAllTeams] = useState<any[]>([]);
  const [allPlatformUsers, setAllPlatformUsers] = useState<any[]>([]);
  const [hrMonitors, setHrMonitors] = useState<any[]>([]);
  const [selectedScoringPeriod, setSelectedScoringPeriod] = useState("");
  const [tab, setTab] = useState<"members" | "tasks" | "meetings" | "events" | "scoring">("members");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  // Add existing member from platform to team
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [memberPickSearch, setMemberPickSearch] = useState("");
  const [mRole, setMRole] = useState("MEMBER");

  const [editMember, setEditMember] = useState<any>(null);
  const [eFullName, setEFullName] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [ePhone, setEPhone] = useState("");
  const [eRole, setERole] = useState("MEMBER");
  const [eTeam, setETeam] = useState("");
  const [eActive, setEActive] = useState(true);

  const [freezeTarget, setFreezeTarget] = useState<any>(null);
  const [freezeReason, setFreezeReason] = useState("");

  const [resetTarget, setResetTarget] = useState<any>(null);
  const [tempPass, setTempPass] = useState("");

  // Assign HR Monitor
  const [hrModalOpen, setHrModalOpen] = useState(false);
  const [selectedHrId, setSelectedHrId] = useState("");

  // Quick Task modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [tTitle, setTTitle] = useState("");
  const [tDesc, setTDesc] = useState("");
  const [tDeadline, setTDeadline] = useState("");
  const [tAssignWholeTeam, setTAssignWholeTeam] = useState(true);
  const [tAssignees, setTAssignees] = useState<string[]>([]);

  const load = async (periodOverride?: string) => {
    if (!teamId) return;
    setLoading(true);
    setError("");
    try {
      const pId = periodOverride !== undefined ? periodOverride : selectedScoringPeriod;
      const pQ = pId ? `?scoring_period=${pId}` : "";
      const [det, tRes] = await Promise.all([
        apiRequest(`/teams/${teamId}/details${pQ}`),
        apiRequest("/teams/?include_inactive=true"),
      ]);
      setDetails(det);
      setAllTeams(tRes.results || []);
      if (!selectedScoringPeriod && det.scoring?.period_id) {
        setSelectedScoringPeriod(det.scoring.period_id);
      }
      if (isPresident) {
        const allUsersRes = await apiRequest("/users/");
        const allUsers = allUsersRes.results || [];
        setAllPlatformUsers(allUsers);
        setHrMonitors(allUsers.filter((u: any) => u.role === "HR_MONITOR"));
      }
    } catch (err: any) {
      setError(err.message || "تعذر تحميل تفاصيل التيم.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [teamId]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setError("");
    try {
      await apiRequest(`/teams/${teamId}/assign-member`, {
        method: "POST",
        body: JSON.stringify({
          user_id: selectedUserId,
          role: mRole,
        }),
      });
      setAddMemberOpen(false);
      setSelectedUserId("");
      setMemberPickSearch("");
      setMRole("MEMBER");
      setMsg("تم ضم العضو للتيم وتطبيق صلاحيات الدور الجديد مع إزالة ارتباطات الدور القديم.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openEditMember = (m: any) => {
    setEditMember(m);
    setEFullName(m.full_name);
    setEEmail(m.email || "");
    setEPhone(m.phone || "");
    setERole(m.role);
    setETeam(teamId || "");
    setEActive(m.is_active);
  };

  const handleEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMember) return;
    setError("");
    try {
      await apiRequest(`/users/${editMember.id}/`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: eFullName,
          email: eEmail,
          phone: ePhone,
          role: eRole,
          team: eRole === "PRESIDENT" || eRole === "VICE_PRESIDENT" ? null : eTeam,
          is_active: eActive,
        }),
      });
      setEditMember(null);
      setMsg("تم تحديث بيانات العضو بنجاح.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezeTarget) return;
    await apiRequest(`/users/${freezeTarget.id}/freeze/`, {
      method: "POST",
      body: JSON.stringify({ reason: freezeReason }),
    });
    setFreezeTarget(null);
    setFreezeReason("");
    load();
  };

  const handleUnfreeze = async (id: string) => {
    await apiRequest(`/users/${id}/unfreeze/`, { method: "POST" });
    load();
  };

  const handleResetPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/users/${resetTarget.id}/reset-password/`, {
        method: "POST",
        body: JSON.stringify({ temporary_password: tempPass }),
      });
      setResetTarget(null);
      setTempPass("");
      setMsg("تم تعيين كلمة المرور المؤقتة بنجاح.");
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAssignHR = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (details?.hr_monitor?.assignment_id) {
        await apiRequest(`/hr-assignments/${details.hr_monitor.assignment_id}/`, {
          method: "PATCH",
          body: JSON.stringify({ is_active: false }),
        });
      }
      if (selectedHrId) {
        await apiRequest("/hr-assignments/", {
          method: "POST",
          body: JSON.stringify({ hr_user: selectedHrId, monitored_team: teamId }),
        });
      }
      setHrModalOpen(false);
      setMsg("تم تحديث مراقب الـ HR للتيم.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/tasks/", {
        method: "POST",
        body: JSON.stringify({
          title: tTitle,
          description: tDesc,
          priority: "MEDIUM",
          team: teamId,
          deadline: new Date(tDeadline).toISOString(),
          assign_whole_team: tAssignWholeTeam,
          assignees: tAssignWholeTeam ? [] : tAssignees,
        }),
      });
      setTaskModalOpen(false);
      setTTitle("");
      setTDesc("");
      setTAssignees([]);
      setTAssignWholeTeam(true);
      setMsg("تم إنشاء المهمة للتيم.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleArchiveTask = async (taskId: string) => {
    await apiRequest(`/tasks/${taskId}/archive/`, { method: "POST" });
    load();
  };

  if (loading) return <LoadingBox />;
  if (error && !details) return <div className="alert alert-error">{error}</div>;
  if (!details) return null;

  const { team, hr_monitor, members, tasks, meetings, events, attendance_rate_month, scoring, scoring_periods } = details;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <Link to="/users" style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 6 }}>
            <ArrowRight size={14} /> العودة للأعضاء والتيمات
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: 22 }}>
              تيم {team.code} — {team.name}
            </h2>
            <Badge tone={team.is_active ? "cyan" : "orange"}>{team.is_active ? "نشط" : "معطل"}</Badge>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--text-muted)" }}>{team.description || "-"}</p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isPresident && (
            <>
              <button className="btn btn-secondary btn-sm" onClick={() => setHrModalOpen(true)}>
                <UserCheck size={14} /> تعيين مراقب HR ({hr_monitor?.full_name || "غير معين"})
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setAddMemberOpen(true)}>
                <Plus size={14} /> إضافة عضو للتيم
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-info">{msg}</div>}

      <div className="grid-4">
        <StatCard label="أعضاء التيم" value={members.length} accent="#6a38bc" icon={<Users size={20} />} />
        <StatCard label="المهام النشطة" value={tasks.length} accent="#086ed2" icon={<CheckSquare size={20} />} />
        <StatCard label="نسبة حضور الشهر" value={`${attendance_rate_month}%`} accent="#0ca2d8" icon={<UserCheck size={20} />} />
        <StatCard label="مراقب HR المعين" value={hr_monitor ? hr_monitor.full_name : "لا يوجد"} accent="#9557b1" icon={<Award size={20} />} />
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === "members" ? "active" : ""}`} onClick={() => setTab("members")}>
          الأعضاء ({members.length})
        </button>
        <button className={`tab-btn ${tab === "tasks" ? "active" : ""}`} onClick={() => setTab("tasks")}>
          المهام ({tasks.length})
        </button>
        <button className={`tab-btn ${tab === "meetings" ? "active" : ""}`} onClick={() => setTab("meetings")}>
          الاجتماعات ({meetings.length})
        </button>
        <button className={`tab-btn ${tab === "events" ? "active" : ""}`} onClick={() => setTab("events")}>
          الفعاليات ({events.length})
        </button>
        {scoring && (
          <button className={`tab-btn ${tab === "scoring" ? "active" : ""}`} onClick={() => setTab("scoring")}>
            ملخص السكور
          </button>
        )}
      </div>

      {tab === "members" && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>الدور</th>
                  {canViewMemberPrivate && <th>التواصل والمواد</th>}
                  <th>مهام مفتوحة</th>
                  <th>غياب بدون عذر</th>
                  <th>الحالة</th>
                  {isPresident && <th>تحكم الرئيس</th>}
                </tr>
              </thead>
              <tbody>
                {members.map((m: any) => (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.full_name}</strong>
                      {canViewMemberPrivate && m.username && (
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          @{m.username} {m.email ? `• ${m.email}` : ""}
                        </div>
                      )}
                    </td>
                    <td><Badge tone="orchid">{m.role_display}</Badge></td>
                    {canViewMemberPrivate && (
                      <td style={{ fontSize: 12.5 }}>
                        <div>{m.phone || "—"}</div>
                        {m.enrolled_courses?.length > 0 && (
                          <div style={{ color: "var(--text-muted)", marginTop: 2 }}>
                            المواد ({m.enrolled_courses.length}): {m.enrolled_courses.map((c: any) => c.name).join("، ")}
                          </div>
                        )}
                      </td>
                    )}
                    <td>{m.open_tasks_count}</td>
                    <td>
                      <Badge tone={m.unexcused_absences >= 2 ? "orange" : "cyan"}>{m.unexcused_absences}</Badge>
                    </td>
                    <td>
                      {m.is_frozen ? (
                        <Badge tone="orange"><Lock size={12} /> مجمد</Badge>
                      ) : m.is_active ? (
                        <Badge tone="cyan">نشط</Badge>
                      ) : (
                        <Badge tone="amber">معطل</Badge>
                      )}
                    </td>
                    {isPresident && (
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => openEditMember(m)}>
                            <Edit3 size={13} /> تعديل
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setResetTarget(m)}>
                            <KeyRound size={13} /> كلمة مرور
                          </button>
                          {m.is_frozen ? (
                            <button className="btn btn-cyan btn-sm" onClick={() => handleUnfreeze(m.id)}>
                              <Unlock size={13} /> فك تجميد
                            </button>
                          ) : (
                            <button className="btn btn-danger btn-sm" onClick={() => setFreezeTarget(m)}>
                              <Snowflake size={13} /> تجميد
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">مهام التيم</h3>
            {can("task.create") && (
              <button className="btn btn-primary btn-sm" onClick={() => setTaskModalOpen(true)}>
                <Plus size={14} /> إضافة مهمة للتيم
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>المهمة</th>
                  <th>الحالة</th>
                  <th>المسند إليهم</th>
                  <th>الموعد</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t: any) => (
                  <tr key={t.id} className="clickable-row" onClick={() => navigate(`/tasks/${t.id}`)}>
                    <td>
                      <strong>{t.title}</strong>
                      {t.is_overdue && <span style={{ marginRight: 6 }}><Badge tone="orange">متأخرة</Badge></span>}
                    </td>
                    <td>{renderStatusBadge(t.overall_status)}</td>
                    <td>{(t.assignees || []).join("، ") || "-"}</td>
                    <td>{new Date(t.deadline).toLocaleDateString("ar-EG")}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate(`/tasks/${t.id}`)}
                        >
                          تفاصيل المهمة والتسليم
                        </button>
                        {can("task.archive") && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleArchiveTask(t.id)}>
                            <Trash2 size={13} /> أرشفة
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "meetings" && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الاجتماع</th>
                  <th>التاريخ والوقت</th>
                  <th>الحالة</th>
                  <th>المحضر</th>
                </tr>
              </thead>
              <tbody>
                {meetings.map((m: any) => (
                  <tr
                    key={m.id}
                    className="clickable-row"
                    onClick={() => navigate(`/meetings/${m.id}`)}
                  >
                    <td><strong>{m.title}</strong></td>
                    <td>{m.date} • {m.start_time}</td>
                    <td>{renderStatusBadge(m.status)}</td>
                    <td>{m.has_minutes ? renderStatusBadge(m.minutes_status) : "لا يوجد"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "events" && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الفعالية</th>
                  <th>النوع</th>
                  <th>الحالة</th>
                  <th>البداية</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev: any) => (
                  <tr key={ev.id}>
                    <td><strong>{ev.title}</strong></td>
                    <td><Badge tone="orchid">{ev.type}</Badge></td>
                    <td>{renderStatusBadge(ev.status)}</td>
                    <td>{new Date(ev.start_datetime).toLocaleDateString("ar-EG")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "scoring" && scoring && (
        <div className="card">
          <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
            <h3 className="card-title">سكور أعضاء التيم — {scoring.period_name}</h3>
            {scoring_periods?.length > 0 && (
              <select
                className="select"
                style={{ width: 210 }}
                value={selectedScoringPeriod || scoring.period_id || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedScoringPeriod(val);
                  load(val);
                }}
              >
                {scoring_periods.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.status === "OPEN" ? "مفتوحة" : "مغلقة"})
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>العضو</th>
                  <th>تقييم الهيد</th>
                  <th>تقييم الـ HR</th>
                  <th>المجموع النهائي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {scoring.members.map((s: any) => (
                  <tr key={s.member_id}>
                    <td><strong>{s.member_name}</strong></td>
                    <td>{s.head_score !== null && s.head_score !== undefined ? s.head_score : "—"}</td>
                    <td>{s.hr_score !== null && s.hr_score !== undefined ? s.hr_score : "—"}</td>
                    <td><strong style={{ color: "var(--brand-violet)" }}>{s.total_score}</strong></td>
                    <td><Badge tone={s.is_complete ? "cyan" : "amber"}>{s.completion_status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <Modal open={addMemberOpen} title={`إضافة عضو من المنصة إلى تيم ${team.code}`} onClose={() => setAddMemberOpen(false)}>
        <form onSubmit={handleAddMember}>
          <div className="alert alert-warning">
            عند اختيار عضو وتحديد دوره في هذا التيم، يتم تلقائياً سحب جميع صلاحيات الدور القديم وما يرتبط به (مثل تعيينات HR والمهام غير المبدوءة)، ومنحه صلاحيات الدور الجديد فقط.
          </div>
          <div className="field">
            <label>بحث عن عضو في المنصة</label>
            <input
              className="input"
              placeholder="اكتب الاسم أو اسم المستخدم أو البريد..."
              value={memberPickSearch}
              onChange={(e) => setMemberPickSearch(e.target.value)}
            />
          </div>
          <div className="field">
            <label>اختيار العضو</label>
            <select
              className="select"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              required
            >
              <option value="">اختر عضواً من المنصة</option>
              {allPlatformUsers
                .filter((u: any) => {
                  if (u.role === "PRESIDENT") return false;
                  const q = memberPickSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (u.full_name || "").toLowerCase().includes(q) ||
                    (u.username || "").toLowerCase().includes(q) ||
                    (u.email || "").toLowerCase().includes(q)
                  );
                })
                .map((u: any) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} (@{u.username}) — {u.team_code ? `تيم ${u.team_code}` : "بدون تيم"} ({u.role_display || u.role})
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label>الدور الجديد داخل تيم {team.code}</label>
            <select className="select" value={mRole} onChange={(e) => setMRole(e.target.value)}>
              <option value="MEMBER">عضو (MEMBER)</option>
              <option value="VICE">فايس (VICE)</option>
              <option value="HEAD">هيد (HEAD)</option>
              <option value="CONSULTANT">استشاري (CONSULTANT)</option>
              {team.code === "HR" && <option value="HR_MONITOR">مراقب HR</option>}
              {team.code === "HR" && <option value="HEAD_HR">Head HR</option>}
            </select>
          </div>
          <button className="btn btn-primary" type="submit" disabled={!selectedUserId}>
            تعيين العضو في التيم بالدور الجديد
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(editMember)} title={`تعديل عضو: ${editMember?.full_name || ""}`} onClose={() => setEditMember(null)}>
        <form onSubmit={handleEditMember}>
          <div className="grid-2">
            <div className="field">
              <label>الاسم الكامل</label>
              <input className="input" value={eFullName} onChange={(e) => setEFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label>البريد الإلكتروني</label>
              <input type="email" className="input" value={eEmail} onChange={(e) => setEEmail(e.target.value)} required />
            </div>
            <div className="field">
              <label>رقم الهاتف</label>
              <input className="input" value={ePhone} onChange={(e) => setEPhone(e.target.value)} />
            </div>
            <div className="field">
              <label>الدور</label>
              <select className="select" value={eRole} onChange={(e) => setERole(e.target.value)}>
                <option value="MEMBER">عضو (MEMBER)</option>
                <option value="VICE">فايس (VICE)</option>
                <option value="HEAD">هيد (HEAD)</option>
                <option value="CONSULTANT">استشاري (CONSULTANT)</option>
                <option value="HR_MONITOR">مراقب HR</option>
                <option value="HEAD_HR">Head HR</option>
              </select>
            </div>
            <div className="field">
              <label>التيم (نقل العضو)</label>
              <select className="select" value={eTeam} onChange={(e) => setETeam(e.target.value)}>
                {allTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.code} - {t.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>حالة الحساب</label>
              <select className="select" value={eActive ? "true" : "false"} onChange={(e) => setEActive(e.target.value === "true")}>
                <option value="true">نشط</option>
                <option value="false">معطل</option>
              </select>
            </div>
          </div>
          <button className="btn btn-primary" type="submit">حفظ التعديلات</button>
        </form>
      </Modal>

      <Modal open={Boolean(freezeTarget)} title={`تجميد: ${freezeTarget?.full_name || ""}`} onClose={() => setFreezeTarget(null)}>
        <form onSubmit={handleFreeze}>
          <div className="field">
            <label>سبب التجميد</label>
            <textarea className="textarea" rows={3} value={freezeReason} onChange={(e) => setFreezeReason(e.target.value)} required />
          </div>
          <button className="btn btn-danger" type="submit">تجميد</button>
        </form>
      </Modal>

      <Modal open={Boolean(resetTarget)} title={`إعادة تعيين كلمة مرور: ${resetTarget?.full_name || ""}`} onClose={() => setResetTarget(null)}>
        <form onSubmit={handleResetPass}>
          <div className="field">
            <label>كلمة المرور المؤقتة الجديدة (10+ أحرف)</label>
            <input type="password" className="input" minLength={10} value={tempPass} onChange={(e) => setTempPass(e.target.value)} required />
          </div>
          <button className="btn btn-primary" type="submit">تعيين</button>
        </form>
      </Modal>

      <Modal open={hrModalOpen} title={`تعيين مراقب HR لتيم ${team.code}`} onClose={() => setHrModalOpen(false)}>
        <form onSubmit={handleAssignHR}>
          <div className="field">
            <label>اختر مراقب HR (من تيم HR)</label>
            <select className="select" value={selectedHrId} onChange={(e) => setSelectedHrId(e.target.value)} required>
              <option value="">اختر مراقباً</option>
              {hrMonitors.map((h) => (
                <option key={h.id} value={h.id}>{h.full_name} (@{h.username})</option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" type="submit">حفظ التعيين</button>
        </form>
      </Modal>

      <Modal open={taskModalOpen} title={`إنشاء مهمة جديدة لتيم ${team.code}`} onClose={() => setTaskModalOpen(false)}>
        <form onSubmit={handleCreateTask}>
          <div className="field">
            <label>عنوان المهمة</label>
            <input className="input" value={tTitle} onChange={(e) => setTTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label>التفاصيل</label>
            <textarea className="textarea" rows={2} value={tDesc} onChange={(e) => setTDesc(e.target.value)} />
          </div>
          <div className="field">
            <label>الموعد النهائي</label>
            <input type="datetime-local" className="input" value={tDeadline} onChange={(e) => setTDeadline(e.target.value)} required />
          </div>
          <div className="field">
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={tAssignWholeTeam}
                onChange={(e) => setTAssignWholeTeam(e.target.checked)}
              />
              <span>إسناد المهمة تلقائياً لجميع أعضاء التيم (الأعضاء فقط)</span>
            </label>
            {tAssignWholeTeam ? (
              <div className="alert alert-info" style={{ marginTop: 6, marginBottom: 0 }}>
                سيتم إسناد المهمة إلى الأعضاء فقط بدون الهيد والفايس والاستشاري والـ HR (
                {members.filter((m: any) => m.is_active && !m.is_frozen && m.role === "MEMBER").length} عضو).
              </div>
            ) : (
              <div style={{ maxHeight: 130, overflowY: "auto", border: "1px solid var(--border-color)", borderRadius: 8, padding: 8, marginTop: 6 }}>
                {members.filter((m: any) => m.is_active && !m.is_frozen).map((m: any) => (
                  <label key={m.id} style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                    <input
                      type="checkbox"
                      checked={tAssignees.includes(m.id)}
                      onChange={(e) =>
                        setTAssignees((prev) => (e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)))
                      }
                    />
                    {m.full_name} ({m.role_display})
                  </label>
                ))}
              </div>
            )}
          </div>
          <button className="btn btn-primary" type="submit">إنشاء المهمة</button>
        </form>
      </Modal>
    </div>
  );
};
