import { API_ORIGIN } from "../api/apiBase";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, CalendarClock, CheckCircle, ChevronRight, ClipboardList, Clock, Coins, FileText,
  FlaskConical, History, Info, Layers, Lock, Pencil, Receipt, RotateCw, Search, SlidersHorizontal,
  Tag, Target, UserX, Wallet, X,
} from "lucide-react";
import axios from "axios";
import "./PoliciesPage.css";

async function request(path = "", data, method = data ? "PUT" : "GET") {
  // Use the same token order as the route guard, including session-only logins.
  let token = localStorage.getItem("access_token") || localStorage.getItem("token") || localStorage.getItem("jwt") ||
    sessionStorage.getItem("access_token") || sessionStorage.getItem("token");
  if (!token) {
    const user = JSON.parse(localStorage.getItem("userInfo") || sessionStorage.getItem("userInfo") || "{}");
    token = user?.accessToken || user?.token || user?.jwt || user?.access_token;
  }
  const response = await axios({
    url: `${API_ORIGIN}/api/chinh-sach` + path,
    method, data, timeout: 15000, headers: token ? { Authorization: "Bearer " + token } : {},
  });
  return response.data;
}

const formatDay = value => value ? value.split("-").reverse().join("/") : "Mặc định";
const nameOf = value => value ? "Bật" : "Tắt";
const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
function errorText(error) {
  const response = error.response;
  if (response?.status === 401) return "Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại.";
  if (response?.status === 403) return "Tài khoản không có quyền thực hiện thao tác này.";
  if (response?.status === 404 && !response.data?.message)
    return "Máy chủ chưa có API Chính sách. Vui lòng kiểm tra phiên bản backend đang chạy.";
  if (response?.data?.message) return response.data.message;
  if (response) return `Máy chủ không xử lý được yêu cầu chính sách (HTTP ${response.status}). Vui lòng thử lại.`;
  if (error.code === "ECONNABORTED") return "Máy chủ phản hồi quá chậm. Vui lòng thử lại.";
  return "Không thể kết nối với dịch vụ chính sách. Vui lòng thử lại.";
}

const icons = {
  CS01: [CalendarClock, "blue"], CS02: [Wallet, "teal"], CS03: [Tag, "blue"],
  CS04: [FlaskConical, "orange"], CS05: [Receipt, "purple"], CS06: [Coins, "teal"],
  CS07: [UserX, "orange"], CS08: [Layers, "blue"],
};

function PolicyIcon({ code }) {
  const [Icon, tone] = icons[code] || [FileText, "blue"];
  return <span className={"pol-icon pol-" + tone} aria-hidden="true"><Icon /></span>;
}

const status = item => item.dangApDung ? "Đang áp dụng" : "Đang tắt";
function Dot({ item }) {
  return <span className={"pol-dot" + (item.dangApDung ? "" : " off")} title={status(item)} aria-hidden="true" />;
}

function PolicyList({ items, rows, filters, setFilters, selected, choose }) {
  const [open, setOpen] = useState(false);
  const update = patch => setFilters({ ...filters, ...patch });
  const count = Number(!!filters.group) + Number(!!filters.state);
  return <section className="pol-list pol-panel" aria-label="Danh sách chính sách">
    <div className="pol-tools">
      <h2>Danh sách chính sách <span>{rows.length}</span></h2>
      <div className="pol-search">
        <label><Search size={20} />
          <input type="search" placeholder="Tìm mã, tên chính sách…" aria-label="Tìm chính sách"
            value={filters.query} onChange={e => update({ query: e.target.value })} />
        </label>
        <button className="pol-button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={18} /> Bộ lọc{count ? " (" + count + ")" : ""}
        </button>
      </div>
      {open && <div className="pol-filter">
        <select aria-label="Nghiệp vụ" value={filters.group} onChange={e => update({ group: e.target.value })}>
          <option value="">Tất cả nghiệp vụ</option>
          {[...new Set(items.map(x => x.nghiepVu))].map(g => <option key={g}>{g}</option>)}
        </select>
        <select aria-label="Trạng thái" value={filters.state} onChange={e => update({ state: e.target.value })}>
          <option value="">Tất cả trạng thái</option><option value="on">Đang áp dụng</option>
          <option value="off">Đang tắt</option><option value="scheduled">Có lịch thay đổi</option>
          <option value="editable">Cho phép chỉnh sửa</option><option value="fixed">Cố định</option>
        </select>
      </div>}
      {!!count && <button className="pol-link pol-reset" onClick={() => update({ group: "", state: "" })}>Xóa bộ lọc</button>}
    </div>
    <div className="pol-rows">
      {rows.map(item => <button key={item.ma} type="button" className="pol-row" data-policy={item.ma}
        aria-current={selected === item.ma ? "true" : undefined} onClick={() => choose(item.ma)}>
        <PolicyIcon code={item.ma} />
        <span className="pol-name"><strong>{item.ten}</strong>
          <span><span>{item.ma}</span> · {item.nghiepVu}</span>
          {item.ngayCho && <small>{nameOf(item.giaTriCho)} từ {formatDay(item.ngayCho)}</small>}
        </span>
        {!item.choPhepTat && <Lock size={16} aria-label="Cố định" />}
        <Dot item={item} /><span className="sr-only">{status(item)}</span>
        <ChevronRight className="pol-next" size={21} />
      </button>)}
      {!rows.length && <div className="pol-empty"><Search />Không tìm thấy chính sách phù hợp.
        <button className="pol-link" onClick={() => setFilters(initialFilters)}>Xóa tìm kiếm và bộ lọc</button>
      </div>}
    </div>
  </section>;
}

