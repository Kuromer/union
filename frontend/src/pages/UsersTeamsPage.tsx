import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Edit3, KeyRound, Lock, Plus, Search, Snowflake, Trash2, Unlock, Users } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState, LoadingBox, Modal } from "../components/UI";

export const UsersTeamsPage: React.FC = () => {
  const { user, can } = useAuth();
  const isPresident = user?.role === "PRESIDENT";
  const [users, setUsers] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");

  // Create user
  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("MEMBER");
  const [teamId, setTeamId] = useState("");

  // Edit user
  const [editUser, setEditUser] = useState<any>(null);
  const [eFullName, setEFullName] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [ePhone, setEPhone] = useState("");
  const [eRole, setERole] = useState("MEMBER");
  const [eTeam, setETeam] = useState("");
  const [eActive, setEActive] = useState(true);

  // Team create/edit
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<any>(null);
  const [tmCode, setTmCode] = useState("");
  const [tmName, setTmName] = useState("");
  const [tmDesc, setTmDesc] = useState("");

  const [freezeTarget, setFreezeTarget] = useState<any>(null);
  const [freezeReason, setFreezeReason] = useState("");

  const [resetTarget, setResetTarget] = useState<any>(null);
  const [tempPass, setTempPass] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const teamEndpoint = isPresident ? "/teams/?include_inactive=true" : "/teams/";
      const [uRes, tRes] = await Promise.all([apiRequest("/users/"), apiRequest(teamEndpoint)]);
      setUsers(uRes.results || []);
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/users/", {
        method: "POST",
        body: JSON.stringify({
          username,
          email,
          full_name: fullName,
          password,
          role,
          team: role === "PRESIDENT" || role === "VICE_PRESIDENT" ? null : teamId,
        }),
      });
      setCreateOpen(false);
      setUsername("");
      setEmail("");
      setFullName("");
      setPassword("");
      setMsg("تم إنشاء الحساب بنجاح.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openEditUser = (u: any) => {
    setEditUser(u);
    setEFullName(u.full_name || "");
    setEEmail(u.email || "");
    setEPhone(u.phone || "");
    setERole(u.role);
    setETeam(u.team || "");
    setEActive(u.is_active !== false);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setError("");
    try {
      await apiRequest(`/users/${editUser.id}/`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: eFullName,
          email: eEmail,
          phone: ePhone,
          role: eRole,
          team: eRole === "PRESIDENT" || eRole === "VICE_PRESIDENT" ? null : eTeam,
          is_active: eActive,
        }),
      });
      setEditUser(null);
      setMsg("تم تحديث بيانات العضو.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openTeamModal = (tm?: any) => {
    if (tm) {
      setEditingTeam(tm);
      setTmCode(tm.code);
      setTmName(tm.name);
      setTmDesc(tm.description || "");
    } else {
      setEditingTeam(null);
      setTmCode("");
      setTmName("");
      setTmDesc("");
    }
    setTeamModalOpen(true);
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (editingTeam) {
        await apiRequest(`/teams/${editingTeam.id}/`, {
          method: "PATCH",
          body: JSON.stringify({ code: tmCode, name: tmName, description: tmDesc }),
        });
        setMsg("تم تحديث التيم.");
      } else {
        await apiRequest("/teams/", {
          method: "POST",
          body: JSON.stringify({ code: tmCode, name: tmName, description: tmDesc }),
        });
        setMsg("تم إنشاء التيم الجديد.");
      }
      setTeamModalOpen(false);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleTeamActive = async (tm: any) => {
    if (tm.is_active) {
      await apiRequest(`/teams/${tm.id}/`, { method: "DELETE" });
    } else {
      await apiRequest(`/teams/${tm.id}/`, { method: "PATCH", body: JSON.stringify({ is_active: true }) });
    }
    load();
  };

  const handleFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezeTarget) return;
    await apiRequest(`/users/${freezeTarget.id}/freeze/`, {
      method: "POST",
      body: JSON.stringify({ reason: freezeReason }),
    });
    setFreezeTarget(null);
    setFreezeReason("");
    load();
  };

  const handleUnfreeze = async (id: string) => {
    await apiRequest(`/users/${id}/unfreeze/`, { method: "POST" });
    load();
  };

  const handleDeactivateUser = async (id: string) => {
    await apiRequest(`/users/${id}/deactivate/`, { method: "POST" });
    load();
  };

  const handleResetPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/users/${resetTarget.id}/reset-password/`, {
        method: "POST",
        body: JSON.stringify({ temporary_password: tempPass }),
      });
      setResetTarget(null);
      setTempPass("");
      setMsg("تم تعيين كلمة المرور المؤقتة بنجاح.");
    } catch (err: any) {
      setError(err.message);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchesTeam = !teamFilter || u.team === teamFilter;
    const q = userSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      (u.full_name || "").toLowerCase().includes(q) ||
      (u.username || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q);
    return matchesTeam && matchesQuery;
  });

  return (
    <div className="page-stack">
      <div className="card page-header">
        <div className="page-title-wrap">
          <div className="page-icon">
            <Users size={20} color="var(--brand-blue)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>الأعضاء والتيمات</h2>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              استعراض التيمات وإدارة الأعضاء والدخول لتفاصيل كل تيم
            </span>
          </div>
        </div>
        <div className="toolbar">
          {can("team.manage") && (
            <button className="btn btn-secondary" onClick={() => openTeamModal()}>
              <Plus size={16} /> تيم جديد
            </button>
          )}
          {can("user.create") && (
            <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} /> إضافة عضو
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-info">{msg}</div>}
      {loading ? (
        <LoadingBox />
      ) : (
        <>
          <div className="section-heading">
            <span>التيمات ({teams.length})</span>
          </div>
          <div className="grid-4">
            {teams.map((t) => {
              const canEnterTeam =
                user?.role === "PRESIDENT" ||
                user?.role === "VICE_PRESIDENT" ||
                user?.role === "HEAD_HR" ||
                (user?.role !== "MEMBER" && user?.team === t.id) ||
                user?.monitored_team_ids?.includes(t.id);

              return (
                <div
                  key={t.id}
                  className="card"
                  style={{
                    borderTop: `4px solid ${t.is_active ? "var(--brand-violet)" : "var(--brand-orange)"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{t.code}</strong>
                    <Badge tone={t.is_active ? "cyan" : "orange"}>{t.is_active ? "نشط" : "معطل"}</Badge>
                  </div>
                  <div style={{ fontWeight: 700 }}>{t.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", flex: 1 }}>{t.description || "-"}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {canEnterTeam && (
                      <Link to={`/teams/${t.id}`} className="btn btn-primary btn-sm" style={{ flex: 1 }}>
                        دخول للتيم <ArrowLeft size={13} />
                      </Link>
                    )}
                    {can("team.manage") && (
                      <>
                        <button className="btn btn-secondary btn-sm" onClick={() => openTeamModal(t)}>
                          <Edit3 size={13} />
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => toggleTeamActive(t)}>
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="card-header" style={{ flexWrap: "wrap", gap: 12 }}>
              <h3 className="card-title">قائمة الأعضاء ({filteredUsers.length})</h3>
              <div className="toolbar">
                <div style={{ position: "relative" }}>
                  <Search
                    size={15}
                    style={{
                      position: "absolute",
                      right: 11,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--text-muted)",
                    }}
                  />
                  <input
                    className="input"
                    style={{ paddingRight: 34, width: 210 }}
                    placeholder="بحث بالاسم أو البريد..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                  />
                </div>
                <select
                  className="select"
                  style={{ width: 155 }}
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                >
                  <option value="">كل التيمات</option>
                  {teams.map((tm) => (
                    <option key={tm.id} value={tm.id}>تيم {tm.code}</option>
                  ))}
                </select>
              </div>
            </div>
            {filteredUsers.length === 0 ? (
              <EmptyState title="لا يوجد أعضاء مطابقون" subtitle="جرّب تغيير البحث أو تصفية التيم" icon={<Users size={22} />} />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>الاسم</th>
                      <th>الدور</th>
                      <th>التيم</th>
                      <th>الحالة</th>
                      {isPresident && <th>إجراءات الإدارة</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.full_name}</strong>
                        {u.username && <div style={{ fontSize: 12, color: "var(--text-muted)" }}>@{u.username}</div>}
                      </td>
                      <td><Badge tone="orchid">{u.role_display || u.role}</Badge></td>
                      <td>{u.team_code || "-"}</td>
                      <td>
                        {u.is_frozen ? (
                          <Badge tone="orange"><Lock size={12} /> مجمد</Badge>
                        ) : u.is_active === false ? (
                          <Badge tone="amber">معطل</Badge>
                        ) : (
                          <Badge tone="cyan">نشط</Badge>
                        )}
                      </td>
                      {isPresident && (
                        <td>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => openEditUser(u)}>
                              <Edit3 size={13} /> تعديل
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setResetTarget(u)}>
                              <KeyRound size={13} /> كلمة مرور
                            </button>
                            {u.id !== user?.id && (
                              <>
                                {u.is_frozen ? (
                                  <button className="btn btn-cyan btn-sm" onClick={() => handleUnfreeze(u.id)}>
                                    <Unlock size={13} /> فك
                                  </button>
                                ) : (
                                  <button className="btn btn-amber btn-sm" onClick={() => setFreezeTarget(u)}>
                                    <Snowflake size={13} /> تجميد
                                  </button>
                                )}
                                {u.is_active && (
                                  <button className="btn btn-danger btn-sm" onClick={() => handleDeactivateUser(u.id)}>
                                    <Trash2 size={13} /> تعطيل
                                  </button>
                                )}
                              </>
                            )}
                          </div>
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

      {/* Create User Modal */}
      <Modal open={createOpen} title="إنشاء حساب جديد" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate}>
          <div className="grid-2">
            <div className="field">
              <label>الاسم الكامل</label>
              <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label>اسم المستخدم</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required />
            </div>
            <div className="field">
              <label>البريد الإلكتروني</label>
              <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="field">
              <label>كلمة المرور المؤقتة (10+ أحرف)</label>
              <input type="password" className="input" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="field">
              <label>الدور</label>
              <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="MEMBER">عضو (MEMBER)</option>
                <option value="VICE">فايس (VICE)</option>
                <option value="HEAD">هيد (HEAD)</option>
                <option value="CONSULTANT">استشاري (CONSULTANT)</option>
                <option value="HR_MONITOR">مراقب HR (HR_MONITOR)</option>
                <option value="HEAD_HR">Head HR</option>
                <option value="VICE_PRESIDENT">نائب الرئيس</option>
              </select>
            </div>
            <div className="field">
              <label>التيم</label>
              <select className="select" value={teamId} onChange={(e) => setTeamId(e.target.value)} required={role !== "VICE_PRESIDENT"}>
                <option value="">اختر التيم</option>
                {teams.filter((t) => t.is_active).map((t) => (
                  <option key={t.id} value={t.id}>{t.code} - {t.name}</option>
                ))}
              </select>
            </div>
          </div>
          <button className="btn btn-primary" type="submit">إنشاء الحساب</button>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal open={Boolean(editUser)} title={`تعديل بيانات: ${editUser?.full_name || ""}`} onClose={() => setEditUser(null)}>
        <form onSubmit={handleSaveEditUser}>
          <div className="grid-2">
            <div className="field">
              <label>الاسم الكامل</label>
              <input className="input" value={eFullName} onChange={(e) => setEFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label>البريد الإلكتروني</label>
              <input type="email" className="input" value={eEmail} onChange={(e) => setEEmail(e.target.value)} required />
            </div>
            <div className="field">
              <label>الهاتف</label>
              <input className="input" value={ePhone} onChange={(e) => setEPhone(e.target.value)} />
            </div>
            <div className="field">
              <label>الدور</label>
              <select className="select" value={eRole} onChange={(e) => setERole(e.target.value)}>
                <option value="MEMBER">عضو (MEMBER)</option>
                <option value="VICE">فايس (VICE)</option>
                <option value="HEAD">هيد (HEAD)</option>
                <option value="CONSULTANT">استشاري (CONSULTANT)</option>
                <option value="HR_MONITOR">مراقب HR</option>
                <option value="HEAD_HR">Head HR</option>
                <option value="VICE_PRESIDENT">نائب الرئيس</option>
                <option value="PRESIDENT">رئيس الاتحاد</option>
              </select>
            </div>
            <div className="field">
              <label>التيم</label>
              <select className="select" value={eTeam} onChange={(e) => setETeam(e.target.value)} disabled={eRole === "PRESIDENT" || eRole === "VICE_PRESIDENT"}>
                <option value="">بدون تيم</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.code} - {t.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>تفعيل الحساب</label>
              <select className="select" value={eActive ? "true" : "false"} onChange={(e) => setEActive(e.target.value === "true")}>
                <option value="true">نشط</option>
                <option value="false">معطل</option>
              </select>
            </div>
          </div>
          <button className="btn btn-primary" type="submit">حفظ التعديلات</button>
        </form>
      </Modal>

      {/* Create / Edit Team Modal */}
      <Modal open={teamModalOpen} title={editingTeam ? `تعديل تيم ${editingTeam.code}` : "إنشاء تيم جديد"} onClose={() => setTeamModalOpen(false)}>
        <form onSubmit={handleSaveTeam}>
          <div className="grid-2">
            <div className="field">
              <label>كود التيم (مثال: Media)</label>
              <input className="input" value={tmCode} onChange={(e) => setTmCode(e.target.value)} required />
            </div>
            <div className="field">
              <label>اسم التيم</label>
              <input className="input" value={tmName} onChange={(e) => setTmName(e.target.value)} required />
            </div>
          </div>
          <div className="field">
            <label>وصف التيم</label>
            <textarea className="textarea" rows={3} value={tmDesc} onChange={(e) => setTmDesc(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit">{editingTeam ? "حفظ التعديلات" : "إنشاء التيم"}</button>
        </form>
      </Modal>

      <Modal open={Boolean(freezeTarget)} title={`تجميد حساب: ${freezeTarget?.full_name || ""}`} onClose={() => setFreezeTarget(null)}>
        <form onSubmit={handleFreeze}>
          <div className="field">
            <label>سبب التجميد (إجباري)</label>
            <textarea className="textarea" rows={3} value={freezeReason} onChange={(e) => setFreezeReason(e.target.value)} required />
          </div>
          <button className="btn btn-danger" type="submit">تأكيد التجميد الفوري</button>
        </form>
      </Modal>

      <Modal open={Boolean(resetTarget)} title={`كلمة مرور مؤقتة: ${resetTarget?.full_name || ""}`} onClose={() => setResetTarget(null)}>
        <form onSubmit={handleResetPass}>
          <div className="field">
            <label>كلمة المرور المؤقتة (10+ أحرف)</label>
            <input type="password" className="input" minLength={10} value={tempPass} onChange={(e) => setTempPass(e.target.value)} required />
          </div>
          <button className="btn btn-primary" type="submit">حفظ</button>
        </form>
      </Modal>
    </div>
  );
};
