import React, { useEffect, useState } from "react";
import { Briefcase, Download, Edit3, FileLock2, Globe, Plus, Trash2, Upload } from "lucide-react";
import { apiRequest, downloadProtected } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal, renderStatusBadge } from "../components/UI";

export const PartnershipsPage: React.FC = () => {
  const { user, can } = useAuth();
  const isPresident = user?.role === "PRESIDENT";
  const [partners, setPartners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<any>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [website, setWebsite] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");

  const [selectedPartner, setSelectedPartner] = useState<any>(null);
  const [contractFiles, setContractFiles] = useState<any[]>([]);
  const [fileTitle, setFileTitle] = useState("");
  const [fileObj, setFileObj] = useState<File | null>(null);
  const [modalContractTitle, setModalContractTitle] = useState("");
  const [modalContractFile, setModalContractFile] = useState<File | null>(null);
  const [editContracts, setEditContracts] = useState<any[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/partners/");
      setPartners(res.results || []);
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
    setEditingPartner(null);
    setName("");
    setDesc("");
    setWebsite("");
    setStartDate("");
    setEndDate("");
    setContact("");
    setPhone("");
    setEmail("");
    setNotes("");
    setModalContractTitle("");
    setModalContractFile(null);
    setEditContracts([]);
    setCreateOpen(true);
  };

  const openEditModal = async (p: any) => {
    setEditingPartner(p);
    setName(p.name);
    setDesc(p.description || "");
    setWebsite(p.website || "");
    setStartDate(p.start_date);
    setEndDate(p.end_date);
    setContact(p.contact_person || "");
    setPhone(p.phone || "");
    setEmail(p.email || "");
    setNotes(p.agreement_notes || "");
    setModalContractTitle("");
    setModalContractFile(null);
    setCreateOpen(true);
    if (isPresident) {
      try {
        const files = await apiRequest(`/partners/${p.id}/contract-files`);
        setEditContracts(files || []);
      } catch {
        setEditContracts([]);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const payload = {
      name,
      description: desc,
      website,
      start_date: startDate,
      end_date: endDate,
      contact_person: contact,
      phone,
      email,
      agreement_notes: notes,
    };
    try {
      let partnerId = editingPartner?.id;
      if (editingPartner) {
        await apiRequest(`/partners/${editingPartner.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        const created = await apiRequest("/partners/", { method: "POST", body: JSON.stringify(payload) });
        partnerId = created.id;
      }
      if (partnerId && modalContractFile) {
        const fd = new FormData();
        fd.append("title", modalContractTitle.trim() || `عقد ${name}`);
        fd.append("file", modalContractFile);
        await apiRequest(`/partners/${partnerId}/contract-files`, {
          method: "POST",
          body: fd,
          isFormData: true,
        });
      }
      setCreateOpen(false);
      setEditingPartner(null);
      setModalContractFile(null);
      setModalContractTitle("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteEditContract = async (fileId: string) => {
    if (!editingPartner) return;
    await apiRequest(`/partners/${editingPartner.id}/contract-files/${fileId}`, { method: "DELETE" });
    const files = await apiRequest(`/partners/${editingPartner.id}/contract-files`);
    setEditContracts(files || []);
  };

  const handleArchivePartner = async (id: string) => {
    await apiRequest(`/partners/${id}/archive/`, { method: "POST" });
    load();
  };

  const openVault = async (partner: any) => {
    setSelectedPartner(partner);
    if (isPresident) {
      const files = await apiRequest(`/partners/${partner.id}/contract-files`);
      setContractFiles(files || []);
    }
  };

  const uploadContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileObj || !selectedPartner) return;
    const fd = new FormData();
    fd.append("title", fileTitle);
    fd.append("file", fileObj);
    await apiRequest(`/partners/${selectedPartner.id}/contract-files`, {
      method: "POST",
      body: fd,
      isFormData: true,
    });
    setFileTitle("");
    setFileObj(null);
    openVault(selectedPartner);
  };

  const deleteContract = async (fileId: string) => {
    if (!selectedPartner) return;
    await apiRequest(`/partners/${selectedPartner.id}/contract-files/${fileId}`, { method: "DELETE" });
    openVault(selectedPartner);
  };

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <Briefcase size={20} color="var(--brand-orchid)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>الشراكات والرعاة</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              إدارة الشراكات والرعاة وحالة العقود والاتفاقيات
            </span>
          </div>
        </div>
        {can("partner.edit") && (
          <button className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> شريك جديد
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div className="grid-3">
          {partners.map((p) => (
            <div key={p.id} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>{p.name}</h3>
                <div style={{ display: "flex", gap: 6 }}>
                  {renderStatusBadge(p.status)}
                  {p.is_archived && <Badge tone="orange">مؤرشف</Badge>}
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>{p.description || "-"}</p>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                المدة: {p.start_date} ← {p.end_date}
              </div>
              {p.website && (
                <a href={p.website} target="_blank" rel="noreferrer" style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Globe size={14} /> الموقع الإلكتروني
                </a>
              )}
              {isPresident && (
                <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                  <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={() => openVault(p)}>
                    <FileLock2 size={14} /> العقود
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => openEditModal(p)} title="تعديل">
                    <Edit3 size={14} />
                  </button>
                  {!p.is_archived && (
                    <button className="btn btn-danger btn-sm" onClick={() => handleArchivePartner(p.id)} title="أرشفة">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} title={editingPartner ? "تعديل بيانات الشريك" : "إضافة شريك جديد"} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleSave}>
          <div className="field">
            <label>اسم الشركة / الشريك</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field">
            <label>الوصف</label>
            <textarea className="textarea" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>تاريخ البداية</label>
              <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>تاريخ النهاية</label>
              <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            </div>
          </div>
          <div className="field">
            <label>الموقع الإلكتروني</label>
            <input type="url" className="input" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          <div className="grid-3">
            <div className="field">
              <label>مسؤول التواصل</label>
              <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
            </div>
            <div className="field">
              <label>الهاتف</label>
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="field">
              <label>البريد</label>
              <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>ملخص الاتفاق (سري للرئيس)</label>
            <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {editingPartner && (
            <div className="field" style={{ background: "var(--bg-subtle)", padding: 12, borderRadius: 10 }}>
              <label style={{ marginBottom: 8 }}>ملفات العقود الحالية ({editContracts.length})</label>
              {editContracts.length === 0 ? (
                <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>لا توجد عقود مرفوعة حالياً.</span>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {editContracts.map((cf) => (
                    <div
                      key={cf.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 10px",
                        borderRadius: 8,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-color)",
                      }}
                    >
                      <span style={{ fontSize: 13 }}>{cf.title} ({cf.original_name})</span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-cyan btn-sm"
                          onClick={() => downloadProtected(`/partners/${editingPartner.id}/contract-files/${cf.id}/download`, cf.original_name || "contract")}
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteEditContract(cf.id)}
                          title="حذف العقد"
                        >
                          <Trash2 size={13} /> حذف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label>{editingPartner ? "رفع عقد جديد / إضافي (اختياري)" : "عنوان ملف العقد (اختياري)"}</label>
              <input
                className="input"
                placeholder="مثال: العقد الموقع"
                value={modalContractTitle}
                onChange={(e) => setModalContractTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>صورة أو ملف العقد (PNG / JPG / PDF)</label>
              <input
                type="file"
                accept="image/*,.pdf"
                className="input"
                onChange={(e) => setModalContractFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>

          <button className="btn btn-primary" type="submit">{editingPartner ? "حفظ التعديلات" : "حفظ الشريك"}</button>
        </form>
      </Modal>

      <Modal open={Boolean(selectedPartner)} title={`خزنة العقد: ${selectedPartner?.name || ""}`} onClose={() => setSelectedPartner(null)}>
        {selectedPartner && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="alert alert-info">
              <strong>مسؤول التواصل:</strong> {selectedPartner.contact_person || "-"} | {selectedPartner.phone || "-"} | {selectedPartner.email || "-"}
              <br />
              <strong>ملخص الاتفاق:</strong> {selectedPartner.agreement_notes || "-"}
            </div>
            <h4 style={{ margin: 0 }}>ملفات العقد المحمية</h4>
            {contractFiles.map((f) => (
              <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, border: "1px solid var(--border-color)", borderRadius: 8 }}>
                <span>{f.title} ({f.original_name})</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn btn-cyan btn-sm"
                    onClick={() => downloadProtected(`/partners/${selectedPartner.id}/contract-files/${f.id}/download`, f.original_name || "contract")}
                  >
                    <Download size={14} /> تحميل
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => deleteContract(f.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
            <form onSubmit={uploadContract} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
              <input className="input" placeholder="عنوان الملف (مثال: العقد صفحة 1)" value={fileTitle} onChange={(e) => setFileTitle(e.target.value)} required />
              <input type="file" className="input" onChange={(e) => setFileObj(e.target.files?.[0] || null)} required />
              <button className="btn btn-primary btn-sm" type="submit">
                <Upload size={14} /> رفع ملف عقد
              </button>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
};
