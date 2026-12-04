import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, CheckSquare, Edit3, Plus, Search, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState, LoadingBox, Modal, renderStatusBadge } from "../components/UI";

export const TasksPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const [tasks, setTasks] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterTeam, setFilterTeam] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [assignWholeTeam, setAssignWholeTeam] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any>(null);

  // Create/Edit form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [teamId, setTeamId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [assignees, setAssignees] = useState<string[]>([]);
  const [initialEditAssignees, setInitialEditAssignees] = useState<string[]>([]);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const q = filterTeam ? `?team=${filterTeam}` : "";
      const [tRes, tmRes] = await Promise.all([apiRequest(`/tasks/${q}`), apiRequest("/teams/")]);
      setTasks(tRes.results || []);
      setTeams(tmRes.results || []);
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
    loadTasks();
  }, [filterTeam]);

  const openCreateModal = () => {
    setEditingTask(null);
    setTitle("");
    setDescription("");
    setTeamId(user?.team || "");
    setDeadline("");
    setAssignees([]);
    setAssignWholeTeam(true);
    setCreateOpen(true);
  };

  const openEditModal = (t: any) => {
    setEditingTask(t);
    setTitle(t.title);
    setDescription(t.description || "");
    setTeamId(t.team);
    setDeadline(t.deadline ? new Date(t.deadline).toISOString().slice(0, 16) : "");
    const existingIds = (t.assignments || []).map((a: any) => a.assignee);
    setAssignees(existingIds);
    setInitialEditAssignees(existingIds);
    setAssignWholeTeam(false);
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const effectiveTeam = teamId || user?.team;
    try {
      if (editingTask) {
        await apiRequest(`/tasks/${editingTask.id}/`, {
          method: "PATCH",
          body: JSON.stringify({
            title,
            description,
            priority: editingTask.priority || "MEDIUM",
            team: effectiveTeam,
            deadline: new Date(deadline).toISOString(),
            assign_whole_team: assignWholeTeam,
          }),
        });
        if (!assignWholeTeam && can("task.assign")) {
          const toAdd = assignees.filter((id) => !initialEditAssignees.includes(id));
          const toRemove = initialEditAssignees.filter((id) => !assignees.includes(id));
          if (toAdd.length > 0 || toRemove.length > 0) {
            await apiRequest(`/tasks/${editingTask.id}/assign`, {
              method: "POST",
              body: JSON.stringify({ add: toAdd, remove: toRemove }),
            });
          }
        }
      } else {
        await apiRequest("/tasks/", {
          method: "POST",
          body: JSON.stringify({
            title,
            description,
            priority: "MEDIUM",
            team: effectiveTeam,
            deadline: new Date(deadline).toISOString(),
            assign_whole_team: assignWholeTeam,
            assignees: assignWholeTeam ? [] : assignees,
          }),
        });
      }
      setCreateOpen(false);
      setEditingTask(null);
      setTitle("");
      setDescription("");
      setAssignees([]);
      loadTasks();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleArchive = async (taskId: string) => {
    await apiRequest(`/tasks/${taskId}/archive/`, { method: "POST" });
    loadTasks();
  };

  const filteredTasks = tasks.filter((t) => {
    const matchesStatus = !filterStatus || t.overall_status === filterStatus;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      (t.title || "").toLowerCase().includes(q) ||
      (t.team_code || "").toLowerCase().includes(q) ||
      (t.assignments || []).some((a: any) => (a.assignee_name || "").toLowerCase().includes(q));
    return matchesStatus && matchesQuery;
  });

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <CheckSquare size={20} color="var(--brand-violet)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>إدارة المهام والتسليمات</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              اضغط على أي مهمة لفتح صفحتها الكاملة، رصد التسليم العملي أو المرفوع، وإدخال درجات الهيد والـ HR
            </span>
          </div>
        </div>
        <div className="toolbar">
          <div style={{ position: "relative", minWidth: 200 }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                right: 11,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-muted)",
              }}
            />
            <input
              className="input"
              style={{ paddingRight: 34, width: 210 }}
              placeholder="بحث بالعنوان أو العضو..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: 145 }}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">كل الحالات</option>
            <option value="NEW">جديدة</option>
            <option value="IN_PROGRESS">قيد التنفيذ</option>
            <option value="SUBMITTED">تم التسليم</option>
            <option value="RETURNED">مرتجعة</option>
            <option value="ACCEPTED">مقبولة</option>
          </select>
          <select
            className="select"
            style={{ width: 155 }}
            value={filterTeam}
            onChange={(e) => setFilterTeam(e.target.value)}
          >
            <option value="">كل التيمات</option>
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id}>
                تيم {tm.code}
              </option>
            ))}
          </select>
          {can("task.create") && (
            <button className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={16} /> مهمة جديدة
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div className="card">
          {filteredTasks.length === 0 ? (
            <EmptyState
              title="لا توجد مهام مطابقة"
              subtitle="جرّب تغيير البحث أو الفلاتر الحالية أو أضف مهمة جديدة"
              icon={<CheckSquare size={22} />}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>المهمة</th>
                    <th>التيم</th>
                    <th>الحالة الكلية</th>
                    <th>المسند إليهم</th>
                    <th>الموعد النهائي</th>
                    <th>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((t) => (
                    <tr key={t.id} className="clickable-row" onClick={() => navigate(`/tasks/${t.id}`)}>
                      <td>
                        <strong>{t.title}</strong>
                        {t.is_overdue && (
                          <span style={{ marginRight: 6 }}>
                            <Badge tone="orange">متأخرة</Badge>
                          </span>
                        )}
                      </td>
                      <td>{t.team_code}</td>
                      <td>{renderStatusBadge(t.overall_status)}</td>
                      <td>{(t.assignments || []).map((a: any) => a.assignee_name).join("، ") || "-"}</td>
                      <td>{new Date(t.deadline).toLocaleString("ar-EG")}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/tasks/${t.id}`)}>
                            التفاصيل والتسليم <ArrowLeft size={13} />
                          </button>
                          {can("task.edit") && (
                            <button className="btn btn-ghost btn-sm" onClick={() => openEditModal(t)} title="تعديل">
                              <Edit3 size={14} />
                            </button>
                          )}
                          {can("task.archive") && !t.is_archived && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleArchive(t.id)}
                              title="أرشفة / حذف"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal open={createOpen} title={editingTask ? "تعديل المهمة" : "إنشاء مهمة جديدة"} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate}>
          <div className="field">
            <label>عنوان المهمة</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label>التفاصيل</label>
            <textarea className="textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid-2">
            {user?.role === "PRESIDENT" && (
              <div className="field">
                <label>التيم</label>
                <select className="select" value={teamId} onChange={(e) => setTeamId(e.target.value)} required>
                  <option value="">اختر التيم</option>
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
              <input
                type="datetime-local"
                className="input"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="field">
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={assignWholeTeam}
                onChange={(e) => setAssignWholeTeam(e.target.checked)}
              />
              <span>إسناد المهمة تلقائياً لجميع أعضاء التيم (الأعضاء فقط)</span>
            </label>
            {assignWholeTeam ? (
              <div className="alert alert-info" style={{ marginTop: 6, marginBottom: 0 }}>
                سيتم إسناد المهمة تلقائياً إلى الأعضاء فقط (بدون الهيد والفايس والاستشاري والـ HR) في التيم (
                {
                  users.filter(
                    (u) =>
                      u.is_active &&
                      !u.is_frozen &&
                      u.role === "MEMBER" &&
                      (!teamId ? u.team === user?.team : u.team === teamId)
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
                  .filter((u) => u.is_active && !u.is_frozen && (!teamId || u.team === teamId))
                  .map((u) => {
                    const existingAssign = editingTask?.assignments?.find((a: any) => a.assignee === u.id);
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
                          checked={assignees.includes(u.id)}
                          onChange={(e) =>
                            setAssignees((prev) =>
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
          <button className="btn btn-primary" type="submit">
            {editingTask ? "حفظ التعديلات" : "إنشاء المهمة"}
          </button>
        </form>
      </Modal>
    </div>
  );
};
