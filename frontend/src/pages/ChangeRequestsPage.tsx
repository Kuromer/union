import React, { useEffect, useState } from "react";
import { Check, FileDiff, Plus, X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, Modal, renderStatusBadge } from "../components/UI";

export const ChangeRequestsPage: React.FC = () => {
  const { can } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [action, setAction] = useState("UPDATE");
  const [targetModel, setTargetModel] = useState("events.Event");
  const [targetId, setTargetId] = useState("");
  const [payloadJson, setPayloadJson] = useState('{"title": ""}');
  const [reason, setReason] = useState("");

  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [selectedCr, setSelectedCr] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/change-requests/");
      setItems(res.results || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const parsed = JSON.parse(payloadJson);
      await apiRequest("/change-requests/", {
        method: "POST",
        body: JSON.stringify({
          action,
          target_model: targetModel,
          target_object_id: action === "CREATE" ? null : targetId || null,
          payload: parsed,
          reason,
        }),
      });
      setCreateOpen(false);
      setReason("");
      load();
    } catch (err: any) {
      setError(err.message || "تحقق من صيغة JSON والبيانات.");
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await apiRequest(`/change-requests/${id}/approve`, { method: "POST" });
      setSelectedCr(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectId) return;
    await apiRequest(`/change-requests/${rejectId}/reject`, {
      method: "POST",
      body: JSON.stringify({ review_note: rejectNote }),
    });
    setRejectId(null);
    setRejectNote("");
    setSelectedCr(null);
    load();
  };

  const handleCancel = async (id: string) => {
    await apiRequest(`/change-requests/${id}/cancel`, { method: "POST" });
    load();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <FileDiff size={20} color="var(--brand-amber)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>طلبات التعديل</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              مراجعة ومقارنة التعديلات المقترحة قبل الاعتماد أو الرفض
            </span>
          </div>
        </div>
        {can("changerequest.create") && (
          <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> طلب تعديل جديد
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>مقدم الطلب والمنصب</th>
                  <th>الإجراء والقسم</th>
                  <th>السبب</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {items.map((cr) => (
                  <tr key={cr.id}>
                    <td>
                      <strong>{cr.requested_by_name}</strong>
                      <div style={{ marginTop: 3 }}>
                        <Badge tone="orchid">{cr.requested_by_role}</Badge>
                      </div>
                    </td>
                    <td>
                      <Badge tone="blue">{cr.action_label || cr.action}</Badge>{" "}
                      <span style={{ fontSize: 13, fontWeight: 700 }}>{cr.target_model_label}</span>
                    </td>
                    <td>{cr.reason}</td>
                    <td>{renderStatusBadge(cr.status)}</td>
                    <td>{new Date(cr.created_at).toLocaleString("ar-EG")}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => setSelectedCr(cr)}>
                          المقارنة والتفاصيل
                        </button>
                        {can("changerequest.review") && cr.status === "PENDING" && (
                          <>
                            <button className="btn btn-cyan btn-sm" onClick={() => handleApprove(cr.id)}>
                              <Check size={13} /> قبول
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => setRejectId(cr.id)}>
                              <X size={13} /> رفض
                            </button>
                          </>
                        )}
                        {can("changerequest.create") && cr.status === "PENDING" && (
                          <button className="btn btn-ghost btn-sm" onClick={() => handleCancel(cr.id)}>
                            إلغاء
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

      <Modal open={createOpen} title="تقديم طلب تعديل" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate}>
          <div className="grid-2">
            <div className="field">
              <label>نوع الإجراء</label>
              <select className="select" value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="CREATE">إنشاء جديد</option>
                <option value="UPDATE">تعديل</option>
                <option value="DELETE">حذف / أرشفة</option>
              </select>
            </div>
            <div className="field">
              <label>القسم المستهدف</label>
              <select className="select" value={targetModel} onChange={(e) => setTargetModel(e.target.value)}>
                <option value="tasks.Task">المهام</option>
                <option value="events.Event">الفعاليات</option>
                <option value="finance.Transaction">المالية</option>
                <option value="partnerships.Partner">الشراكات</option>
              </select>
            </div>
          </div>
          {action !== "CREATE" && (
            <div className="field">
              <label>معرف العنصر (UUID)</label>
              <input className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)} required />
            </div>
          )}
          <div className="field">
            <label>البيانات المقترحة (JSON)</label>
            <textarea className="textarea" rows={4} dir="ltr" value={payloadJson} onChange={(e) => setPayloadJson(e.target.value)} required />
          </div>
          <div className="field">
            <label>سبب الطلب (إجباري)</label>
            <textarea className="textarea" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required />
          </div>
          <button className="btn btn-primary" type="submit">إرسال للرئيس</button>
        </form>
      </Modal>

      <Modal open={Boolean(selectedCr)} title="مراجعة طلب التعديل والمقارنة" onClose={() => setSelectedCr(null)}>
        {selectedCr && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="card" style={{ padding: 12, background: "var(--bg-subtle)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <strong>مقدم الطلب:</strong> {selectedCr.requested_by_name}{" "}
                  <Badge tone="orchid">{selectedCr.requested_by_role}</Badge>
                </div>
                {renderStatusBadge(selectedCr.status)}
              </div>
              <div style={{ fontSize: 13.5, marginTop: 8 }}>
                <strong>القسم:</strong> {selectedCr.target_model_label} — <strong>الإجراء:</strong> {selectedCr.action_label}
              </div>
              <div style={{ fontSize: 13.5, marginTop: 4 }}>
                <strong>السبب:</strong> {selectedCr.reason}
              </div>
            </div>

            {selectedCr.review_note && (
              <div className="alert alert-warning"><strong>ملاحظة المراجعة:</strong> {selectedCr.review_note}</div>
            )}

            <div>
              <strong style={{ display: "block", marginBottom: 8 }}>مقارنة الحالة القديمة بالجديدة:</strong>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>الحقل</th>
                      <th>الحالة القديمة</th>
                      <th>الحالة الجديدة المقترحة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedCr.diff_rows || []).map((row: any) => (
                      <tr key={row.field}>
                        <td><strong>{row.label}</strong></td>
                        <td className="diff-old">{row.old}</td>
                        <td className="diff-new">{row.new}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {can("changerequest.review") && selectedCr.status === "PENDING" && (
              <div style={{ display: "flex", gap: 10, paddingTop: 6 }}>
                <button className="btn btn-cyan" onClick={() => handleApprove(selectedCr.id)}>
                  <Check size={15} /> موافقة وتطبيق التعديل
                </button>
                <button className="btn btn-danger" onClick={() => setRejectId(selectedCr.id)}>
                  <X size={15} /> رفض الطلب
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(rejectId)} title="رفض طلب التعديل" onClose={() => setRejectId(null)}>
        <form onSubmit={handleReject}>
          <div className="field">
            <label>سبب الرفض (إجباري)</label>
            <textarea className="textarea" rows={3} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} required />
          </div>
          <button className="btn btn-danger" type="submit">تأكيد الرفض</button>
        </form>
      </Modal>
    </div>
  );
};