function PolicyBody({ item }) {
  const rules = item.xuLy?.split(/(?<=\.)\s+/).filter(Boolean) || [];
  return <>
    <dl className="pol-facts">
      <div><dt>Trạng thái</dt><dd className={item.dangApDung ? "pol-green" : ""}><Dot item={item} />{status(item)}</dd></div>
      <div><dt>Ngày hiệu lực</dt><dd>{formatDay(item.ngayHieuLuc)}</dd></div>
      <div><dt>Cập nhật bởi</dt><dd>{item.capNhatBoi || "Hệ thống"}</dd></div>
    </dl>
    {item.ngayCho && <div className="pol-message"><CalendarClock />Đã đặt lịch {nameOf(item.giaTriCho).toLowerCase()} từ {formatDay(item.ngayCho)}.</div>}
    <div className="pol-rules">
      <section><Target /><div><h3>Mục đích</h3><p>{item.mucDich}</p></div></section>
      <section><Layers /><div><h3>Điều kiện áp dụng</h3><p>{item.dieuKien}</p></div></section>
      <section><ClipboardList /><div><h3>Quy định xử lý</h3>
        {rules.length > 1 ? <ul>{rules.map(text => <li key={text}>{text}</li>)}</ul> : <p>{item.xuLy}</p>}
      </div></section>
      {!item.choPhepTat && <section><Lock /><div><h3>Chính sách cố định</h3><p>{item.thamSo}</p></div></section>}
    </div>
    {item.thongBao && <div className="pol-message pol-warning"><Info />
      <div><h4>Thông báo khi bị chặn</h4><p>{item.thongBao}</p></div>
    </div>}
  </>;
}

function ChangeLog({ code }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    request("/" + code + "/lich-su").then(result => { if (current) setRows(result); })
      .catch(e => { if (current) setError(errorText(e)); });
    return () => { current = false; };
  }, [code]);
  if (error) return <p role="alert" className="pol-message pol-error">{error}</p>;
  if (!rows) return <p className="pol-empty">Đang tải lịch sử…</p>;
  if (!rows.length) return <div className="pol-empty"><History />Chưa có thay đổi cho {code}.</div>;
  return <ol className="pol-timeline">{rows.map(row => <li key={row.phienBan}>
    <span className="pol-event"><Clock size={18} /></span>
    <div className="pol-event-title"><h3>{row.thaoTac}</h3><time dateTime={row.thoiDiem}>{new Date(row.thoiDiem).toLocaleString("vi-VN")}</time></div>
    <p>{row.hoTen} · #{row.nguoiThayDoi}</p>
    <div className="pol-comparison">
      <span>{nameOf(row.giaTriCu)} · {formatDay(row.ngayCu)}</span><ChevronRight size={18} />
      <strong>{nameOf(row.giaTriMoi)} · {formatDay(row.ngayHieuLuc)}</strong>
    </div>
    <p className="pol-reason">{row.lyDo}</p>
  </li>)}</ol>;
}

function PolicyDialog({ children, busy, close }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (element.showModal) element.showModal();
    else element.setAttribute("open", "");
    return () => element.close?.();
  }, []);
  return <dialog ref={dialog} aria-labelledby="pol-edit" className="pol-editor"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    {children}
  </dialog>;
}

