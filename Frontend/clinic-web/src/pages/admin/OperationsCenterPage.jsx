import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellRing, CheckCircle2, ChevronRight, Headphones, Pencil, RefreshCw, Send, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import { OperationsApi } from "../../api/OperationsApi";
import { createOperationsConnection } from "../../services/operationsRealtime";
import "./OperationsCenterPage.css";

const STATUS = { NEW: "Mới", IN_PROGRESS: "Đang xử lý", RESOLVED: "Đã xử lý" };
const PRIORITY = { NORMAL: "Bình thường", HIGH: "Gấp", URGENT: "Khẩn cấp" };
const CATEGORY = { HO_TRO: "Cần hướng dẫn", LOI_HE_THONG: "Lỗi hệ thống", DU_LIEU: "Sai dữ liệu" };
const emptyForm = { title: "", message: "", severity: "INFO", targetType: "ALL", targetRole: "", targetUserId: "" };
const formatTime = (value) => value ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "";

export default function OperationsCenterPage() {
  const [tab, setTab] = useState("support");
  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [sent, setSent] = useState([]);
  const [targets, setTargets] = useState({ users: [], roles: [] });
  const [diagnostics, setDiagnostics] = useState([]);
  const [note, setNote] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const detailPanel = useRef(null);

  const load = useCallback(async () => {
    try {
      const [supportRows, sentRows, targetRows] = await Promise.all([OperationsApi.supportRequests(), OperationsApi.sentNotifications(), OperationsApi.targets()]);
      setTickets(supportRows); setSent(sentRows); setTargets(targetRows);
      setSelectedId((id) => supportRows.some((x) => x.id === id) ? id : supportRows[0]?.id || null);
    } catch { toast.error("Không tải được dữ liệu vận hành.", { containerId: "app-global" }); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const connection = createOperationsConnection();
    connection.on("SupportCreated", (item) => { toast.info(`Có yêu cầu hỗ trợ mới #${item.id}.`, { containerId: "app-global" }); load(); });
    connection.on("NotificationChanged", load);
    connection.start().catch(() => {});
    return () => { connection.stop().catch(() => {}); };
  }, [load]);

  const selected = useMemo(() => tickets.find((x) => x.id === selectedId), [tickets, selectedId]);
  useEffect(() => {
    setNote(selected?.adminNote || "");
    if (selected?.id) OperationsApi.diagnostics(selected.id).then(setDiagnostics).catch(() => setDiagnostics([]));
  }, [selected?.id, selected?.adminNote]);

  const selectTicket = (id) => {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 980px)").matches) {
      detailPanel.current?.focus({ preventScroll: true });
      detailPanel.current?.scrollIntoView({ block: "start" });
    }
  };

  const updateTicket = async (status) => {
    if (!selected) return;
    try { await OperationsApi.updateSupport(selected.id, { status, adminNote: note }); await load(); toast.success("Đã cập nhật yêu cầu hỗ trợ.", { containerId: "app-global" }); }
    catch { toast.error("Không cập nhật được yêu cầu.", { containerId: "app-global" }); }
  };

  const saveNotification = async (event) => {
    event.preventDefault();
    const payload = { title: form.title, message: form.message, severity: form.severity,
      targetRole: form.targetType === "ROLE" ? form.targetRole : null,
      targetUserId: form.targetType === "USER" ? Number(form.targetUserId) : null };
    try {
      if (editingId) await OperationsApi.updateNotification(editingId, payload); else await OperationsApi.sendNotification(payload);
      toast.success(editingId ? "Đã cập nhật thông báo." : "Đã gửi thông báo realtime.", { containerId: "app-global" });
      setEditingId(null); setForm(emptyForm); await load();
    } catch (error) { toast.error(error.response?.data?.message || "Không lưu được thông báo.", { containerId: "app-global" }); }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setForm({ title: item.title, message: item.message, severity: item.severity || "INFO",
      targetType: item.targetUserId ? "USER" : item.targetRole ? "ROLE" : "ALL",
      targetRole: item.targetRole || "", targetUserId: item.targetUserId ? String(item.targetUserId) : "" });
  };

  const confirmDelete = async () => {
    try { await OperationsApi.deleteNotification(deleteItem.id); setDeleteItem(null); await load(); toast.success("Đã xóa thông báo.", { containerId: "app-global" }); }
    catch { toast.error("Không xóa được thông báo.", { containerId: "app-global" }); }
  };

  return (
    <section className="ops-page">
      <header className="ops-page-header">
        <div>
          <h1>Trung tâm vận hành</h1>
          <p>Theo dõi hỗ trợ và quản lý thông báo nội bộ.</p>
        </div>
        <button type="button" onClick={load} className="ops-button">
          <RefreshCw size={16} aria-hidden="true" /> Làm mới
        </button>
      </header>

      <nav className="ops-tabs" aria-label="Nội dung vận hành">
        <Tab active={tab === "support"} onClick={() => setTab("support")} icon={Headphones}
          label="Yêu cầu hỗ trợ" count={tickets.filter(ticket => ticket.status !== "RESOLVED").length} />
        <Tab active={tab === "notice"} onClick={() => setTab("notice")} icon={BellRing}
          label="Thông báo" count={sent.length} />
      </nav>

      {tab === "support" ? (
        <div className="ops-workspace ops-workspace--support">
          <section className="ops-panel" aria-labelledby="ops-ticket-list-title">
            <header className="ops-panel-header">
              <h2 id="ops-ticket-list-title">Danh sách yêu cầu</h2>
            </header>
            <div className="ops-panel-scroll ops-ticket-scroll">
              {tickets.length ? (
                <ul className="ops-tickets">
                  {tickets.map(ticket => (
                    <li key={ticket.id}>
                      <button type="button" className="ops-ticket" onClick={() => selectTicket(ticket.id)}
                        aria-pressed={selectedId === ticket.id} aria-controls="ops-ticket-details">
                        <span className="ops-ticket-name">{ticket.subject || ticket.requesterName || ticket.requesterUsername}</span>
                        <span className="ops-ticket-meta">
                          {ticket.requesterName || ticket.requesterUsername} · #{ticket.id} · {formatTime(ticket.createdAt)}
                        </span>
                        <span className="ops-badges">
                          <Category value={ticket.category} />
                          <Priority value={ticket.priority} />
                          <Status value={ticket.status} />
                        </span>
                        <ChevronRight className="ops-ticket-arrow" size={18} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <Empty text="Chưa có yêu cầu hỗ trợ." />}
            </div>
          </section>

          <section id="ops-ticket-details" className="ops-panel" aria-label="Chi tiết yêu cầu" ref={detailPanel} tabIndex={-1}>
            {selected ? (
              <>
                <header className="ops-panel-header ops-detail-header">
                  <div className="ops-detail-title">
                    <div className="ops-badges">
                      <Category value={selected.category} />
                      <Priority value={selected.priority} />
                      <Status value={selected.status} />
                    </div>
                    <h2>{selected.subject}</h2>
                    <p>{selected.requesterName} ({selected.requesterUsername})</p>
                  </div>
                  <div className="ops-actions">
                    <button type="button" className="ops-button" onClick={() => updateTicket("IN_PROGRESS")}>Tiếp nhận</button>
                    <button type="button" className="ops-button ops-button--complete" onClick={() => updateTicket("RESOLVED")}>
                      <CheckCircle2 size={16} aria-hidden="true" /> Hoàn tất
                    </button>
                  </div>
                </header>
                <div className="ops-panel-scroll ops-panel-body">
                  <dl className="ops-info">
                    <Info label="Mô tả" value={selected.description} wide />
                    <Info label="Màn hình" value={selected.route || "Không xác định"} />
                    <Info label="Thời gian" value={formatTime(selected.createdAt)} />
                    <Info label="Trình duyệt" value={selected.userAgent || "Không có"} wide small />
                  </dl>

                  <div className="ops-detail-section">
                    <Field label="Phản hồi / ghi chú xử lý">
                      <textarea rows={3} value={note} onChange={event => setNote(event.target.value)} className="control" />
                    </Field>
                    <div className="ops-note-action">
                      <button type="button" className="ops-button" onClick={() => updateTicket(selected.status)}>Lưu ghi chú</button>
                    </div>
                  </div>

                  <div className="ops-detail-section">
                    <h3>Audit gần đây</h3>
                    {diagnostics.length ? (
                      <ul className="ops-audit">
                        {diagnostics.map((row, index) => (
                          <li key={index}>
                            <span>{row.source}</span>
                            <span>{row.action} · {row.target}</span>
                            <time>{formatTime(row.time)}</time>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="ops-empty-note">Không có audit liên quan.</p>}
                  </div>
                </div>
              </>
            ) : <Empty text="Chọn một yêu cầu để xem chi tiết." />}
          </section>
        </div>
      ) : (
        <div className="ops-workspace ops-workspace--notice">
          <form onSubmit={saveNotification} className="ops-panel" aria-labelledby="ops-compose-title">
            <header className="ops-panel-header ops-panel-heading">
              <div>
                <h2 id="ops-compose-title">{editingId ? `Sửa thông báo #${editingId}` : "Soạn thông báo"}</h2>
                <p>Nội dung sẽ được đẩy realtime tới người nhận.</p>
              </div>
              {editingId && (
                <button type="button" className="ops-button ops-button--icon" aria-label="Hủy chỉnh sửa" title="Hủy chỉnh sửa"
                  onClick={() => { setEditingId(null); setForm(emptyForm); }}>
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </header>
            <div className="ops-panel-scroll ops-panel-body ops-form-fields">
              <Field label="Tiêu đề">
                <input required value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} className="control" />
              </Field>
              <Field label="Nội dung">
                <textarea required rows={5} value={form.message} onChange={event => setForm({ ...form, message: event.target.value })} className="control" />
              </Field>
              <div className="ops-form-grid">
                <Field label="Mức độ">
                  <select value={form.severity} onChange={event => setForm({ ...form, severity: event.target.value })} className="control">
                    <option value="INFO">Thông tin</option>
                    <option value="WARNING">Cảnh báo</option>
                    <option value="URGENT">Khẩn cấp</option>
                  </select>
                </Field>
                <Field label="Đối tượng">
                  <select value={form.targetType} onChange={event => setForm({ ...form, targetType: event.target.value })} className="control">
                    <option value="ALL">Tất cả</option>
                    <option value="ROLE">Theo vai trò</option>
                    <option value="USER">Một người</option>
                  </select>
                </Field>
              </div>
              {form.targetType === "ROLE" && (
                <Field label="Vai trò">
                  <select required value={form.targetRole} onChange={event => setForm({ ...form, targetRole: event.target.value })} className="control">
                    <option value="">Chọn vai trò</option>
                    {targets.roles.map(role => <option key={role}>{role}</option>)}
                  </select>
                </Field>
              )}
              {form.targetType === "USER" && (
                <Field label="Người nhận">
                  <select required value={form.targetUserId} onChange={event => setForm({ ...form, targetUserId: event.target.value })} className="control">
                    <option value="">Chọn người dùng</option>
                    {targets.users.map(user => <option key={user.id} value={user.id}>{user.hoTen} ({user.tenDangNhap})</option>)}
                  </select>
                </Field>
              )}
              <div className="ops-form-action">
                <button type="submit" className="ops-button ops-button--primary">
                  <Send size={16} aria-hidden="true" /> {editingId ? "Lưu thay đổi" : "Gửi thông báo"}
                </button>
              </div>
            </div>
          </form>

          <section className="ops-panel" aria-labelledby="ops-sent-title">
            <header className="ops-panel-header">
              <h2 id="ops-sent-title">Thông báo đã gửi</h2>
            </header>
            <div className="ops-panel-scroll ops-panel-body">
              {sent.length ? (
                <ul className="ops-notices">
                  {sent.map(item => (
                    <li key={item.id}>
                      <article className="ops-notice">
                        <div className="ops-notice-heading">
                          <h3>{item.title}</h3>
                          <Priority value={item.severity === "URGENT" ? "URGENT" : item.severity === "WARNING" ? "HIGH" : "NORMAL"} />
                        </div>
                        <p className="ops-notice-message">{item.message}</p>
                        <p className="ops-notice-meta">
                          {item.targetUserId ? `Người dùng #${item.targetUserId}` : item.targetRole ? `Vai trò: ${item.targetRole}` : "Tất cả người dùng"} · {formatTime(item.createdAt)}
                        </p>
                        <div className="ops-actions ops-notice-actions">
                          <button type="button" className="ops-button ops-button--icon" title="Sửa"
                            aria-label={`Sửa thông báo ${item.title}`} onClick={() => startEdit(item)}>
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                          <button type="button" className="ops-button ops-button--icon ops-button--remove" title="Xóa"
                            aria-label={`Xóa thông báo ${item.title}`} onClick={() => setDeleteItem(item)}>
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    </li>
                  ))}
                </ul>
              ) : <Empty text="Chưa gửi thông báo nào." />}
            </div>
          </section>
        </div>
      )}

      {deleteItem && (
        <div className="ops-dialog-backdrop">
          <div className="ops-dialog" role="dialog" aria-modal="true" aria-labelledby="ops-delete-title"
            onKeyDown={event => { if (event.key === "Escape") setDeleteItem(null); }}>
            <h2 id="ops-delete-title">Xóa thông báo?</h2>
            <p>Thông báo “{deleteItem.title}” sẽ biến mất khỏi danh sách của người dùng. Thao tác này không thể hoàn tác.</p>
            <div className="ops-actions">
              <button type="button" className="ops-button" autoFocus onClick={() => setDeleteItem(null)}>Hủy</button>
              <button type="button" className="ops-button ops-button--danger" onClick={confirmDelete}>Xóa thông báo</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Tab({ active, onClick, icon: Icon, label, count }) {
  return (
    <button type="button" className="ops-tab" onClick={onClick} aria-pressed={active}>
      <Icon size={17} aria-hidden="true" />
      {label}
      <span>{count}</span>
    </button>
  );
}

function Status({ value }) {
  const tone = value === "RESOLVED" ? "success" : value === "IN_PROGRESS" ? "warning" : "blue";
  return <span className={`ops-badge ops-badge--${tone}`}>{STATUS[value] || value}</span>;
}

function Priority({ value }) {
  const tone = value === "URGENT" ? "danger" : value === "HIGH" ? "warning" : "neutral";
  return <span className={`ops-badge ops-badge--${tone}`}>{PRIORITY[value] || value}</span>;
}

function Category({ value }) {
  const tone = value === "LOI_HE_THONG" ? "danger" : value === "DU_LIEU" ? "violet" : "blue";
  return <span className={`ops-badge ops-badge--${tone}`}>{CATEGORY[value] || value}</span>;
}

function Info({ label, value, wide, small }) {
  return (
    <div className={wide ? "ops-info-wide" : undefined}>
      <dt>{label}</dt>
      <dd className={small ? "ops-info-small" : undefined}>{value}</dd>
    </div>
  );
}

function Empty({ text }) {
  return <p className="ops-empty">{text}</p>;
}

function Field({ label, children }) {
  return <label className="ops-field">{label}{children}</label>;
}
