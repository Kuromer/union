import React, { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { apiRequest } from "../api/client";
import { Badge, LoadingBox } from "../components/UI";

export const AuditLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const q = actionFilter ? `?action=${actionFilter}` : "";
      const res = await apiRequest(`/audit-logs/${q}`);
      setLogs(res.results || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [actionFilter]);

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <ShieldAlert size={20} color="var(--brand-orange)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>سجل العمليات</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              توثيق الأنشطة الإدارية والأمنية داخل المنصة
            </span>
          </div>
        </div>
        <select className="select" style={{ width: 200 }} value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
          <option value="">كل العمليات</option>
          <option value="LOGIN">تسجيل دخول</option>
          <option value="LOGIN_FAILED">محاولة دخول فاشلة</option>
          <option value="CREATE">إنشاء</option>
          <option value="UPDATE">تعديل</option>
          <option value="DELETE">حذف / أرشفة</option>
          <option value="READ_SENSITIVE">اطلاع على سجل حساس</option>
          <option value="FREEZE">تجميد حساب</option>
          <option value="UNFREEZE">فك تجميد</option>
          <option value="APPROVE">موافقة</option>
          <option value="REJECT">رفض</option>
          <option value="EXPORT">تصدير</option>
        </select>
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
                  <th>التوقيت</th>
                  <th>المنفذ</th>
                  <th>العملية</th>
                  <th>القسم</th>
                  <th>التفاصيل</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{new Date(log.created_at).toLocaleString("ar-EG")}</td>
                    <td>
                      <strong>{log.actor_name}</strong>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{log.actor_role}</div>
                    </td>
                    <td>
                      <Badge tone={log.action === "LOGIN_FAILED" || log.action === "FREEZE" ? "orange" : "violet"}>
                        {log.action_label || log.action}
                      </Badge>
                    </td>
                    <td><Badge tone="cyan">{log.model_label || log.model}</Badge></td>
                    <td style={{ fontSize: 13 }}>{log.summary_text || "—"}</td>
                    <td style={{ fontSize: 12, color: "var(--text-muted)" }}>{log.ip_address || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
