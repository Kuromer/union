import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Edit3, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal, renderStatusBadge } from "../components/UI";

export const MeetingsAttendancePage: React.FC = () => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [meetings, setMeetings] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [scopeFilter, setScopeFilter] = useState<string>("");
  const [teamFilter, setTeamFilter] = useState<string>("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<any>(null);
  const [mTitle, setMTitle] = useState("");
  const [mType, setMType] = useState("TEAM");
  const [mTeam, setMTeam] = useState("");
  const [mDate, setMDate] = useState(new Date().toISOString().slice(0, 10));
  const [mStart, setMStart] = useState("18:00");
  const [mLoc, setMLoc] = useState("");
  const [mStatus, setMStatus] = useState("PLANNED");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const mParams = new URLSearchParams();
      if (scopeFilter) mParams.set("scope_filter", scopeFilter);
      if (teamFilter) mParams.set("team", teamFilter);
      const mQuery = mParams.toString() ? `?${mParams.toString()}` : "";

      const [teamsRes, meetingsRes] = await Promise.all([
        apiRequest("/teams/"),
        apiRequest(`/meetings/${mQuery}`),
      ]);
      setTeams(teamsRes.results || []);
      setMeetings(meetingsRes.results || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [scopeFilter, teamFilter]);

  const openCreateMeeting = () => {
    setEditingMeeting(null);
    setMTitle("");
    setMType("TEAM");
    setMTeam("");
    setMDate(new Date().toISOString().slice(0, 10));
    setMStart("18:00");
    setMLoc("");
    setMStatus("PLANNED");
    setCreateOpen(true);
  };

  const openEditMeeting = (m: any) => {
    setEditingMeeting(m);
    setMTitle(m.title);
    setMType(m.type);
    setMTeam(m.team || "");
    setMDate(m.date);
    setMStart((m.start_time || "18:00").slice(0, 5));
    setMLoc(m.location || "");
    setMStatus(m.status);
    setCreateOpen(true);
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: mTitle,
      type: mType,
      team: mType === "TEAM" ? mTeam : null,
      date: mDate,
      start_time: `${mStart}:00`,
      location: mLoc,
      status: mStatus,
    };
    try {
      if (editingMeeting) {
        await apiRequest(`/meetings/${editingMeeting.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await apiRequest("/meetings/", { method: "POST", body: JSON.stringify(payload) });
      }
      setCreateOpen(false);
      setEditingMeeting(null);
      setMTitle("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCancelMeeting = async (id: string) => {
    await apiRequest(`/meetings/${id}/`, { method: "DELETE" });
    load();
  };

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>الاجتماعات</h2>
          <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
            اضغط على أي اجتماع لفتح صفحته وعرض الحضور والغياب والأعذار والمحضر الكامل
          </span>
        </div>
        <div className="toolbar">
          <select
            className="select"
            style={{ width: 175 }}
            value={scopeFilter}
            onChange={(e) => {
              const val = e.target.value;
              setScopeFilter(val);
              if (val !== "team") setTeamFilter("");
            }}
          >
            <option value="">كل الاجتماعات</option>
            <option value="union">اجتماعات الاتحاد (عام/قيادات)</option>
            <option value="team">اجتماعات التيمات</option>
          </select>
          {scopeFilter === "team" && (
            <select
              className="select"
              style={{ width: 160 }}
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
            >
              <option value="">كل التيمات</option>
              {teams.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  تيم {tm.code}
                </option>
              ))}
            </select>
          )}
          {can("meeting.create") && (
            <button className="btn btn-primary" onClick={openCreateMeeting} type="button">
              <Plus size={16} /> اجتماع جديد
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div className="card">
          {meetings.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted)" }}>
              لا توجد اجتماعات مطابقة للتصفية الحالية.
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>الاجتماع</th>
                    <th>النوع / التيم</th>
                    <th>التاريخ والوقت</th>
                    <th>المكان</th>
                    <th>الحالة</th>
                    <th>المحضر</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {meetings.map((m) => (
                    <tr
                      key={m.id}
                      className="clickable-row"
                      onClick={() => navigate(`/meetings/${m.id}`)}
                    >
                      <td>
                        <strong>{m.title}</strong>
                      </td>
                      <td>
                        {m.team_code
                          ? `تيم ${m.team_code}`
                          : m.type === "GENERAL"
                            ? "اجتماع اتحاد عام"
                            : "اجتماع قيادات"}
                      </td>
                      <td>
                        {m.date} — {(m.start_time || "").slice(0, 5)}
                      </td>
                      <td>{m.location || "—"}</td>
                      <td>{renderStatusBadge(m.status)}</td>
                      <td>{m.has_minutes ? renderStatusBadge(m.minutes_status) : <Badge tone="amber">لا يوجد</Badge>}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            onClick={() => navigate(`/meetings/${m.id}`)}
                          >
                            التفاصيل <ArrowLeft size={13} />
                          </button>
                          {can("meeting.create") && (
                            <>
                              <button
                                className="btn btn-ghost btn-sm"
                                type="button"
                                onClick={() => openEditMeeting(m)}
                                title="تعديل"
                              >
                                <Edit3 size={14} />
                              </button>
                              {m.status !== "CANCELLED" && (
                                <button
                                  className="btn btn-danger btn-sm"
                                  type="button"
                                  onClick={() => handleCancelMeeting(m.id)}
                                  title="إلغاء الاجتماع"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </>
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

      <Modal
        open={createOpen}
        title={editingMeeting ? "تعديل الاجتماع" : "إنشاء اجتماع جديد"}
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateMeeting}>
          <div className="field">
            <label>عنوان الاجتماع</label>
            <input className="input" value={mTitle} onChange={(e) => setMTitle(e.target.value)} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>النوع</label>
              <select className="select" value={mType} onChange={(e) => setMType(e.target.value)}>
                <option value="TEAM">اجتماع تيم</option>
                <option value="GENERAL">اجتماع عام (الاتحاد)</option>
                <option value="EXEC">اجتماع قيادات</option>
              </select>
            </div>
            {mType === "TEAM" && (
              <div className="field">
                <label>التيم</label>
                <select className="select" value={mTeam} onChange={(e) => setMTeam(e.target.value)} required>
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
              <label>التاريخ</label>
              <input type="date" className="input" value={mDate} onChange={(e) => setMDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>وقت البداية</label>
              <input type="time" className="input" value={mStart} onChange={(e) => setMStart(e.target.value)} required />
            </div>
            <div className="field">
              <label>الحالة</label>
              <select className="select" value={mStatus} onChange={(e) => setMStatus(e.target.value)}>
                <option value="PLANNED">مجدول</option>
                <option value="HELD">منعقد</option>
                <option value="CANCELLED">ملغي</option>
              </select>
            </div>
            <div className="field">
              <label>المكان / الرابط</label>
              <input className="input" value={mLoc} onChange={(e) => setMLoc(e.target.value)} />
            </div>
          </div>
          <button className="btn btn-primary" type="submit">
            حفظ الاجتماع
          </button>
        </form>
      </Modal>
    </div>
  );
};