function PolicyEditor({ item, today, close, saved, refresh }) {
  const [enabled, setEnabled] = useState(item.giaTriCho ?? item.dangApDung);
  const [date, setDate] = useState(item.ngayCho || today);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const cancel = !!item.ngayCho && enabled === item.dangApDung;
  const unchanged = enabled === item.dangApDung ? !cancel : enabled === item.giaTriCho && date === item.ngayCho;
  const save = async e => {
    e.preventDefault();
    if (busy || unchanged || conflict) return;
    if (!reason.trim()) return setError("Vui lòng nhập lý do thay đổi.");
    setBusy(true); setError("");
    try {
      const result = await request("/" + item.ma, {
        dangApDung: enabled, ngayHieuLuc: cancel ? today : date, lyDo: reason.trim(), phienBan: item.phienBan,
      });
      await saved(result.message);
    } catch (err) {
      setConflict(err.response?.status === 409);
      setError(errorText(err)); setBusy(false);
    }
  };
  return <PolicyDialog busy={busy} close={close}>
    <form onSubmit={save}>
      <div className="pol-edit-heading"><div><h2 id="pol-edit">Chỉnh sửa chính sách</h2>
        <p>{item.ma} · {item.ten}</p></div>
        <button type="button" disabled={busy} aria-label="Đóng" onClick={close}><X /></button>
      </div>
      <div className="pol-fields">
        {item.ngayCho && <div className="pol-message"><CalendarClock />
          <div>Đã đặt lịch {nameOf(item.giaTriCho).toLowerCase()} từ {formatDay(item.ngayCho)}.
            <button type="button" className="pol-link" onClick={() => { setEnabled(item.dangApDung); setDate(today); }}>Hủy lịch này</button>
          </div></div>}
        <div className="pol-settings">
          <label>Khám lại trong ngày
            <select value={String(enabled)} onChange={e => { setEnabled(e.target.value === "true"); setError(""); }}>
              <option value="true">Bật</option><option value="false">Tắt</option>
            </select>
          </label>
          <label>Ngày hiệu lực<input required type="date" min={today} disabled={cancel} value={cancel ? today : date}
            onChange={e => setDate(e.target.value)} /></label>
        </div>
        <div className="pol-message"><Info /><div><b>{cancel ? "Giữ trạng thái hiện tại" : unchanged ? "Quy định hiện tại" :
          date > today ? "Từ " + formatDay(date) : "Áp dụng ngay khi lưu"}</b>
          <p>{cancel ? "Lịch thay đổi sẽ được hủy. Lý do hủy được lưu trong lịch sử." :
            enabled ? "Chỉ tạo thêm lượt khi hồ sơ trước đã hoàn tất và có lý do khám lại." :
            "Không thể tạo thêm lượt sau khi người bệnh đã khám xong trong ngày, kể cả khi có lý do."}</p></div></div>
        <label>Lý do thay đổi <span aria-hidden="true">*</span>
          <textarea rows={3} maxLength={300} aria-required="true" value={reason} placeholder="Ghi rõ lý do để đối soát sau này"
            onChange={e => { setReason(e.target.value); if (!conflict) setError(""); }} />
          <small>{reason.length}/300</small>
        </label>
        {error && <div role="alert" className="pol-message pol-error">{error}</div>}
      </div>
      <div className="pol-actions">
        <button type="button" className="pol-button" disabled={busy} onClick={close}>Đóng</button>
        {conflict ? <button type="button" className="pol-button primary" onClick={refresh}>Tải lại</button> :
          <button className="pol-button primary" disabled={busy || unchanged} type="submit">
            {busy ? "Đang lưu…" : cancel ? "Hủy lịch thay đổi" : date > today ? "Đặt lịch thay đổi" : "Lưu thay đổi"}
          </button>}
      </div>
    </form>
  </PolicyDialog>;
}

const initialFilters = { query: "", group: "", state: "" };
function matches(item, { query, group, state }) {
  if (group && item.nghiepVu !== group) return false;
  const states = { on: item.dangApDung, off: !item.dangApDung, scheduled: !!item.ngayCho,
    fixed: !item.choPhepTat, editable: item.choPhepTat };
  return (!state || states[state]) &&
    normalize([item.ma, item.ten, item.nghiepVu, item.quyTac].join(" ")).includes(normalize(query.trim()));
}

