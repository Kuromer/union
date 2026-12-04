import React, { useEffect, useState } from "react";
import { Edit3, Eye, Megaphone, Pin, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal } from "../components/UI";

export const AnnouncementsPage: React.FC = () => {
  const { can } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState("ALL");
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [priority, setPriority] = useState("NORMAL");
  const [isPinned, setIsPinned] = useState(false);

  const [readersInfo, setReadersInfo] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [aRes, tRes] = await Promise.all([apiRequest("/announcements/"), apiRequest("/teams/")]);
      setItems(aRes.results || []);
      setTeams(tRes.results || []);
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
    setEditingAnn(null);
    setTitle("");
    setBody("");
    setScope("ALL");
    setSelectedTeams([]);
    setPriority("NORMAL");
    setIsPinned(false);
    setCreateOpen(true);
  };

  const openEditModal = (a: any) => {
    setEditingAnn(a);
    setTitle(a.title);
    setBody(a.body);
    setScope(a.scope);
    setSelectedTeams(a.teams || []);
    setPriority(a.priority);
    setIsPinned(a.is_pinned);
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title,
      body,
      scope,
      teams: scope === "TEAMS" ? selectedTeams : [],
      priority,
      is_pinned: isPinned,
    };
    try {
      if (editingAnn) {
        await apiRequest(`/announcements/${editingAnn.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await apiRequest("/announcements/", { method: "POST", body: JSON.stringify(payload) });
      }
      setCreateOpen(false);
      setEditingAnn(null);
      setTitle("");
      setBody("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/announcements/${id}/`, { method: "DELETE" });
    load();
  };

  const markRead = async (id: string) => {
    await apiRequest(`/announcements/${id}/read/`, { method: "POST" });
    setItems((prev) => prev.map((a) => (a.id === id ? { ...a, is_read: true } : a)));
  };

  const openReaders = async (id: string) => {
    const info = await apiRequest(`/announcements/${id}/readers/`);
    setReadersInfo(info);
  };

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <Megaphone size={20} color="var(--brand-amber)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>الإعلانات الرسمية</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>التعاميم العامة والموجهة للتيمات</span>
          </div>
        </div>
        {can("announcement.create") && (
          <button className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> إعلان جديد
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {items.map((a) => (
            <div
              key={a.id}
              className="card"
              style={{
                borderRight: a.priority === "IMPORTANT" ? "5px solid var(--brand-orange)" : "5px solid var(--brand-violet)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {a.is_pinned && <Pin size={16} color="var(--brand-violet)" />}
                    <h3 style={{ margin: 0, fontSize: 17 }}>{a.title}</h3>
                    {a.priority === "IMPORTANT" && <Badge tone="orange">مهم</Badge>}
                    {a.scope === "ALL" ? (
                      <Badge tone="cyan">عام للاتحاد</Badge>
                    ) : (
                      (a.team_details || []).map((t: any) => <Badge key={t.id} tone="orchid">{t.code}</Badge>)
                    )}
                  </div>
                  <p style={{ margin: "10px 0", lineHeight: 1.7 }}>{a.body}</p>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    بواسطة {a.created_by_name} • {new Date(a.created_at).toLocaleString("ar-EG")}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Badge tone="cyan">تمت المشاهدة</Badge>
                  {can("announcement.create") && (
                    <>
                      <button className="btn btn-secondary btn-sm" onClick={() => openReaders(a.id)}>
                        <Eye size={14} /> القراء
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => openEditModal(a)} title="تعديل">
                        <Edit3 size={14} />
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDelete(a.id)} title="حذف">
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} title={editingAnn ? "تعديل الإعلان" : "نشر إعلان جديد"} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate}>
          <div className="field">
            <label>العنوان</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label>نص الإعلان</label>
            <textarea className="textarea" rows={4} value={body} onChange={(e) => setBody(e.target.value)} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>النطاق</label>
              <select className="select" value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="ALL">الاتحاد كله</option>
                <option value="TEAMS">تيمات محددة</option>
              </select>
            </div>
            <div className="field">
              <label>الأهمية</label>
              <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="NORMAL">عادي</option>
                <option value="IMPORTANT">مهم</option>
              </select>
            </div>
          </div>
          {scope === "TEAMS" && (
            <div className="field">
              <label>اختر التيمات</label>
              <div style={{ display: "flex", gap: 12 }}>
                {teams.map((t) => (
                  <label key={t.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      type="checkbox"
                      checked={selectedTeams.includes(t.id)}
                      onChange={(e) =>
                        setSelectedTeams((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)))
                      }
                    />
                    {t.code}
                  </label>
                ))}
              </div>
            </div>
          )}
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14 }}>
            <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} />
            <span>تثبيت الإعلان في الأعلى</span>
          </label>
          <button className="btn btn-primary" type="submit">نشر الإعلان</button>
        </form>
      </Modal>

      <Modal open={Boolean(readersInfo)} title="إحصائيات القراءة" onClose={() => setReadersInfo(null)}>
        {readersInfo && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 10 }}>
              <Badge tone="cyan">قرأوا: {readersInfo.read_count}</Badge>
              <Badge tone="amber">لم يقرأوا بعد: {readersInfo.unread_count}</Badge>
            </div>
            <div>
              <strong>قرأ الإعلان:</strong>
              <ul>
                {readersInfo.read.map((u: any) => (
                  <li key={u.id}>{u.full_name} ({u.team_code || u.role})</li>
                ))}
              </ul>
            </div>
            <div>
              <strong>لم يقرأ بعد:</strong>
              <ul>
                {readersInfo.unread.map((u: any) => (
                  <li key={u.id}>{u.full_name} ({u.team_code || u.role})</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
