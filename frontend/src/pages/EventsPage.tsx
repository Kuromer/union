import React, { useEffect, useState } from "react";
import { CheckSquare, Edit3, Eye, PartyPopper, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal, ProgressBar, renderStatusBadge } from "../components/UI";

export const EventsPage: React.FC = () => {
  const { user, can } = useAuth();
  const [events, setEvents] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState("CTF");
  const [location, setLocation] = useState("");
  const [startDt, setStartDt] = useState("");
  const [endDt, setEndDt] = useState("");
  const [budget, setBudget] = useState("0");
  const [evStatus, setEvStatus] = useState("PLANNING");
  const [respTeams, setRespTeams] = useState<string[]>([]);

  const [overview, setOverview] = useState<any>(null);
  const [checklist, setChecklist] = useState<any[]>([]);
  const [logistics, setLogistics] = useState<any[]>([]);
  const [newClTitle, setNewClTitle] = useState("");
  const [newLogName, setNewLogName] = useState("");
  const [newLogQty, setNewLogQty] = useState("1");

  const load = async () => {
    setLoading(true);
    try {
      const [evRes, tmRes] = await Promise.all([apiRequest("/events/"), apiRequest("/teams/")]);
      setEvents(evRes.results || []);
      setTeams(tmRes.results || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreateModal = () => {
    setEditingEvent(null);
    setTitle("");
    setType("");
    setLocation("");
    setStartDt("");
    setEndDt("");
    setBudget("0");
    setEvStatus("PLANNING");
    setRespTeams([]);
    setCreateOpen(true);
  };

  const openEditModal = (ev: any) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setType(ev.type);
    setLocation(ev.location || "");
    setStartDt(ev.start_datetime ? new Date(ev.start_datetime).toISOString().slice(0, 16) : "");
    setEndDt(ev.end_datetime ? new Date(ev.end_datetime).toISOString().slice(0, 16) : "");
    setBudget(ev.budget_planned ?? "0");
    setEvStatus(ev.status);
    setRespTeams(ev.responsible_teams || []);
    setCreateOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const body = {
      title,
      type,
      location,
      start_datetime: new Date(startDt).toISOString(),
      end_datetime: new Date(endDt).toISOString(),
      budget_planned: budget,
      responsible_teams: respTeams,
      status: evStatus,
    };
    try {
      if (editingEvent) {
        await apiRequest(`/events/${editingEvent.id}/`, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await apiRequest("/events/", { method: "POST", body: JSON.stringify(body) });
      }
      setCreateOpen(false);
      setEditingEvent(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCancelEvent = async (evId: string) => {
    await apiRequest(`/events/${evId}/`, { method: "DELETE" });
    load();
  };

  const openOverview = async (eventId: string) => {
    try {
      const [ov, cl, lg] = await Promise.all([
        apiRequest(`/events/${eventId}/overview`),
        apiRequest(`/events/${eventId}/checklist`),
        apiRequest(`/events/${eventId}/logistics`),
      ]);
      setOverview(ov);
      setChecklist(cl || []);
      setLogistics(lg || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleChecklist = async (eventId: string, item: any) => {
    const updated = await apiRequest(`/events/${eventId}/checklist/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_done: !item.is_done }),
    });
    setChecklist((prev) => prev.map((c) => (c.id === item.id ? updated : c)));
  };

  const deleteChecklist = async (eventId: string, itemId: string) => {
    await apiRequest(`/events/${eventId}/checklist/${itemId}`, { method: "DELETE" });
    setChecklist((prev) => prev.filter((c) => c.id !== itemId));
  };

  const addChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !newClTitle.trim()) return;
    const item = await apiRequest(`/events/${overview.event.id}/checklist`, {
      method: "POST",
      body: JSON.stringify({ title: newClTitle, team: user?.team || overview.event.responsible_teams?.[0] }),
    });
    setChecklist((prev) => [...prev, item]);
    setNewClTitle("");
  };

  const addLogisticsItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !newLogName.trim()) return;
    const item = await apiRequest(`/events/${overview.event.id}/logistics`, {
      method: "POST",
      body: JSON.stringify({
        name: newLogName,
        quantity: Number(newLogQty) || 1,
        team: user?.team || overview.event.responsible_teams?.[0] || null,
      }),
    });
    setLogistics((prev) => [...prev, item]);
    setNewLogName("");
    setNewLogQty("1");
  };

  const updateLogisticsStatus = async (eventId: string, lgId: string, status: string) => {
    const updated = await apiRequest(`/events/${eventId}/logistics/${lgId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    setLogistics((prev) => prev.map((x) => (x.id === lgId ? updated : x)));
  };

  const deleteLogistics = async (eventId: string, lgId: string) => {
    await apiRequest(`/events/${eventId}/logistics/${lgId}`, { method: "DELETE" });
    setLogistics((prev) => prev.filter((x) => x.id !== lgId));
  };

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <PartyPopper size={20} color="var(--brand-cyan)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>الفعاليات والأنشطة</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              تنظيم الفعاليات وقوائم التجهيز والمتطلبات اللوجستية
            </span>
          </div>
        </div>
        {can("event.create") && (
          <button className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> فعالية جديدة
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div className="grid-3">
          {events.map((ev) => (
            <div key={ev.id} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>{ev.title}</h3>
                {renderStatusBadge(ev.status)}
              </div>
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                {ev.location || "بدون موقع محدد"} • {new Date(ev.start_datetime).toLocaleDateString("ar-EG")}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Badge tone="orchid">{ev.type}</Badge>
                {(ev.teams || []).map((t: any) => (
                  <Badge key={t.id} tone="cyan">{t.code}</Badge>
                ))}
              </div>
              {ev.budget_planned !== undefined && (
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--brand-blue)" }}>
                  الميزانية المخططة: {Number(ev.budget_planned).toLocaleString()} ج.م
                </div>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                <button className="btn btn-secondary btn-sm" onClick={() => openOverview(ev.id)} style={{ flex: 1 }}>
                  <Eye size={14} /> التفاصيل والتجهيزات
                </button>
                {can("event.edit") && (
                  <>
                    <button className="btn btn-ghost btn-sm" onClick={() => openEditModal(ev)} title="تعديل">
                      <Edit3 size={14} />
                    </button>
                    {ev.status !== "CANCELLED" && (
                      <button className="btn btn-danger btn-sm" onClick={() => handleCancelEvent(ev.id)} title="إلغاء الفعالية">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} title={editingEvent ? "تعديل الفعالية" : "إنشاء فعالية جديدة"} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleSave}>
          <div className="field">
            <label>اسم الفعالية</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>النوع</label>
              <input
                className="input"
                value={type}
                onChange={(e) => setType(e.target.value)}
                placeholder="اكتب نوع الفعالية (مثل: ورشة عمل، حفل، مسابقة...)"
                required
              />
            </div>
            <div className="field">
              <label>الحالة</label>
              <select className="select" value={evStatus} onChange={(e) => setEvStatus(e.target.value)}>
                <option value="DRAFT">مسودة</option>
                <option value="PLANNING">قيد التخطيط</option>
                <option value="CONFIRMED">مؤكدة</option>
                <option value="DONE">منتهية</option>
                <option value="CANCELLED">ملغاة</option>
              </select>
            </div>
            <div className="field">
              <label>الميزانية المخططة (ج.م)</label>
              <input type="number" className="input" value={budget} onChange={(e) => setBudget(e.target.value)} min="0" />
            </div>
            <div className="field">
              <label>المكان</label>
              <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div className="field">
              <label>البداية</label>
              <input type="datetime-local" className="input" value={startDt} onChange={(e) => setStartDt(e.target.value)} required />
            </div>
            <div className="field">
              <label>النهاية</label>
              <input type="datetime-local" className="input" value={endDt} onChange={(e) => setEndDt(e.target.value)} required />
            </div>
          </div>
          <div className="field">
            <label>التيمات المسؤولة</label>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {teams.map((t) => (
                <label key={t.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={respTeams.includes(t.id)}
                    onChange={(e) =>
                      setRespTeams((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)))
                    }
                  />
                  {t.code}
                </label>
              ))}
            </div>
          </div>
          <button className="btn btn-primary" type="submit">{editingEvent ? "حفظ التعديلات" : "إنشاء الفعالية"}</button>
        </form>
      </Modal>

      <Modal open={Boolean(overview)} title={overview?.event?.title || "ملخص الفعالية"} onClose={() => setOverview(null)}>
        {overview && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="grid-2">
              <div className="card" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>إنجاز المهام</div>
                <strong>{overview.tasks_progress.accepted}/{overview.tasks_progress.total} ({overview.tasks_progress.percentage}%)</strong>
                <ProgressBar value={overview.tasks_progress.percentage} color="#6a38bc" />
              </div>
              <div className="card" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>إنجاز Checklist</div>
                <strong>{overview.checklist_progress.done}/{overview.checklist_progress.total} ({overview.checklist_progress.percentage}%)</strong>
                <ProgressBar value={overview.checklist_progress.percentage} color="#0ca2d8" />
              </div>
            </div>

            {overview.budget && (
              <div className={`alert ${overview.budget.is_over_budget ? "alert-error" : "alert-info"}`}>
                الميزانية المخططة: {overview.budget.planned} ج.م | المصروف الفعلي: {overview.budget.actual_spent} ج.م | المتبقي: {overview.budget.remaining} ج.م
                {overview.budget.is_over_budget && " — تجاوز الميزانية!"}
              </div>
            )}

            <h4 style={{ margin: "4px 0" }}>
              <CheckSquare size={16} style={{ verticalAlign: "middle", marginLeft: 6 }} />
              بنود الـ Checklist
            </h4>
            {checklist.map((item) => (
              <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: "var(--bg-subtle)", borderRadius: 8 }}>
                <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                  {can("event.items.manage") && (
                    <input type="checkbox" checked={item.is_done} onChange={() => toggleChecklist(overview.event.id, item)} />
                  )}
                  <span style={{ textDecoration: item.is_done ? "line-through" : "none" }}>{item.title}</span>
                </label>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <Badge tone="cyan">{item.team_code}</Badge>
                  {can("event.items.manage") && overview.event.status !== "CANCELLED" && (
                    <button className="btn btn-ghost btn-sm" onClick={() => deleteChecklist(overview.event.id, item.id)}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {can("event.items.manage") && overview.event.status !== "CANCELLED" && (
              <form onSubmit={addChecklistItem} style={{ display: "flex", gap: 8 }}>
                <input className="input" placeholder="إضافة بند checklist..." value={newClTitle} onChange={(e) => setNewClTitle(e.target.value)} />
                <button className="btn btn-primary btn-sm" type="submit">إضافة</button>
              </form>
            )}

            <h4 style={{ margin: "4px 0" }}>التجهيزات ({logistics.length})</h4>
            {logistics.map((lg) => (
              <div key={lg.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "6px 10px", border: "1px solid var(--border-color)", borderRadius: 8 }}>
                <span>{lg.name} (×{lg.quantity})</span>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {can("event.items.manage") && overview.event.status !== "CANCELLED" ? (
                    <>
                      <select
                        className="select"
                        style={{ width: 130, padding: "4px 8px" }}
                        value={lg.status}
                        onChange={(e) => updateLogisticsStatus(overview.event.id, lg.id, e.target.value)}
                      >
                        <option value="NEEDED">مطلوب</option>
                        <option value="ORDERED">تم الطلب</option>
                        <option value="READY">جاهز</option>
                        <option value="RETURNED">تم الإرجاع</option>
                      </select>
                      <button className="btn btn-ghost btn-sm" onClick={() => deleteLogistics(overview.event.id, lg.id)}>
                        <Trash2 size={13} />
                      </button>
                    </>
                  ) : (
                    renderStatusBadge(lg.status)
                  )}
                </div>
              </div>
            ))}
            {can("event.items.manage") && overview.event.status !== "CANCELLED" && (
              <form onSubmit={addLogisticsItem} style={{ display: "flex", gap: 8 }}>
                <input className="input" placeholder="اسم التجهيز..." value={newLogName} onChange={(e) => setNewLogName(e.target.value)} />
                <input type="number" className="input" style={{ width: 90 }} min="1" value={newLogQty} onChange={(e) => setNewLogQty(e.target.value)} />
                <button className="btn btn-secondary btn-sm" type="submit">إضافة</button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