export default function PoliciesPage({ staff = false }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState("");
  const [filters, setFilters] = useState(initialFilters);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [history, setHistory] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const panel = useRef(null);
  const reload = useCallback(async () => {
    setError(""); setLoading(true);
    try { setData(await request()); }
    catch (err) { setError(errorText(err)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  const refresh = () => { setEditing(false); setNotice(""); reload(); };
  const install = async () => {
    if (loading) return;
    setLoading(true);
    try { await request("/khoi-tao", undefined, "POST"); await reload(); }
    catch (err) { setError(errorText(err)); setLoading(false); }
    finally { setInstalling(false); }
  };
  const admin = !staff && data?.quanTri;
  const items = data?.items || [];
  const rows = items.filter(item => matches(item, filters));
  const item = rows.find(x => x.ma === selected) || rows[0];
  const canManage = admin && data.sanSang;
  const choose = code => {
    setSelected(code); setHistory(false); setMobileDetail(true); setNotice("");
    if (panel.current) panel.current.scrollTop = 0;
  };
  const saved = async message => {
    setEditing(false); setNotice(message); setHistory(false);
    setSelected(item.ma); setFilters(initialFilters);
    await reload();
  };
  return <div className={"pol-page" + (staff ? " pol-staff" : "") + (mobileDetail && item ? " pol-mobile-detail" : "")}>
    {staff && <Link className="pol-link" to="/dashboard"><ArrowLeft size={17} /> Trang nhân viên</Link>}
    <div className="pol-title">
      <div><h1>Chính sách nghiệp vụ</h1>
        <p>{admin ? "Tra cứu quy định và quản lý thay đổi áp dụng tại phòng khám." : "Tra cứu quy định đang áp dụng tại phòng khám."}</p>
      </div>
      <button type="button" className="pol-button" aria-label="Làm mới" disabled={loading} onClick={refresh}>
        <RotateCw size={20} /><span>Làm mới</span>
      </button>
    </div>
    {error && <div className="pol-message pol-error" role="alert">{error}<button className="pol-link" onClick={refresh}>Thử lại</button></div>}
    {notice && <div className="pol-message pol-success" role="status"><CheckCircle />{notice}
      <button aria-label="Đóng thông báo" onClick={() => setNotice("")}><X size={18} /></button></div>}
    {admin && !data.sanSang && <div className="pol-message pol-install"><Info />
      <span>Đang dùng chính sách mặc định. Kích hoạt cấu hình để lưu thay đổi và theo dõi lịch sử.</span>
      <button className="pol-link" disabled={loading} onClick={() => setInstalling(true)}>Kích hoạt cấu hình</button>
    </div>}
    {installing && admin && !data.sanSang && <PolicyDialog busy={loading} close={() => setInstalling(false)}>
      <div className="pol-edit-heading"><h2 id="pol-edit">Kích hoạt cấu hình chính sách</h2></div>
      <div className="pol-fields">
        <p>Hệ thống sẽ tạo hai bảng để lưu cấu hình và lịch sử trong cơ sở dữ liệu phòng khám đang kết nối.</p>
        <div className="pol-message"><Info /><p>Giữ nguyên hồ sơ, hóa đơn và các quy định đang áp dụng. Chỉ quản trị viên có thể chỉnh sửa chính sách được phép cấu hình.</p></div>
      </div>
      <div className="pol-actions">
        <button className="pol-button" disabled={loading} onClick={() => setInstalling(false)}>Để sau</button>
        <button className="pol-button primary" disabled={loading} onClick={install}>{loading ? "Đang kích hoạt…" : "Xác nhận kích hoạt"}</button>
      </div>
    </PolicyDialog>}
    {!data && loading && <p className="pol-empty">Đang tải chính sách…</p>}
    {data && <div className="pol-workspace">
      <PolicyList {...{ items, rows, filters, choose }} selected={item?.ma}
        setFilters={next => { setFilters(next); setMobileDetail(false); setHistory(false); }} />
      <section className="pol-panel pol-detail" ref={panel} key={item?.ma} aria-label="Chi tiết chính sách">
        {item ? <>
          <button className="pol-link pol-back" onClick={() => setMobileDetail(false)}><ArrowLeft size={18} /> Danh sách chính sách</button>
          <div className="pol-head">
            <PolicyIcon code={item.ma} />
            <div><h2>{item.ten}</h2><p>{[item.ma, item.nghiepVu, item.quyTac].filter(Boolean).join(" · ")}</p></div>
            {canManage && item.choPhepTat && <button className="pol-button primary" disabled={loading || !!error}
              onClick={() => { setNotice(""); setEditing(true); }}><Pencil size={18} /> Chỉnh sửa</button>}
          </div>
          {canManage && <div className="pol-tabs">
            <button aria-pressed={!history} onClick={() => setHistory(false)}><FileText />Nội dung chính sách</button>
            <button aria-pressed={history} onClick={() => { setHistory(true); setNotice(""); }}><History />Lịch sử thay đổi</button>
          </div>}
          {history && canManage ? !loading && <ChangeLog code={item.ma} /> : <PolicyBody item={item} />}
          {editing && canManage && item.choPhepTat && <PolicyEditor item={item} today={data.homNay}
            close={() => setEditing(false)} saved={saved} refresh={refresh} />}
        </> : <div className="pol-empty"><FileText />Chọn chính sách để xem chi tiết.</div>}
      </section>
    </div>}
  </div>;
}
