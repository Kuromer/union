import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Ban,
  CalendarDays,
  Download,
  Edit3,
  Filter,
  PartyPopper,
  Plus,
  Wallet,
} from "lucide-react";
import { apiRequest, downloadProtected } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState, LoadingBox, Modal, ProgressBar, StatCard } from "../components/UI";

type FilterMode = "ALL" | "MONTH" | "EVENT";

export const FinancePage: React.FC = () => {
  const { can } = useAuth();
  const [summary, setSummary] = useState<any>(null);
  const [byEvent, setByEvent] = useState<any[]>([]);
  const [monthly, setMonthly] = useState<any[]>([]);
  const [txs, setTxs] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);

  const [filterMode, setFilterMode] = useState<FilterMode>("ALL");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedEvent, setSelectedEvent] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Transaction Create / Edit Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<any>(null);
  const [txType, setTxType] = useState<"IN" | "OUT">("IN");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txScopeTarget, setTxScopeTarget] = useState<"MONTH" | "EVENT">("MONTH");
  const [txEvent, setTxEvent] = useState("");

  // Month budget modal (add / edit month starting funds)
  const [monthModalOpen, setMonthModalOpen] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetMonth, setBudgetMonth] = useState(new Date().toISOString().slice(0, 7));
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetNotes, setBudgetNotes] = useState("");

  // Event starting budget modal
  const [eventBudgetOpen, setEventBudgetOpen] = useState(false);
  const [eventBudgetTarget, setEventBudgetTarget] = useState<any>(null);
  const [eventStartingAmount, setEventStartingAmount] = useState("");

  // Void transaction modal
  const [voidId, setVoidId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const load = async (modeOverride?: FilterMode, monthOverride?: string, eventOverride?: string) => {
    setLoading(true);
    setError("");
    const activeMode = modeOverride ?? filterMode;
    const activeMonth = monthOverride ?? selectedMonth;
    const activeEvent = eventOverride ?? selectedEvent;

    try {
      const txParams = new URLSearchParams();
      if (activeMode === "MONTH" && activeMonth) {
        txParams.set("month", activeMonth);
        txParams.set("standalone", "true");
      } else if (activeMode === "EVENT" && activeEvent) {
        txParams.set("event", activeEvent);
      }
      const txQ = txParams.toString() ? `?${txParams.toString()}` : "";

      const [sRes, evSum, mRes, tRes, evRes] = await Promise.all([
        apiRequest("/finance/summary"),
        apiRequest("/finance/summary/by-event"),
        apiRequest("/finance/summary/monthly"),
        apiRequest(`/finance/transactions/${txQ}`),
        apiRequest("/events/"),
      ]);

      const mList = mRes.results || [];
      const evList = evRes.results || [];
      setSummary(sRes);
      setByEvent(evSum.results || []);
      setMonthly(mList);
      setTxs(tRes.results || []);
      setEvents(evList);

      if (!activeMonth && mList.length > 0) setSelectedMonth(mList[0].month);
      if (!activeEvent && evList.length > 0) setSelectedEvent(evList[0].id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filterMode, selectedMonth, selectedEvent]);

  const currentMonthSummary = useMemo(
    () => monthly.find((m) => m.month === selectedMonth) || null,
    [monthly, selectedMonth]
  );

  const currentEventSummary = useMemo(
    () => byEvent.find((e) => e.event_id === selectedEvent) || null,
    [byEvent, selectedEvent]
  );

  const openCreateTx = (defaultType: "IN" | "OUT" = "IN") => {
    setEditingTx(null);
    setTxType(defaultType);
    setAmount("");
    setReason("");
    if (filterMode === "EVENT" && selectedEvent) {
      setTxScopeTarget("EVENT");
      setTxEvent(selectedEvent);
      setTxDate(new Date().toISOString().slice(0, 10));
    } else {
      setTxScopeTarget("MONTH");
      setTxEvent("");
      const baseMonth = selectedMonth || new Date().toISOString().slice(0, 7);
      const today = new Date().toISOString().slice(0, 10);
      setTxDate(today.startsWith(baseMonth) ? today : `${baseMonth}-01`);
    }
    setTxModalOpen(true);
  };

  const openEditTx = (tx: any) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setAmount(String(tx.amount));
    setReason(tx.reason || "");
    setTxDate(tx.date);
    setTxScopeTarget(tx.event ? "EVENT" : "MONTH");
    setTxEvent(tx.event || "");
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const payload = {
      type: txType,
      amount,
      category: txType === "IN" ? "SPONSORSHIP" : "OTHER",
      reason: reason.trim(),
      date: txDate,
      event: txScopeTarget === "EVENT" ? txEvent || null : null,
    };
    try {
      if (editingTx) {
        await apiRequest(`/finance/transactions/${editingTx.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("تم تعديل العملية المالية بنجاح.");
      } else {
        await apiRequest("/finance/transactions/", { method: "POST", body: JSON.stringify(payload) });
        setNotice("تم تسجيل العملية المالية بالسبب المحدد.");
      }
      setTxModalOpen(false);
      setEditingTx(null);
      setAmount("");
      setReason("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openMonthModal = (row?: any) => {
    if (row && row.budget_id) {
      setEditingBudgetId(row.budget_id);
      setBudgetMonth(row.month);
      setBudgetAmount(String(row.planned_budget));
      setBudgetNotes(row.notes || "");
    } else {
      setEditingBudgetId(null);
      setBudgetMonth(row?.month || new Date().toISOString().slice(0, 7));
      setBudgetAmount(row ? String(row.planned_budget || "0") : "0");
      setBudgetNotes("");
    }
    setMonthModalOpen(true);
  };

  const handleSaveMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const payload = {
        month: budgetMonth,
        planned_budget: budgetAmount || "0",
        notes: budgetNotes,
      };
      if (editingBudgetId) {
        await apiRequest(`/finance/monthly-budgets/${editingBudgetId}/`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setNotice(`تم تحديث رصيد البداية لشهر ${budgetMonth}.`);
      } else {
        await apiRequest("/finance/monthly-budgets/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setNotice(`تمت إضافة شهر ${budgetMonth} وإدراجه في الفلتر.`);
      }
      setMonthModalOpen(false);
      setFilterMode("MONTH");
      setSelectedMonth(budgetMonth);
      load("MONTH", budgetMonth, selectedEvent);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openEventBudgetModal = (evRow: any) => {
    setEventBudgetTarget(evRow);
    setEventStartingAmount(String(evRow.budget_planned ?? 0));
    setEventBudgetOpen(true);
  };

  const handleSaveEventBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventBudgetTarget) return;
    setError("");
    setNotice("");
    try {
      await apiRequest(`/finance/events/${eventBudgetTarget.event_id}/budget`, {
        method: "PATCH",
        body: JSON.stringify({ budget_planned: eventStartingAmount || "0" }),
      });
      setEventBudgetOpen(false);
      setNotice(`تم تحديث الفلوس المبدئية لفعالية ${eventBudgetTarget.event_title}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidId) return;
    await apiRequest(`/finance/transactions/${voidId}/void/`, {
      method: "POST",
      body: JSON.stringify({ void_reason: voidReason }),
    });
    setVoidId(null);
    setVoidReason("");
    setNotice("تم إلغاء العملية المالية.");
    load();
  };

  return (
    <div className="page-stack">
      {/* Header */}
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <Wallet size={20} color="var(--brand-violet)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>الإدارة المالية للشهور والفعاليات</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              إدارة رصيد البداية والداخل والخارج بالأسباب لكل شهر أو فعالية، مع إجمالي الخزنة الكلي بالخارج
            </span>
          </div>
        </div>
        <div className="toolbar">
          <button
            className="btn btn-secondary"
            onClick={() => downloadProtected("/finance/transactions/export", "finance_transactions.csv")}
          >
            <Download size={15} /> تصدير CSV
          </button>
          {can("finance.write") && (
            <>
              <button className="btn btn-cyan" onClick={() => openMonthModal()}>
                <CalendarDays size={15} /> إضافة شهر
              </button>
              <button className="btn btn-primary" onClick={() => openCreateTx("IN")}>
                <Plus size={16} /> تسجيل داخل / خارج
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {/* ALWAYS-VISIBLE OVERALL TREASURY (OUTSIDE FILTER) */}
      <div className="section-heading">
        <span>إجمالي الخزنة العامة للمنصة (خارج الفلتر)</span>
      </div>
      <div className="grid-4">
        <StatCard
          label="توتال الفلوس اللي معايا كلها"
          value={`${Number(summary?.balance || 0).toLocaleString()} ج.م`}
          sub="صافي الرصيد الفعلي بالخزنة (الداخل − الخارج)"
          accent="#6a38bc"
          icon={<Wallet size={22} />}
        />
        <StatCard
          label="إجمالي الداخل الكلي (IN)"
          value={`${Number(summary?.total_in || 0).toLocaleString()} ج.م`}
          sub={`عدد الحركات النشطة: ${summary?.active_count || 0}`}
          accent="#0ca2d8"
          icon={<ArrowUpCircle size={22} />}
        />
        <StatCard
          label="إجمالي الخارج الكلي (OUT)"
          value={`${Number(summary?.total_out || 0).toLocaleString()} ج.م`}
          sub={`الحركات الملغاة: ${summary?.void_count || 0}`}
          accent="#d36125"
          icon={<ArrowDownCircle size={22} />}
        />
        <StatCard
          label="مجموع الميزانيات المبدئية"
          value={`${Number(summary?.overall_budgets_total || 0).toLocaleString()} ج.م`}
          sub="إجمالي مخصصات الشهور والفعاليات"
          accent="#086ed2"
          icon={<CalendarDays size={22} />}
        />
      </div>

      {/* FINANCE FILTER BAR */}
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div className="toolbar">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13.5 }}>
            <Filter size={16} color="var(--brand-violet)" /> تصفية المالية:
          </span>
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`tab-btn ${filterMode === "ALL" ? "active" : ""}`}
              onClick={() => setFilterMode("ALL")}
            >
              كل المالية
            </button>
            <button
              type="button"
              className={`tab-btn ${filterMode === "MONTH" ? "active" : ""}`}
              onClick={() => setFilterMode("MONTH")}
            >
              حسب الشهر
            </button>
            <button
              type="button"
              className={`tab-btn ${filterMode === "EVENT" ? "active" : ""}`}
              onClick={() => setFilterMode("EVENT")}
            >
              حسب فعالية
            </button>
          </div>
        </div>

        <div className="toolbar">
          {filterMode === "MONTH" && (
            <>
              <select
                className="select"
                style={{ width: 190 }}
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
              >
                {monthly.length === 0 && <option value="">لا توجد شهور مضافة</option>}
                {monthly.map((m) => (
                  <option key={m.month} value={m.month}>
                    شهر {m.month}
                  </option>
                ))}
              </select>
              {can("finance.write") && (
                <button className="btn btn-secondary btn-sm" onClick={() => openMonthModal()}>
                  <Plus size={14} /> شهر جديد
                </button>
              )}
            </>
          )}

          {filterMode === "EVENT" && (
            <select
              className="select"
              style={{ width: 220 }}
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(e.target.value)}
            >
              {events.length === 0 && <option value="">لا توجد فعاليات</option>}
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingBox />
      ) : (
        <>
          {/* CONTEXTUAL CONTROL CARD FOR SELECTED MONTH */}
          {filterMode === "MONTH" && (
            <div className="card">
              <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
                <div>
                  <h3 className="card-title">مالية شهر: {selectedMonth || "—"}</h3>
                  <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    {currentMonthSummary?.notes || "تحكم كامل في فلوس البداية والداخل والخارج لهذا الشهر"}
                  </span>
                </div>
                {can("finance.write") && selectedMonth && (
                  <div className="toolbar">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => openMonthModal(currentMonthSummary || { month: selectedMonth, planned_budget: 0 })}
                    >
                      <Edit3 size={13} /> تحديد / تعديل فلوس البداية
                    </button>
                    <button className="btn btn-cyan btn-sm" onClick={() => openCreateTx("IN")}>
                      <ArrowUpCircle size={13} /> فلوس داخلة للشهر
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => openCreateTx("OUT")}>
                      <ArrowDownCircle size={13} /> فلوس خارجة للشهر
                    </button>
                  </div>
                )}
              </div>

              {currentMonthSummary ? (
                <div className="grid-4">
                  <StatCard
                    label="فلوس البداية للشهر"
                    value={`${currentMonthSummary.planned_budget.toLocaleString()} ج.م`}
                    accent="#086ed2"
                  />
                  <StatCard
                    label="الداخل للشهر"
                    value={`${currentMonthSummary.total_in.toLocaleString()} ج.م`}
                    accent="#0ca2d8"
                  />
                  <StatCard
                    label="الخارج للشهر"
                    value={`${currentMonthSummary.total_out.toLocaleString()} ج.م`}
                    accent="#d36125"
                  />
                  <StatCard
                    label="الصافي المتبقي للشهر"
                    value={`${(currentMonthSummary.net_with_budget ?? (currentMonthSummary.planned_budget + currentMonthSummary.total_in - currentMonthSummary.total_out)).toLocaleString()} ج.م`}
                    sub={currentMonthSummary.is_over_budget ? "تجاوز رصيد البداية" : "ضمن الميزانية"}
                    accent={currentMonthSummary.is_over_budget ? "#d36125" : "#6a38bc"}
                  />
                </div>
              ) : (
                <EmptyState
                  title="لم يُضف هذا الشهر بعد"
                  subtitle="اضغط على زر «إضافة شهر» لتحديد فلوس البداية وإدراجه في الفلتر"
                  icon={<CalendarDays size={22} />}
                />
              )}
            </div>
          )}

          {/* CONTEXTUAL CONTROL CARD FOR SELECTED EVENT */}
          {filterMode === "EVENT" && (
            <div className="card">
              <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <PartyPopper size={18} color="var(--brand-cyan)" />
                  <h3 className="card-title">
                    مالية فعالية: {currentEventSummary?.event_title || "اختر فعالية"}
                  </h3>
                </div>
                {can("finance.write") && currentEventSummary && (
                  <div className="toolbar">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => openEventBudgetModal(currentEventSummary)}
                    >
                      <Edit3 size={13} /> تحديد / تعديل فلوس البداية
                    </button>
                    <button className="btn btn-cyan btn-sm" onClick={() => openCreateTx("IN")}>
                      <ArrowUpCircle size={13} /> فلوس داخلة للفعالية
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => openCreateTx("OUT")}>
                      <ArrowDownCircle size={13} /> فلوس خارجة للفعالية
                    </button>
                  </div>
                )}
              </div>

              {currentEventSummary ? (
                <div className="grid-4">
                  <StatCard
                    label="فلوس البداية للفعالية"
                    value={`${currentEventSummary.budget_planned.toLocaleString()} ج.م`}
                    accent="#086ed2"
                  />
                  <StatCard
                    label="الداخل للفعالية"
                    value={`${currentEventSummary.actual_in.toLocaleString()} ج.م`}
                    accent="#0ca2d8"
                  />
                  <StatCard
                    label="الخارج للفعالية"
                    value={`${currentEventSummary.actual_out.toLocaleString()} ج.م`}
                    accent="#d36125"
                  />
                  <StatCard
                    label="الصافي المتبقي للفعالية"
                    value={`${(currentEventSummary.net ?? (currentEventSummary.budget_planned + currentEventSummary.actual_in - currentEventSummary.actual_out)).toLocaleString()} ج.م`}
                    sub={currentEventSummary.is_over_budget ? "تجاوزت ميزانية البداية" : "ضمن الميزانية"}
                    accent={currentEventSummary.is_over_budget ? "#d36125" : "#6a38bc"}
                  />
                </div>
              ) : (
                <EmptyState
                  title="لا توجد فعالية محددة"
                  subtitle="اختر فعالية من القائمة أعلاه لإدارة ماليتها"
                  icon={<PartyPopper size={22} />}
                />
              )}
            </div>
          )}

          {/* ALL OVERVIEW TABLES WHEN MODE === ALL */}
          {filterMode === "ALL" && (
            <div className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">ملخص الشهور المضافة</h3>
                  {can("finance.write") && (
                    <button className="btn btn-secondary btn-sm" onClick={() => openMonthModal()}>
                      <Plus size={14} /> إضافة شهر
                    </button>
                  )}
                </div>
                {monthly.length === 0 ? (
                  <EmptyState title="لا توجد شهور مالية" subtitle="أضف أول شهر للبدء" />
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>الشهر</th>
                          <th>فلوس البداية</th>
                          <th>الداخل</th>
                          <th>الخارج</th>
                          <th>المتبقي</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthly.map((m) => (
                          <tr
                            key={m.month}
                            className="clickable-row"
                            onClick={() => {
                              setFilterMode("MONTH");
                              setSelectedMonth(m.month);
                            }}
                          >
                            <td><strong>{m.month}</strong></td>
                            <td>{m.planned_budget.toLocaleString()} ج.م</td>
                            <td style={{ color: "var(--brand-cyan)" }}>{m.total_in.toLocaleString()}</td>
                            <td style={{ color: "var(--brand-orange)" }}>{m.total_out.toLocaleString()}</td>
                            <td>
                              <strong>{(m.net_with_budget ?? (m.planned_budget + m.total_in - m.total_out)).toLocaleString()} ج.م</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">ملخص الفعاليات</h3>
                </div>
                {byEvent.length === 0 ? (
                  <EmptyState title="لا توجد فعاليات" subtitle="ستظهر هنا الفعاليات بمجرد إضافتها" />
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>الفعالية</th>
                          <th>البداية</th>
                          <th>الداخل</th>
                          <th>الخارج</th>
                          <th>المؤشر</th>
                        </tr>
                      </thead>
                      <tbody>
                        {byEvent.map((ev) => {
                          const pct = ev.budget_planned > 0 ? Math.min(100, Math.round((ev.actual_out / ev.budget_planned) * 100)) : 0;
                          return (
                            <tr
                              key={ev.event_id}
                              className="clickable-row"
                              onClick={() => {
                                setFilterMode("EVENT");
                                setSelectedEvent(ev.event_id);
                              }}
                            >
                              <td><strong>{ev.event_title}</strong></td>
                              <td>{ev.budget_planned.toLocaleString()}</td>
                              <td style={{ color: "var(--brand-cyan)" }}>{ev.actual_in.toLocaleString()}</td>
                              <td style={{ color: "var(--brand-orange)" }}>{ev.actual_out.toLocaleString()}</td>
                              <td style={{ minWidth: 90 }}>
                                <ProgressBar value={pct} color={ev.is_over_budget ? "#d36125" : "#0ca2d8"} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TRANSACTIONS LEDGER */}
          <div className="card">
            <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
              <div>
                <h3 className="card-title">
                  سجل الأموال الداخلة والخارجة
                  {filterMode === "MONTH" && selectedMonth ? ` — شهر ${selectedMonth}` : ""}
                  {filterMode === "EVENT" && currentEventSummary ? ` — ${currentEventSummary.event_title}` : ""}
                </h3>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  كل عملية موثقة بالنوع (داخل / خارج) والسبب والتاريخ
                </span>
              </div>
              {can("finance.write") && (
                <button className="btn btn-primary btn-sm" onClick={() => openCreateTx("IN")}>
                  <Plus size={14} /> عملية جديدة
                </button>
              )}
            </div>

            {txs.length === 0 ? (
              <EmptyState
                title="لا توجد عمليات مالية مطابقة"
                subtitle="سجّل حركة مالية جديدة (داخل أو خارج) مع كتابة السبب"
                icon={<Wallet size={22} />}
              />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>النوع</th>
                      <th>المبلغ</th>
                      <th>سبب الدخول / الخروج</th>
                      <th>التبعية</th>
                      <th>سجله</th>
                      <th>الحالة</th>
                      {can("finance.write") && <th>إجراء</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {txs.map((t) => (
                      <tr key={t.id} style={{ opacity: t.is_void ? 0.58 : 1 }}>
                        <td>{t.date}</td>
                        <td>
                          <Badge tone={t.type === "IN" ? "cyan" : "orange"}>
                            {t.type === "IN" ? "داخل (+)" : "خارج (−)"}
                          </Badge>
                        </td>
                        <td>
                          <strong>{Number(t.amount).toLocaleString()} ج.م</strong>
                        </td>
                        <td>{t.reason}</td>
                        <td>
                          {t.event_title ? (
                            <Badge tone="violet">فعالية: {t.event_title}</Badge>
                          ) : (
                            <Badge tone="blue">شهر {String(t.date || "").slice(0, 7)}</Badge>
                          )}
                        </td>
                        <td>{t.recorded_by_name}</td>
                        <td>
                          {t.is_void ? (
                            <Badge tone="amber">ملغاة: {t.void_reason}</Badge>
                          ) : (
                            <Badge tone="cyan">فعّالة</Badge>
                          )}
                        </td>
                        {can("finance.write") && (
                          <td>
                            {!t.is_void && (
                              <div style={{ display: "flex", gap: 6 }}>
                                <button className="btn btn-ghost btn-sm" onClick={() => openEditTx(t)} title="تعديل">
                                  <Edit3 size={14} />
                                </button>
                                <button
                                  className="btn btn-danger btn-sm"
                                  onClick={() => setVoidId(t.id)}
                                  title="إلغاء العملية"
                                >
                                  <Ban size={14} />
                                </button>
                              </div>
                            )}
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

      {/* Add / Edit Transaction Modal */}
      <Modal
        open={txModalOpen}
        title={editingTx ? "تعديل الحركة المالية" : "تسجيل أموال داخلة / خارجة"}
        onClose={() => setTxModalOpen(false)}
      >
        <form onSubmit={handleSaveTx}>
          <div className="grid-2">
            <div className="field">
              <label>النوع</label>
              <select className="select" value={txType} onChange={(e) => setTxType(e.target.value as "IN" | "OUT")}>
                <option value="IN">أموال داخلة (IN)</option>
                <option value="OUT">أموال خارجة (OUT)</option>
              </select>
            </div>
            <div className="field">
              <label>المبلغ (ج.م)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                className="input"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>ربط العملية بـ</label>
              <select
                className="select"
                value={txScopeTarget}
                onChange={(e) => {
                  const val = e.target.value as "MONTH" | "EVENT";
                  setTxScopeTarget(val);
                  if (val === "MONTH") setTxEvent("");
                }}
              >
                <option value="MONTH">مالية الشهر</option>
                <option value="EVENT">فعالية محددة</option>
              </select>
            </div>
            <div className="field">
              <label>التاريخ</label>
              <input type="date" className="input" value={txDate} onChange={(e) => setTxDate(e.target.value)} required />
            </div>
          </div>

          {txScopeTarget === "EVENT" && (
            <div className="field">
              <label>اختر الفعالية</label>
              <select className="select" value={txEvent} onChange={(e) => setTxEvent(e.target.value)} required>
                <option value="">اختر الفعالية</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field">
            <label>سبب الدخول أو الخروج (مطلوب)</label>
            <textarea
              className="textarea"
              rows={2}
              minLength={3}
              placeholder={
                txType === "IN"
                  ? "مثال: دعم مالي / رعاية / عائد تذاكر..."
                  : "مثال: شراء مستلزمات / إيجار قاعة / طباعة..."
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
          <button className="btn btn-primary" type="submit">
            {editingTx ? "حفظ التعديلات" : "تسجيل العملية"}
          </button>
        </form>
      </Modal>

      {/* Add / Edit Month Starting Budget Modal */}
      <Modal
        open={monthModalOpen}
        title={editingBudgetId ? `تعديل فلوس بداية شهر ${budgetMonth}` : "إضافة شهر مالي جديد"}
        onClose={() => setMonthModalOpen(false)}
      >
        <form onSubmit={handleSaveMonth}>
          <div className="field">
            <label>الشهر</label>
            <input
              type="month"
              className="input"
              value={budgetMonth}
              onChange={(e) => setBudgetMonth(e.target.value)}
              disabled={Boolean(editingBudgetId)}
              required
            />
          </div>
          <div className="field">
            <label>الفلوس اللي هنبدأ بيها للشهر (ج.م)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="input"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>ملاحظات (اختياري)</label>
            <input
              className="input"
              placeholder="مثال: مخصصات شهر النشاط"
              value={budgetNotes}
              onChange={(e) => setBudgetNotes(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit">
            حفظ الشهر وإضافته للفلتر
          </button>
        </form>
      </Modal>

      {/* Edit Event Starting Budget Modal */}
      <Modal
        open={eventBudgetOpen}
        title={`تحديد فلوس بداية فعالية: ${eventBudgetTarget?.event_title || ""}`}
        onClose={() => setEventBudgetOpen(false)}
      >
        <form onSubmit={handleSaveEventBudget}>
          <div className="field">
            <label>الميزانية المبدئية / الفلوس اللي هنبدأ بيها للفعالية (ج.م)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="input"
              value={eventStartingAmount}
              onChange={(e) => setEventStartingAmount(e.target.value)}
              required
            />
          </div>
          <button className="btn btn-primary" type="submit">
            حفظ الميزانية
          </button>
        </form>
      </Modal>

      {/* Void Transaction Modal */}
      <Modal open={Boolean(voidId)} title="إلغاء العملية المالية" onClose={() => setVoidId(null)}>
        <form onSubmit={handleVoid}>
          <div className="field">
            <label>سبب الإلغاء</label>
            <textarea
              className="textarea"
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              required
            />
          </div>
          <button className="btn btn-danger" type="submit">
            تأكيد الإلغاء
          </button>
        </form>
      </Modal>
    </div>
  );
};
