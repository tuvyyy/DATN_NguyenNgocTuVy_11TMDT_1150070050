import React, { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, LogOut, Home, BarChart2, TrendingUp, Layers, Users, Settings, FileText, Menu, X } from "lucide-react";
import "./AdminHeader.css";

const catalog = [["/admin/danh-muc-dv", "Dịch vụ khám"], ["/admin/danh-muc-thuoc", "Thuốc"], ["/admin/danh-muc-dvkt", "Kỹ thuật cận lâm sàng"]];
const people = [["/admin/users", "Người dùng"], ["/admin/roles", "Vai trò và quyền"]];

function NavGroup({ label, items, pathname, icon: Icon }) {
  const ref = useRef(null);
  const active = items.some(([path]) => pathname === path);
  useEffect(() => {
    const close = event => { if (!ref.current?.contains(event.target)) ref.current?.removeAttribute("open"); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("focusin", close); };
  }, []);
  useEffect(() => { ref.current?.removeAttribute("open"); }, [pathname]);
  return <details ref={ref} className={`admin-nav-group${active ? " is-active" : ""}`} onKeyDown={event => {
    if (event.key === "Escape") { ref.current?.removeAttribute("open"); ref.current?.querySelector("summary")?.focus(); }
  }}>
    <summary>{Icon && <Icon className="pol-nav-icon" size={18} aria-hidden="true" />}{label}<ChevronDown size={16} aria-hidden="true" /></summary>
    <div className="admin-nav-popup">{items.map(([path, title]) => <Link key={path} to={path} aria-current={pathname === path ? "page" : undefined} onClick={() => ref.current?.removeAttribute("open")}>{title}</Link>)}</div>
  </details>;
}

export default function AdminHeader() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const logout = () => { localStorage.removeItem("userInfo"); localStorage.removeItem("access_token"); navigate("/login", { replace: true }); };
  const policies = pathname === "/admin/chinh-sach";
  const [expanded, setExpanded] = React.useState(false);
  useEffect(() => { setExpanded(false); }, [pathname]);
  const item = (path, label, Icon) => <Link to={path} aria-current={pathname === path ? "page" : undefined} className={`admin-nav-link${pathname === path ? " is-active" : ""}`}>{policies && Icon && <Icon className="pol-nav-icon" size={18} aria-hidden="true" />}{label}</Link>;
  return <header className={policies ? "admin-header pol-header" : "admin-header"} onKeyDown={e => { if (e.key === "Escape") setExpanded(false); }}>
    <Link className="admin-brand" to="/admin" aria-label="Quản trị phòng khám"><img src={`${process.env.PUBLIC_URL}/logo-clinic.svg`} alt="" /><span>Quản trị phòng khám</span></Link>
    {policies && <button type="button" aria-label="Menu quản trị" className="pol-menu" aria-controls="admin-navigation"
      aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? <X size={21} /> : <Menu size={21} />}</button>}
    <nav id="admin-navigation" className={"admin-navigation" + (expanded ? " is-expanded" : "")} aria-label="Điều hướng quản trị">
      {item("/admin", "Tổng quan", Home)}
      {item("/admin/bao-cao", "Báo cáo bác sĩ", BarChart2)}
      {item("/admin/du-bao", "Dự báo lượt khám", TrendingUp)}
      <NavGroup icon={policies ? Layers : null} label="Danh mục" items={catalog} pathname={pathname} />
      <NavGroup icon={policies ? Users : null} label="Nhân sự" items={people} pathname={pathname} />
      {item("/admin/logs", "Vận hành", Settings)}
      {item("/admin/chinh-sach", "Chính sách", FileText)}
    </nav>
    <button type="button" className="admin-logout" onClick={logout} aria-label="Đăng xuất"><LogOut size={18} aria-hidden="true" /><span>Đăng xuất</span></button>
  </header>;
}
