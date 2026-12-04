import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Calendar as CalendarIcon } from "lucide-react";
import { apiRequest } from "../api/client";
import { Badge, EmptyState, LoadingBox, renderStatusBadge } from "../components/UI";

export const CalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const today = new Date();
  const startDefault = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
  const endDefault = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10);

  const [fromDate, setFromDate] = useState(startDefault);
  const [toDate, setToDate] = useState(endDefault);
  const [types, setTypes] = useState("task,event,meeting");
  const [teamFilter, setTeamFilter] = useState("");
  const [teams, setTeams] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams({ from: fromDate, to: toDate, types });
      if (teamFilter) q.set("team", teamFilter);
      const [res, tmRes] = await Promise.all([
        apiRequest(`/calendar?${q.toString()}`),
        apiRequest("/teams/"),
      ]);
      setItems(res.results || []);
      setTeams(tmRes.results || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [fromDate, toDate, types, teamFilter]);

  const typeLabel: Record<string, { text: string; tone: "violet" | "cyan" | "blue" }> = {
    task: { text: "ديدلاين مهمة", tone: "violet" },
    event: { text: "فعالية", tone: "cyan" },
    meeting: { text: "اجتماع", tone: "blue" },
  };

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <CalendarIcon size={20} color="var(--brand-violet)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>تقويم التيم والاتحاد</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              مواعيد الاجتماعات والفعاليات وديدلاين المهام على مستوى التيمات والاتحاد بالكامل
            </span>
          </div>
        </div>
        <div className="toolbar">
          <input
            type="date"
            className="input"
            style={{ width: 150 }}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <span>إلى</span>
          <input
            type="date"
            className="input"
            style={{ width: 150 }}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <select
            className="select"
            style={{ width: 145 }}
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
          >
            <option value="">كل التيمات والاتحاد</option>
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id}>
                تيم {tm.code}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 175 }} value={types} onChange={(e) => setTypes(e.target.value)}>
            <option value="task,event,meeting">الكل (مهام، فعاليات، اجتماعات)</option>
            <option value="meeting">الاجتماعات فقط</option>
            <option value="task">ديدلاين المهام فقط</option>
            <option value="event">الفعاليات فقط</option>
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <div className="card">
          {items.length === 0 ? (
            <EmptyState
              title="لا توجد مواعيد في هذه الفترة"
              subtitle="اختر نطاقاً زمنياً آخر أو اعرض جميع التيمات والأنواع"
              icon={<CalendarIcon size={22} />}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>النوع</th>
                    <th>العنوان</th>
                    <th>النطاق (التيم / الاتحاد)</th>
                    <th>الموعد / الديدلاين</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const tl = typeLabel[item.type] || { text: item.type, tone: "violet" as const };
                    const targetRoute =
                      item.type === "meeting"
                        ? `/meetings/${item.id}`
                        : item.type === "task"
                          ? `/tasks/${item.id}`
                          : item.type === "event"
                            ? "/events"
                            : "";
                    const scopeDisplay =
                      item.scope_label ||
                      (item.teams?.length ? item.teams.map((t: any) => `تيم ${t.code}`).join("، ") : "الاتحاد بالكامل");

                    return (
                      <tr
                        key={`${item.type}-${item.id}`}
                        className={targetRoute ? "clickable-row" : undefined}
                        onClick={() => targetRoute && navigate(targetRoute)}
                      >
                        <td>
                          <Badge tone={tl.tone}>{tl.text}</Badge>
                        </td>
                        <td>
                          <strong>{item.title}</strong>
                          {item.location && (
                            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>المكان: {item.location}</div>
                          )}
                          {item.is_overdue && (
                            <span style={{ marginRight: 6 }}>
                              <Badge tone="orange">متأخر</Badge>
                            </span>
                          )}
                        </td>
                        <td>
                          <Badge tone={item.teams?.length ? "orchid" : "cyan"}>{scopeDisplay}</Badge>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>{new Date(item.start).toLocaleString("ar-EG")}</td>
                        <td>{renderStatusBadge(item.status)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
