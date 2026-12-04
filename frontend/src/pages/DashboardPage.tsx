import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileDiff,
  Megaphone,
  PartyPopper,
  ShieldAlert,
  Users,
  Wallet,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, LoadingBox, ProgressBar, StatCard, renderStatusBadge } from "../components/UI";

const PALETTE = ["#6a38bc", "#0ca2d8", "#086ed2", "#9557b1", "#e58a45", "#d36125"];

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      if (!user) return;
      setLoading(true);
      try {
        if (user.role === "PRESIDENT") {
          setData({ kind: "president", payload: await apiRequest("/dashboards/president") });
        } else if (user.role === "VICE_PRESIDENT") {
          setData({ kind: "vp", payload: await apiRequest("/dashboards/vice-president") });
        } else if (user.role === "HEAD" || user.role === "CONSULTANT") {
          setData({ kind: "head", payload: await apiRequest("/dashboards/head") });
        } else if (user.role === "HR_MONITOR" || user.role === "HEAD_HR") {
          setData({ kind: "hr", payload: await apiRequest("/dashboards/hr") });
        } else if (user.role === "VICE") {
          setData({ kind: "vice", payload: await apiRequest("/dashboards/vice") });
        } else {
          const [mine, anns, events] = await Promise.all([
            apiRequest("/tasks/mine"),
            apiRequest("/announcements/"),
            apiRequest("/events/"),
          ]);
          setData({
            kind: "member",
            payload: { mine, anns: anns.results || [], events: events.results || [] },
          });
        }
      } catch (err: any) {
        setError(err.message || "تعذر تحميل لوحة التحكم");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [user]);

  if (loading) return <LoadingBox />;
  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return null;

  const { kind, payload } = data;

  if (kind === "president" || kind === "vp") {
    const isPres = kind === "president";
    const statusDist = payload.tasks?.status_distribution || {};
    const statusEntries = Object.entries(statusDist) as [string, number][];
    const maxTaskStat = Math.max(1, ...statusEntries.map(([, v]) => v));

    return (
      <div className="page-stack">
        <div className="card page-header" style={{ padding: "16px 20px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>
              {isPres ? "لوحة التحكم الشاملة — رئيس الاتحاد" : "لوحة المتابعة الشاملة — نائب الرئيس"}
            </h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              ملخص ونسب كافة قطاعات المنصة — اضغط على أي بطاقة أو صف للانتقال المباشر
            </span>
          </div>
          <Badge tone={isPres ? "violet" : "amber"}>
            {isPres ? "تحكم كامل" : "قراءة ومراجعة + طلبات تعديل"}
          </Badge>
        </div>

        <div className="section-heading">
          <span>مؤشرات الأداء والعمل اليومي</span>
        </div>
        <div className="grid-3">
          <StatCard
            to="/tasks"
            label="المهام وإنجازها"
            value={`${payload.tasks?.completion_rate ?? 0}%`}
            sub={`الإجمالي: ${payload.tasks?.total_tasks || 0} • متأخرة: ${payload.tasks?.overdue_count || 0} (${payload.tasks?.overdue_rate ?? 0}%)`}
            rate={payload.tasks?.completion_rate ?? 0}
            accent="#6a38bc"
            icon={<CheckCircle2 size={22} />}
          />
          <StatCard
            to="/users"
            label="الأعضاء والتيمات"
            value={`${payload.users_teams?.active_users || 0} عضو`}
            sub={`التيمات: ${payload.users_teams?.active_teams || 0} • سليمة: ${payload.users_teams?.healthy_accounts_rate ?? 0}%`}
            rate={payload.users_teams?.healthy_accounts_rate ?? 0}
            accent="#9557b1"
            icon={<Users size={22} />}
          />
          <StatCard
            to="/scoring"
            label="متوسط السكور العام"
            value={`${payload.team_performance?.overall_average ?? 0} نقطة`}
            sub={
              payload.team_performance?.best_team
                ? `الأعلى: ${payload.team_performance.best_team.team_code} (${payload.team_performance.best_team.average_total_score})`
                : payload.team_performance?.period_name || "لا توجد فترة"
            }
            rate={payload.team_performance?.overall_average ?? 0}
            accent="#0ca2d8"
            icon={<Award size={22} />}
          />
          <StatCard
            to="/meetings"
            label="الحضور الشهري العام"
            value={`${payload.attendance_summary?.overall_rate ?? 0}%`}
            sub={`حاضر: ${payload.attendance_summary?.present_count || 0} من ${payload.attendance_summary?.total_records || 0}`}
            rate={payload.attendance_summary?.overall_rate ?? 0}
            accent="#086ed2"
            icon={<ClipboardCheck size={22} />}
          />
          <StatCard
            to="/meetings"
            label="الاجتماعات والمحاضر"
            value={`${payload.meetings_summary?.minutes_completion_rate ?? 0}%`}
            sub={`منعقدة: ${payload.meetings_summary?.held_count || 0} • مجدولة: ${payload.meetings_summary?.planned_count || 0} • محاضر معتمدة: ${payload.meetings_summary?.finalized_minutes_count || 0}`}
            rate={payload.meetings_summary?.minutes_completion_rate ?? 0}
            accent="#0ca2d8"
            icon={<Clock size={22} />}
          />
          <StatCard
            to="/events"
            label="الفعاليات وتجهيزها"
            value={`${payload.events_summary?.checklist_completion_rate ?? 0}%`}
            sub={`إجمالي: ${payload.events_summary?.total_events || 0} • قادمة: ${payload.events_summary?.upcoming_count || 0} • منتهية: ${payload.events_summary?.done_count || 0}`}
            rate={payload.events_summary?.checklist_completion_rate ?? 0}
            accent="#6a38bc"
            icon={<PartyPopper size={22} />}
          />
        </div>

        <div className="section-heading">
          <span>المالية والشراكات والتواصل والحوكمة</span>
        </div>
        <div className="grid-4">
          <StatCard
            to="/finance"
            label="الرصيد المالي الكلي"
            value={`${Number(payload.finance?.total_balance || 0).toLocaleString()} ج.م`}
            sub={`نسبة المصروف للإيراد: ${payload.finance?.expense_ratio ?? 0}% • معاملات: ${payload.finance?.transactions_count || 0}`}
            rate={Math.min(100, payload.finance?.expense_ratio ?? 0)}
            accent="#086ed2"
            icon={<Wallet size={22} />}
          />
          <StatCard
            to="/partnerships"
            label="الشراكات السارية"
            value={`${payload.partnerships_summary?.active_rate ?? 0}%`}
            sub={`سارية: ${payload.partnerships_summary?.active_count || 0}/${payload.partnerships_summary?.total_partners || 0} • تنتهي قريباً: ${payload.expiring_partnerships?.length || 0}`}
            rate={payload.partnerships_summary?.active_rate ?? 0}
            accent="#9557b1"
            icon={<Briefcase size={22} />}
          />
          <StatCard
            to="/announcements"
            label="الإعلانات ونسبة القراءة"
            value={`${payload.announcements_summary?.avg_read_rate ?? 0}%`}
            sub={`النشطة: ${payload.announcements_summary?.total_announcements || 0} • المثبتة: ${payload.announcements_summary?.pinned_count || 0}`}
            rate={payload.announcements_summary?.avg_read_rate ?? 0}
            accent="#e58a45"
            icon={<Megaphone size={22} />}
          />
          {isPres ? (
            <StatCard
              to="/change-requests"
              label="طلبات التعديل (النائب)"
              value={`${payload.change_requests?.pending_count || 0} معلق`}
              sub={`المجموع: ${payload.change_requests?.total_count || 0} • نسبة القبول: ${payload.change_requests?.approval_rate ?? 0}%`}
              rate={payload.change_requests?.approval_rate ?? 0}
              accent="#e58a45"
              icon={<FileDiff size={22} />}
            />
          ) : (
            <StatCard
              to="/change-requests"
              label="طلباتي للتعديل"
              value={`${payload.my_change_requests?.pending || 0} معلق`}
              sub={`مقبول: ${payload.my_change_requests?.approved || 0} • مرفوض: ${payload.my_change_requests?.rejected || 0} (${payload.my_change_requests?.approval_rate ?? 0}%)`}
              rate={payload.my_change_requests?.approval_rate ?? 0}
              accent="#e58a45"
              icon={<FileDiff size={22} />}
            />
          )}
          {isPres && (
            <StatCard
              to="/audit-logs"
              label="سجل العمليات والأمان"
              value={`${payload.audit_summary?.total_logs || 0} سجل`}
              sub={`فشل دخول (7 أيام): ${payload.audit_summary?.failed_logins_7d || 0} • مجمدون: ${payload.frozen_accounts?.length || 0}`}
              accent="#d36125"
              icon={<ShieldAlert size={22} />}
            />
          )}
        </div>

        {/* Clickable Detailed Panels */}
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">توزيع حالات المهام</h3>
              <Link to="/tasks" className="btn btn-ghost btn-sm">
                إدارة المهام <ArrowLeft size={13} />
              </Link>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {statusEntries.map(([st, count], idx) => {
                const pct = payload.tasks?.total_assignments
                  ? Math.round((count / payload.tasks.total_assignments) * 100)
                  : 0;
                return (
                  <div
                    key={st}
                    className="clickable-row"
                    style={{ padding: "6px 8px", borderRadius: 8 }}
                    onClick={() => navigate("/tasks")}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, fontSize: 13 }}>
                      <span>{renderStatusBadge(st)}</span>
                      <strong>{count} ({pct}%)</strong>
                    </div>
                    <ProgressBar value={(count / maxTaskStat) * 100} color={PALETTE[idx % PALETTE.length]} />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">متوسط أداء التيمات ({payload.team_performance?.period_name || "لا توجد فترة"})</h3>
              <Link to="/scoring" className="btn btn-ghost btn-sm">
                لوحة الترتيب <ArrowLeft size={13} />
              </Link>
            </div>
            {(payload.team_performance?.teams || []).length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>لا توجد بيانات تقييم بعد.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {payload.team_performance.teams.map((t: any, idx: number) => (
                  <div
                    key={t.team_code}
                    className="clickable-row"
                    style={{ padding: "6px 8px", borderRadius: 8 }}
                    onClick={() => navigate(t.team_id ? `/teams/${t.team_id}` : "/scoring")}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                      <strong>تيم {t.team_code} (اضغط للدخول)</strong>
                      <span>{t.average_total_score}% ({t.members_count} عضو)</span>
                    </div>
                    <ProgressBar value={t.average_total_score} color={PALETTE[idx % PALETTE.length]} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">الحضور الشهري للتيمات</h3>
              <Link to="/meetings" className="btn btn-ghost btn-sm">
                السجلات <ArrowLeft size={13} />
              </Link>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>التيم</th>
                    <th>إجمالي السجلات</th>
                    <th>حاضر</th>
                    <th>النسبة</th>
                  </tr>
                </thead>
                <tbody>
                  {(payload.attendance || []).map((a: any) => (
                    <tr
                      key={a.team_id}
                      className="clickable-row"
                      onClick={() => navigate(`/teams/${a.team_id}`)}
                    >
                      <td><strong>{a.team_code}</strong></td>
                      <td>{a.total_records}</td>
                      <td>{a.present_count}</td>
                      <td>
                        <strong style={{ color: a.attendance_rate >= 75 ? "var(--brand-cyan)" : "var(--brand-orange)" }}>
                          {a.attendance_rate}%
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">الفعاليات القادمة وتقدم التجهيز</h3>
              <Link to="/events" className="btn btn-ghost btn-sm">
                كل الفعاليات <ArrowLeft size={13} />
              </Link>
            </div>
            {(payload.upcoming_events || []).length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>لا توجد فعاليات قادمة.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {payload.upcoming_events.map((ev: any) => (
                  <div
                    key={ev.id}
                    className="clickable-card"
                    style={{ padding: 10, borderRadius: 10, background: "var(--bg-subtle)", border: "1px solid var(--border-color)" }}
                    onClick={() => navigate("/events")}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <strong>{ev.title}</strong>
                      {renderStatusBadge(ev.status)}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>
                      Checklist: {ev.checklist_done}/{ev.checklist_total} ({ev.checklist_percentage}%)
                    </div>
                    <ProgressBar value={ev.checklist_percentage} color="#0ca2d8" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">شراكات تنتهي خلال 30 يوم</h3>
              <Link to="/partnerships" className="btn btn-ghost btn-sm">
                الشراكات <ArrowLeft size={13} />
              </Link>
            </div>
            {(payload.expiring_partnerships || []).length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>لا توجد شراكات تنتهي قريباً.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {payload.expiring_partnerships.map((p: any) => (
                  <div
                    key={p.id}
                    className="clickable-row"
                    style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", border: "1px solid var(--border-color)", borderRadius: 8 }}
                    onClick={() => navigate("/partnerships")}
                  >
                    <strong>{p.name}</strong>
                    <Badge tone="orange">متبقي {p.days_remaining} يوم</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">آخر الإعلانات الرسمية</h3>
              <Link to="/announcements" className="btn btn-ghost btn-sm">
                كل الإعلانات <ArrowLeft size={13} />
              </Link>
            </div>
            {(payload.recent_announcements || []).length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>لا توجد إعلانات حالياً.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {payload.recent_announcements.map((a: any) => (
                  <div
                    key={a.id}
                    className="clickable-row"
                    style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", border: "1px solid var(--border-color)", borderRadius: 8 }}
                    onClick={() => navigate("/announcements")}
                  >
                    <strong>{a.title}</strong>
                    <Badge tone="cyan">{a.reads_count} قراءة</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {isPres && (payload.frozen_accounts || []).length > 0 && (
          <div className="card" style={{ borderRight: "4px solid var(--brand-orange)" }}>
            <div className="card-header">
              <h3 className="card-title" style={{ color: "var(--brand-orange)" }}>
                <ShieldAlert size={18} style={{ verticalAlign: "middle", marginLeft: 6 }} />
                حسابات مجمدة حالياً ({payload.frozen_accounts.length})
              </h3>
              <Link to="/users" className="btn btn-ghost btn-sm">
                إدارة الحسابات <ArrowLeft size={13} />
              </Link>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>العضو</th>
                    <th>التيم</th>
                    <th>السبب</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.frozen_accounts.map((u: any) => (
                    <tr
                      key={u.id}
                      className="clickable-row"
                      onClick={() => navigate(u.team_id ? `/teams/${u.team_id}` : "/users")}
                    >
                      <td><strong>{u.full_name}</strong></td>
                      <td>{u.team_code || "-"}</td>
                      <td>{u.frozen_reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (kind === "head" || kind === "vice") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div className="grid-4">
          <StatCard
            label={`مهام تيم ${payload.team_code}`}
            value={payload.tasks?.total_tasks || 0}
            sub={`متأخرة: ${payload.tasks?.overdue_count || 0}`}
            accent="#6a38bc"
            icon={<CheckCircle2 size={22} />}
          />
          <StatCard
            label={kind === "head" ? "بانتظار مراجعتي" : "تسليمات للمتابعة"}
            value={kind === "head" ? payload.awaiting_review?.count || 0 : payload.new_submissions?.length || 0}
            accent="#9557b1"
            icon={<Clock size={22} />}
          />
          {kind === "head" && (
            <StatCard
              label="نسبة حضور التيم"
              value={`${payload.attendance_rate || 0}%`}
              accent="#0ca2d8"
              icon={<Users size={22} />}
            />
          )}
          {kind === "head" && (
            <StatCard
              label="تقدم سكور الهيد"
              value={`${payload.head_scoring_progress?.scored_members || 0} / ${(payload.head_scoring_progress?.scored_members || 0) + (payload.head_scoring_progress?.unscored_members || 0)}`}
              sub={payload.head_scoring_progress?.period_name || ""}
              accent="#086ed2"
              icon={<Award size={22} />}
            />
          )}
        </div>

        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">الديدلاينات القريبة (7 أيام)</h3>
            </div>
            {(payload.upcoming_deadlines || []).length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>لا توجد مهام قريبة.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>المهمة</th>
                    <th>الموعد</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.upcoming_deadlines.map((t: any) => (
                    <tr
                      key={t.id}
                      className="clickable-row"
                      onClick={() => navigate(`/tasks/${t.id}`)}
                    >
                      <td><strong>{t.title}</strong></td>
                      <td>{new Date(t.deadline).toLocaleDateString("ar-EG")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {kind === "head" && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">أحمال الأعضاء</h3>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>العضو</th>
                    <th>الدور</th>
                    <th>المهام المفتوحة</th>
                  </tr>
                </thead>
                <tbody>
                  {(payload.member_workloads || []).map((m: any) => (
                    <tr key={m.member_id}>
                      <td><strong>{m.full_name}</strong></td>
                      <td>{m.role}</td>
                      <td><strong style={{ color: "var(--brand-violet)" }}>{m.open_tasks}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (kind === "hr") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div className="grid-4">
          <StatCard
            label="نسبة الحضور هذا الشهر"
            value={`${payload.attendance?.month_rate || 0}%`}
            sub={`سجلات: ${payload.attendance?.month_records || 0}`}
            accent="#0ca2d8"
            icon={<Users size={22} />}
          />
          <StatCard
            label="تحذيرات الغياب (2 بدون عذر)"
            value={payload.absence_warnings?.length || 0}
            accent="#e58a45"
            icon={<AlertTriangle size={22} />}
          />
          <StatCard
            label="حسابات مجمدة"
            value={payload.frozen_members?.length || 0}
            accent="#d36125"
            icon={<ShieldAlert size={22} />}
          />
          <StatCard
            label="تقدم السكور (HR / Head)"
            value={`${payload.scoring_progress?.hr_scored_count || 0} / ${payload.scoring_progress?.head_submitted_count || 0}`}
            sub={`من ${payload.scoring_progress?.total_members || 0} عضو`}
            accent="#6a38bc"
            icon={<Award size={22} />}
          />
        </div>

        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">محاضر بانتظار الاعتماد (DRAFT)</h3>
            </div>
            {(payload.draft_minutes || []).length === 0 ? (
              <p style={{ color: "var(--text-muted)" }}>لا توجد محاضر معلقة.</p>
            ) : (
              <ul>
                {payload.draft_minutes.map((m: any) => (
                  <li key={m.meeting_id} style={{ marginBottom: 8 }}>
                    <strong>{m.meeting_title}</strong> — {m.date}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">تحذيرات الغياب والمجمدون</h3>
            </div>
            {(payload.absence_warnings || []).map((w: any) => (
              <div key={w.id} className="alert alert-warning">
                تحذير (غيابان بدون عذر): <strong>{w.full_name}</strong> ({w.team_code})
              </div>
            ))}
            {(payload.frozen_members || []).map((f: any) => (
              <div key={f.id} className="alert alert-error">
                مجمد: <strong>{f.full_name}</strong> — {f.frozen_reason}
              </div>
            ))}
            {(payload.absence_warnings || []).length === 0 && (payload.frozen_members || []).length === 0 && (
              <p style={{ color: "var(--text-muted)" }}>لا توجد تحذيرات أو حسابات مجمدة.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Member overview
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="grid-3">
        <StatCard
          label="مهامي المسندة"
          value={payload.mine?.length || 0}
          accent="#6a38bc"
          icon={<CheckCircle2 size={22} />}
        />
        <StatCard
          label="الفعاليات المتاحة"
          value={payload.events?.length || 0}
          accent="#0ca2d8"
          icon={<PartyPopper size={22} />}
        />
        <StatCard
          label="الإعلانات"
          value={payload.anns?.length || 0}
          accent="#086ed2"
          icon={<AlertTriangle size={22} />}
        />
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">مهامي الحالية</h3>
        </div>
        {(payload.mine || []).length === 0 ? (
          <p style={{ color: "var(--text-muted)" }}>لا توجد مهام مسندة لك حالياً.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>المهمة</th>
                <th>الحالة</th>
                <th>الموعد النهائي</th>
              </tr>
            </thead>
            <tbody>
              {payload.mine.map((a: any) => (
                <tr
                  key={a.id}
                  className="clickable-row"
                  onClick={() => navigate(`/tasks/${a.task}`)}
                >
                  <td><strong>{a.task_title}</strong></td>
                  <td>{renderStatusBadge(a.status)}</td>
                  <td>{new Date(a.task_deadline).toLocaleString("ar-EG")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
