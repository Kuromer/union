import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  Lock,
  MapPin,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { apiRequest, downloadProtected, getTokens } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal, StatCard, renderStatusBadge } from "../components/UI";

const MEETING_TYPE_LABELS: Record<string, string> = {
  TEAM: "اجتماع تيم",
  GENERAL: "اجتماع عام للاتحاد",
  EXEC: "اجتماع قيادات",
};

export const MeetingDetailPage: React.FC = () => {
  const { meetingId } = useParams<{ meetingId: string }>();
  const navigate = useNavigate();
  const { user, can } = useAuth();

  const [meeting, setMeeting] = useState<any>(null);
  const [minutes, setMinutes] = useState<any>(null);
  const [canViewAttendance, setCanViewAttendance] = useState(false);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [teams, setTeams] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attFilter, setAttFilter] = useState<"ALL" | "PRESENT" | "ABSENT_EXCUSED" | "ABSENT_UNEXCUSED">("ALL");

  // Edit meeting modal
  const [editOpen, setEditOpen] = useState(false);
  const [mTitle, setMTitle] = useState("");
  const [mType, setMType] = useState("TEAM");
  const [mTeam, setMTeam] = useState("");
  const [mDate, setMDate] = useState("");
  const [mStart, setMStart] = useState("18:00");
  const [mLoc, setMLoc] = useState("");
  const [mStatus, setMStatus] = useState("PLANNED");

  // Minutes editing & file upload/preview
  const [minutesOpen, setMinutesOpen] = useState(false);
  const [agendaText, setAgendaText] = useState("");
  const [discussion, setDiscussion] = useState("");
  const [decisionsText, setDecisionsText] = useState("");
  const [editReason, setEditReason] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>("");

  // Bulk attendance modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState<Record<string, { status: string; excuse_reason: string }>>({});

  // Single record edit modal
  const [editingRecord, setEditingRecord] = useState<any>(null);
  const [recStatus, setRecStatus] = useState("PRESENT");
  const [recExcuse, setRecExcuse] = useState("");

  const canViewUploadedMinutesFile = ["PRESIDENT", "VICE_PRESIDENT", "HEAD_HR", "HR_MONITOR"].includes(
    user?.role || ""
  );

  const load = async () => {
    if (!meetingId) return;
    setLoading(true);
    setError("");
    try {
      const reqs: Promise<any>[] = [apiRequest(`/meetings/${meetingId}/details`), apiRequest("/teams/")];
      if (can("user.view")) reqs.push(apiRequest("/users/"));
      const res = await Promise.all(reqs);

      const details = res[0];
      setMeeting(details.meeting);
      setMinutes(details.minutes);
      setCanViewAttendance(Boolean(details.can_view_attendance));
      setAttendance(details.attendance || []);
      setSummary(details.attendance_summary || null);
      setTeams(res[1].results || []);
      if (can("user.view") && res[2]) setUsers(res[2].results || []);
    } catch (err: any) {
      setError(err.message || "تعذر تحميل بيانات الاجتماع.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [meetingId]);

  const filteredAttendance = useMemo(() => {
    if (attFilter === "ALL") return attendance;
    return attendance.filter((r) => r.status === attFilter);
  }, [attendance, attFilter]);

  const openEditMeeting = () => {
    if (!meeting) return;
    setMTitle(meeting.title || "");
    setMType(meeting.type || "TEAM");
    setMTeam(meeting.team || "");
    setMDate(meeting.date || "");
    setMStart((meeting.start_time || "18:00").slice(0, 5));
    setMLoc(meeting.location || "");
    setMStatus(meeting.status || "PLANNED");
    setEditOpen(true);
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingId) return;
    setError("");
    try {
      await apiRequest(`/meetings/${meetingId}/`, {
        method: "PATCH",
        body: JSON.stringify({
          title: mTitle,
          type: mType,
          team: mType === "TEAM" ? mTeam || null : null,
          date: mDate,
          start_time: `${mStart}:00`,
          location: mLoc,
          status: mStatus,
        }),
      });
      setEditOpen(false);
      setNotice("تم تحديث بيانات الاجتماع.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCancelMeeting = async () => {
    if (!meetingId) return;
    setError("");
    try {
      await apiRequest(`/meetings/${meetingId}/`, { method: "DELETE" });
      setNotice("تم إلغاء الاجتماع.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openMinutesEditor = () => {
    setAgendaText((minutes?.agenda || []).join("\n"));
    setDiscussion(minutes?.discussion || "");
    setDecisionsText((minutes?.decisions || []).join("\n"));
    setEditReason("");
    setMinutesOpen(true);
  };

  const handleSaveMinutes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingId) return;
    setError("");
    try {
      await apiRequest(`/meetings/${meetingId}/minutes`, {
        method: "PUT",
        body: JSON.stringify({
          agenda: agendaText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          discussion,
          decisions: decisionsText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          ...(minutes?.status === "FINAL" && editReason ? { reason: editReason } : {}),
        }),
      });
      setMinutesOpen(false);
      setNotice("تم حفظ محضر الاجتماع.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleFinalizeMinutes = async () => {
    if (!meetingId) return;
    setError("");
    try {
      await apiRequest(`/meetings/${meetingId}/minutes/finalize`, { method: "POST" });
      setNotice("تم اعتماد محضر الاجتماع بنجاح.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUploadMinutesFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !meetingId) return;
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      await apiRequest(`/meetings/${meetingId}/minutes/upload`, {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      setUploadFile(null);
      setNotice("تم رفع ملف المحضر بنجاح.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePreviewMinutesFile = async () => {
    if (!meetingId) return;
    setError("");
    try {
      const { access } = getTokens();
      const resp = await fetch(`/api/v1/meetings/${meetingId}/minutes/file`, {
        headers: access ? { Authorization: `Bearer ${access}` } : {},
      });
      if (!resp.ok) throw new Error("غير مصرح بعرض الملف أو الملف غير موجود.");
      const blob = await resp.blob();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewMime(blob.type);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openBulkAttendance = () => {
    if (!meeting) return;
    const existingByUser: Record<string, any> = {};
    for (const r of attendance) {
      existingByUser[r.user] = r;
    }
    const candidates = meeting.invited_details?.length
      ? meeting.invited_details
      : users.filter((u) => !meeting.team || u.team === meeting.team);

    const initial: Record<string, { status: string; excuse_reason: string }> = {};
    for (const u of candidates) {
      const prev = existingByUser[u.id];
      initial[u.id] = {
        status: prev?.status || "PRESENT",
        excuse_reason: prev?.excuse_reason || "",
      };
    }
    setBulkRows(initial);
    setBulkOpen(true);
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingId) return;
    setError("");
    try {
      await apiRequest(`/meetings/${meetingId}/attendance/bulk`, {
        method: "POST",
        body: JSON.stringify({
          records: Object.entries(bulkRows).map(([userId, val]) => ({
            user: userId,
            status: val.status,
            excuse_reason: val.status === "ABSENT_EXCUSED" ? val.excuse_reason : "",
          })),
        }),
      });
      setBulkOpen(false);
      setNotice("تم حفظ سجلات الحضور.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openEditRecord = (rec: any) => {
    setEditingRecord(rec);
    setRecStatus(rec.status);
    setRecExcuse(rec.excuse_reason || "");
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setError("");
    try {
      await apiRequest(`/attendance/${editingRecord.id}/`, {
        method: "PATCH",
        body: JSON.stringify({
          status: recStatus,
          excuse_reason: recStatus === "ABSENT_EXCUSED" ? recExcuse : "",
        }),
      });
      setEditingRecord(null);
      setNotice("تم تعديل سجل الحضور.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) return <LoadingBox />;
  if (!meeting) {
    return (
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="alert alert-error">{error || "الاجتماع غير موجود."}</div>
        <div>
          <button className="btn btn-secondary" onClick={() => navigate("/meetings")} type="button">
            <ArrowRight size={16} /> العودة للاجتماعات
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {/* Header card */}
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => navigate("/meetings")}
                type="button"
              >
                <ArrowRight size={15} /> كل الاجتماعات
              </button>
              <Badge tone="cyan">{MEETING_TYPE_LABELS[meeting.type] || meeting.type}</Badge>
              {meeting.team_name && meeting.team ? (
                <Link to={`/teams/${meeting.team}`} style={{ textDecoration: "none" }}>
                  <Badge tone="violet">{meeting.team_name}</Badge>
                </Link>
              ) : (
                <Badge tone="orchid">الاتحاد بالكامل</Badge>
              )}
              {renderStatusBadge(meeting.status)}
              {meeting.has_minutes && renderStatusBadge(meeting.minutes_status)}
            </div>
            <h2 style={{ margin: 0, fontSize: 22 }}>{meeting.title}</h2>
            <div
              style={{
                display: "flex",
                gap: 16,
                flexWrap: "wrap",
                fontSize: 13,
                color: "var(--text-muted)",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Calendar size={14} /> {meeting.date}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Clock size={14} /> {(meeting.start_time || "").slice(0, 5)}
                {meeting.end_time ? ` - ${meeting.end_time.slice(0, 5)}` : ""}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <MapPin size={14} /> {meeting.location || "غير محدد"}
              </span>
              {meeting.created_by_name && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Users size={14} /> المنظم: {meeting.created_by_name}
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => downloadProtected(`/meetings/${meeting.id}/minutes/pdf`, `meeting-${meeting.id}.pdf`)}
              type="button"
            >
              <Download size={14} /> تصدير PDF
            </button>
            {can("attendance.record") && (
              <button className="btn btn-primary btn-sm" onClick={openBulkAttendance} type="button">
                <UserCheck size={14} /> رصد الحضور الجماعي
              </button>
            )}
            {can("meeting.create") && meeting.status !== "CANCELLED" && (
              <>
                <button className="btn btn-secondary btn-sm" onClick={openEditMeeting} type="button">
                  <Edit3 size={14} /> تعديل الاجتماع
                </button>
                <button className="btn btn-danger btn-sm" onClick={handleCancelMeeting} type="button">
                  <Trash2 size={14} /> إلغاء الاجتماع
                </button>
              </>
            )}
          </div>
        </div>

        {/* Invited members badges */}
        {meeting.invited_details?.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border-color)" }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
              المدعوون للاجتماع ({meeting.invited_details.length}):
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {meeting.invited_details.map((inv: any) => (
                <Badge key={inv.id} tone="blue">
                  {inv.full_name}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Attendance summary + details */}
      {canViewAttendance && summary && (
        <>
          <div className="grid-stats">
            <StatCard
              label="إجمالي المرصود"
              value={summary.recorded_count}
              sub={`المدعوون: ${summary.total_invited || summary.recorded_count}`}
              accent="var(--brand-violet)"
              icon={<Users size={20} />}
              rate={summary.attendance_rate}
            />
            <StatCard
              label="الحضور"
              value={summary.present}
              sub={`نسبة الحضور ${summary.attendance_rate}%`}
              accent="var(--brand-cyan)"
              icon={<UserCheck size={20} />}
            />
            <StatCard
              label="غياب بعذر"
              value={summary.absent_excused}
              sub="مسجل مع سبب العذر"
              accent="var(--brand-amber)"
              icon={<Clock size={20} />}
            />
            <StatCard
              label="غياب بدون عذر"
              value={summary.absent_unexcused}
              sub="يتطلب متابعة HR"
              accent="var(--brand-orange)"
              icon={<UserX size={20} />}
            />
          </div>

          <div className="card">
            <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
              <div>
                <h3 className="card-title">الحضور والغياب والأعذار</h3>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  تفاصيل كل عضو مسجل في هذا الاجتماع، حالة حضوره، وسبب الغياب إن وجد
                </span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    ["ALL", `الكل (${attendance.length})`],
                    ["PRESENT", `حاضر (${summary.present})`],
                    ["ABSENT_EXCUSED", `بعذر (${summary.absent_excused})`],
                    ["ABSENT_UNEXCUSED", `بدون عذر (${summary.absent_unexcused})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn btn-sm ${attFilter === key ? "btn-primary" : "btn-ghost"}`}
                    onClick={() => setAttFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredAttendance.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)" }}>
                لا توجد سجلات مطابقة لهذا التصنيف حتى الآن.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>العضو</th>
                      <th>الحالة</th>
                      <th>سبب العذر / التفاصيل</th>
                      <th>سُجّل بواسطة</th>
                      <th>تاريخ الرصد</th>
                      {can("attendance.record") && <th>تعديل</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAttendance.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.user_name}</strong>
                          {r.user_team_code && (
                            <span style={{ fontSize: 11, color: "var(--text-muted)", marginRight: 6 }}>
                              ({r.user_team_code})
                            </span>
                          )}
                        </td>
                        <td>{renderStatusBadge(r.status)}</td>
                        <td style={{ maxWidth: 320 }}>
                          {r.excuse_reason ? (
                            <span style={{ color: "var(--brand-amber)", fontWeight: 500 }}>{r.excuse_reason}</span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>—</span>
                          )}
                        </td>
                        <td>{r.recorded_by_name || "—"}</td>
                        <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {r.recorded_at ? new Date(r.recorded_at).toLocaleString("ar-EG") : "—"}
                        </td>
                        {can("attendance.record") && (
                          <td>
                            <button
                              className="btn btn-ghost btn-sm"
                              type="button"
                              onClick={() => openEditRecord(r)}
                            >
                              <Edit3 size={14} /> تعديل
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Minutes & Uploaded File */}
      <div className="grid-2">
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="card-title">محضر الاجتماع المكتوب</h3>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {minutes?.written_by_name ? `حرره: ${minutes.written_by_name}` : "لم يتم تحرير محضر نصي بعد"}
              </span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {minutes && renderStatusBadge(minutes.status)}
              {can("meeting.minutes") && (
                <button className="btn btn-secondary btn-sm" onClick={openMinutesEditor} type="button">
                  <Edit3 size={14} /> {minutes ? "تعديل المحضر" : "كتابة المحضر"}
                </button>
              )}
              {can("meeting.minutes") && minutes && minutes.status !== "FINAL" && (
                <button className="btn btn-primary btn-sm" onClick={handleFinalizeMinutes} type="button">
                  <CheckCircle2 size={14} /> اعتماد المحضر
                </button>
              )}
            </div>
          </div>

          {!minutes ? (
            <div style={{ padding: 16, color: "var(--text-muted)", fontSize: 13 }}>
              لا يوجد محضر مكتوب مسجل لهذا الاجتماع حتى الآن.
            </div>
          ) : (
            <>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>جدول الأعمال</div>
                {minutes.agenda?.length ? (
                  <ul style={{ margin: 0, paddingRight: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                    {minutes.agenda.map((item: string, idx: number) => (
                      <li key={idx} style={{ fontSize: 13 }}>
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>لا توجد بنود.</span>
                )}
              </div>

              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>ملخص المناقشات</div>
                <div
                  style={{
                    background: "var(--bg-subtle)",
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 13,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {minutes.discussion || "لا يوجد نص مسجل."}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>القرارات المتخذة</div>
                {minutes.decisions?.length ? (
                  <ul style={{ margin: 0, paddingRight: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                    {minutes.decisions.map((item: string, idx: number) => (
                      <li key={idx} style={{ fontSize: 13 }}>
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>لا توجد قرارات مسجلة.</span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="card-title">ملف المحضر المرفوع (PDF / صورة)</h3>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                متاح للعرض والتحميل لرئيس الاتحاد والنائب وهيد الـ HR ومراقب الـ HR
              </span>
            </div>
            <FileText size={18} color="var(--brand-violet)" />
          </div>

          {canViewUploadedMinutesFile ? (
            minutes?.has_file ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="alert alert-info" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <span>الملف الحالي: <strong>{minutes.file_name || "ملف المحضر"}</strong></span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handlePreviewMinutesFile}
                    >
                      <Eye size={14} /> عرض في المنصة
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        downloadProtected(
                          `/meetings/${meeting.id}/minutes/file?download=1`,
                          minutes.file_name || "minutes"
                        )
                      }
                    >
                      <Download size={14} /> تحميل
                    </button>
                  </div>
                </div>

                {previewUrl && (
                  <div
                    style={{
                      border: "1px solid var(--border-color)",
                      borderRadius: 10,
                      overflow: "hidden",
                      background: "var(--bg-subtle)",
                    }}
                  >
                    {previewMime.startsWith("image/") ? (
                      <img src={previewUrl} alt="محضر الاجتماع" style={{ maxWidth: "100%", display: "block" }} />
                    ) : (
                      <iframe
                        src={previewUrl}
                        title="معاينة المحضر"
                        style={{ width: "100%", height: 380, border: "none" }}
                      />
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
                لم يتم رفع ملف محضر مرفق لهذا الاجتماع بعد.
              </div>
            )
          ) : (
            <div className="alert alert-info" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Lock size={15} />
              <span>ملف المحضر المرفوع مقتصر على رئيس الاتحاد ونائبه وفريق الـ HR.</span>
            </div>
          )}

          {can("meeting.minutes") && (
            <form
              onSubmit={handleUploadMinutesFile}
              style={{
                marginTop: "auto",
                paddingTop: 12,
                borderTop: "1px solid var(--border-color)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <label style={{ fontSize: 13, fontWeight: 700 }}>رفع أو استبدال ملف المحضر</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="file"
                  className="input"
                  style={{ flex: 1, minWidth: 200 }}
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                />
                <button className="btn btn-primary btn-sm" type="submit" disabled={!uploadFile}>
                  <Upload size={14} /> رفع الملف
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Edit Meeting Modal */}
      <Modal open={editOpen} title="تعديل بيانات الاجتماع" onClose={() => setEditOpen(false)}>
        <form onSubmit={handleSaveMeeting} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <input className="input" value={mTitle} onChange={(e) => setMTitle(e.target.value)} required placeholder="عنوان الاجتماع" />
          <select className="select" value={mType} onChange={(e) => setMType(e.target.value)}>
            <option value="TEAM">اجتماع تيم</option>
            <option value="GENERAL">اجتماع عام (الاتحاد)</option>
            <option value="EXEC">اجتماع قيادات</option>
          </select>
          {mType === "TEAM" && (
            <select className="select" value={mTeam} onChange={(e) => setMTeam(e.target.value)} required>
              <option value="">اختر التيم</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} - {t.name}
                </option>
              ))}
            </select>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input className="input" type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} required />
            <input className="input" type="time" value={mStart} onChange={(e) => setMStart(e.target.value)} required />
          </div>
          <input className="input" value={mLoc} onChange={(e) => setMLoc(e.target.value)} placeholder="المكان أو رابط الاجتماع" />
          <select className="select" value={mStatus} onChange={(e) => setMStatus(e.target.value)}>
            <option value="PLANNED">مجدول</option>
            <option value="HELD">منعقد</option>
            <option value="CANCELLED">ملغي</option>
          </select>
          <button className="btn btn-primary" type="submit">حفظ التعديلات</button>
        </form>
      </Modal>

      {/* Edit Written Minutes Modal */}
      <Modal open={minutesOpen} title="تحرير محضر الاجتماع" onClose={() => setMinutesOpen(false)}>
        <form onSubmit={handleSaveMinutes} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ fontSize: 13, fontWeight: 700 }}>جدول الأعمال (بند في كل سطر)</label>
          <textarea
            className="textarea"
            value={agendaText}
            onChange={(e) => setAgendaText(e.target.value)}
            placeholder="مثال: متابعة المهام الأسبوعية"
          />
          <label style={{ fontSize: 13, fontWeight: 700 }}>المناقشات</label>
          <textarea
            className="textarea"
            value={discussion}
            onChange={(e) => setDiscussion(e.target.value)}
            placeholder="ملخص النقاش داخل الاجتماع"
          />
          <label style={{ fontSize: 13, fontWeight: 700 }}>القرارات (قرار في كل سطر)</label>
          <textarea
            className="textarea"
            value={decisionsText}
            onChange={(e) => setDecisionsText(e.target.value)}
            placeholder="القرارات المتفق عليها"
          />
          {minutes?.status === "FINAL" && (
            <>
              <label style={{ fontSize: 13, fontWeight: 700 }}>سبب تعديل المحضر المعتمد</label>
              <input
                className="input"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                required
                placeholder="اذكر سبب التعديل بعد الاعتماد"
              />
            </>
          )}
          <button className="btn btn-primary" type="submit">حفظ المحضر</button>
        </form>
      </Modal>

      {/* Bulk Attendance Modal */}
      <Modal open={bulkOpen} title={`رصد الحضور — ${meeting.title}`} onClose={() => setBulkOpen(false)}>
        <form onSubmit={handleBulkSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {Object.keys(bulkRows).length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
              لا يوجد مدعوون أو أعضاء متاحون للرصد في هذا الاجتماع.
            </div>
          ) : (
            Object.entries(bulkRows).map(([userId, val]) => {
              const member =
                meeting.invited_details?.find((u: any) => u.id === userId) || users.find((u) => u.id === userId);
              return (
                <div
                  key={userId}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1.2fr 1fr 1.2fr",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <strong style={{ fontSize: 13 }}>{member?.full_name || userId}</strong>
                  <select
                    className="select"
                    value={val.status}
                    onChange={(e) =>
                      setBulkRows((prev) => ({ ...prev, [userId]: { ...val, status: e.target.value } }))
                    }
                  >
                    <option value="PRESENT">حاضر</option>
                    <option value="ABSENT_EXCUSED">غياب بعذر</option>
                    <option value="ABSENT_UNEXCUSED">غياب بدون عذر</option>
                  </select>
                  <input
                    className="input"
                    placeholder="سبب العذر (إن وجد)"
                    disabled={val.status !== "ABSENT_EXCUSED"}
                    value={val.excuse_reason}
                    onChange={(e) =>
                      setBulkRows((prev) => ({
                        ...prev,
                        [userId]: { ...val, excuse_reason: e.target.value },
                      }))
                    }
                  />
                </div>
              );
            })
          )}
          <button className="btn btn-primary" type="submit" disabled={Object.keys(bulkRows).length === 0}>
            حفظ سجلات الحضور
          </button>
        </form>
      </Modal>

      {/* Single Attendance Record Edit Modal */}
      <Modal
        open={Boolean(editingRecord)}
        title={`تعديل حضور — ${editingRecord?.user_name || ""}`}
        onClose={() => setEditingRecord(null)}
      >
        <form onSubmit={handleSaveRecord} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <select className="select" value={recStatus} onChange={(e) => setRecStatus(e.target.value)}>
            <option value="PRESENT">حاضر</option>
            <option value="ABSENT_EXCUSED">غياب بعذر</option>
            <option value="ABSENT_UNEXCUSED">غياب بدون عذر</option>
          </select>
          <input
            className="input"
            placeholder="سبب العذر (عند اختيار غياب بعذر)"
            disabled={recStatus !== "ABSENT_EXCUSED"}
            value={recExcuse}
            onChange={(e) => setRecExcuse(e.target.value)}
          />
          <button className="btn btn-primary" type="submit">حفظ التعديل</button>
        </form>
      </Modal>
    </div>
  );
};
