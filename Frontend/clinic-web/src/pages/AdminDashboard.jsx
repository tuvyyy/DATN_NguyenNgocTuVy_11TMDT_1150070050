import React, { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, AlertCircle, ChevronRight, ClipboardList, Clock, Inbox, Pill, RefreshCw, ShieldCheck, Stethoscope, Users } from "lucide-react";
import { getVisitAnalytics } from "../api/BaoCaoApi";
import { OperationsApi } from "../api/OperationsApi";
import "./AdminDashboard.css";

const administration = [
  { path: "/admin/users", title: "Người dùng", text: "Tài khoản nhân viên", icon: Users },
  { path: "/admin/roles", title: "Vai trò và quyền", text: "Cấp quyền truy cập", icon: ShieldCheck },
  { path: "/admin/logs", title: "Vận hành", text: "Thông báo, nhật ký", icon: Activity },
];
const catalogs = [
  { path: "/admin/danh-muc-dv", title: "Dịch vụ khám", text: "Dịch vụ và giá khám", icon: Stethoscope },
  { path: "/admin/danh-muc-thuoc", title: "Thuốc", text: "Danh mục và giá bán", icon: Pill },
  { path: "/admin/danh-muc-dvkt", title: "Kỹ thuật cận lâm sàng", text: "Nhóm và bảng giá", icon: ClipboardList },
];

const supportMetrics = [
  { key: "newCount", label: "Yêu cầu mới", icon: Inbox },
  { key: "inProgressCount", label: "Đang xử lý", icon: Clock },
  { key: "urgentCount", label: "Khẩn cấp chưa xong", icon: AlertCircle },
];
const formatCount = new Intl.NumberFormat("vi-VN");
const formatAverage = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const dayMs = 86400000;
const periodLength = 30;
const typicalVisits = [4, 14, 14, 14, 14, 14, 8];
const weekdayLabels = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dayLabel = (value) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;

function AnimatedCount({ value }) {
  const [visibleValue, setVisibleValue] = useState(() => window.matchMedia?.(reducedMotionQuery)?.matches ? value : 0);
  const shown = useRef(visibleValue);

  useEffect(() => {
    const motion = window.matchMedia?.(reducedMotionQuery);
    const from = shown.current;
    const precision = Number.isInteger(value) && Number.isInteger(from) ? 1 : 10;
    const start = performance.now();
    let frame;

    function show(number) {
      shown.current = number;
      setVisibleValue(number);
    }

    function finish() {
      cancelAnimationFrame(frame);
      show(value);
    }

    function tick(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / 640));
      const eased = 1 - (1 - progress) ** 2;
      show(Math.round((from + (value - from) * eased) * precision) / precision);
      if (progress < 1) frame = requestAnimationFrame(tick);
    }

    if (motion?.matches || from === value) show(value);
    else frame = requestAnimationFrame(tick);

    const respectMotionChange = (event) => {
      if (event.matches) finish();
    };
    motion?.addEventListener?.("change", respectMotionChange);
    return () => {
      cancelAnimationFrame(frame);
      motion?.removeEventListener?.("change", respectMotionChange);
    };
  }, [value]);

  return (
    <>
      <span key={value} className="ao-count-display" aria-hidden="true">{formatAverage.format(visibleValue)}</span>
      <span className="sr-only">{formatAverage.format(value)}</span>
    </>
  );
}

function visitPeriod() {
  const today = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const toDate = today.toISOString().slice(0, 10);
  today.setUTCDate(today.getUTCDate() - periodLength + 1);
  return { fromDate: today.toISOString().slice(0, 10), toDate };
}

function buildVisitDays({ fromDate }, visits, demoOnly) {
  const counts = new Map();
  for (const { date, count } of visits) {
    if (Number.isFinite(count) && count >= 0) counts.set(date, (counts.get(date) ?? 0) + count);
  }
  const start = Date.parse(fromDate);
  const days = Array.from({ length: periodLength }, (_, index) => {
    const day = new Date(start + index * dayMs);
    const date = day.toISOString().slice(0, 10);
    const weekday = day.getUTCDay();
    const noise = (Math.floor(start / dayMs) + index * 7) % 5 - 2;
    return { date, weekday, count: demoOnly ? Math.max(1, typicalVisits[weekday] + noise) : counts.get(date) ?? 0 };
  });
  return days;
}

function VisitChart({ days }) {
  const surface = useRef(null);
  const [size, setSize] = useState({ width: 720, height: 270 });
  const [selected, setSelected] = useState(null);
  const last = days.length - 1;

  useEffect(() => {
    if (!surface.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width && contentRect.height) {
        setSize({ width: contentRect.width, height: contentRect.height });
      }
    });
    observer.observe(surface.current);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const left = 36;
  const right = width - 18;
  const bottom = height - 25;
  const top = 12;
  const max = Math.max(...days.map(day => day.count));
  const step = Math.max(1, Math.ceil(max * 1.08 / 4));
  const ceiling = step * 4;
  const slot = (right - left) / days.length;
  const barWidth = slot * .48;
  const y = value => bottom - value / ceiling * (bottom - top);
  const x = index => left + (index + .5) * slot;
  const active = days[selected];
  const detail = active ? `${weekdayLabels[active.weekday]}, ${dayLabel(active.date)} · ${formatCount.format(active.count)} lượt khám` : "";

  function readKey(event) {
    const index = selected ?? last;
    const movement = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(last, index + 1),
      Home: 0,
      End: last,
    };
    if (!(event.key in movement)) return;
    event.preventDefault();
    setSelected(movement[event.key]);
  }

  return (
    <div className="ao-chart" ref={surface} role="group" tabIndex={0}
      aria-label="Biểu đồ lượt khám. Dùng phím mũi tên để xem từng ngày."
      onFocus={() => setSelected(index => index ?? last)} onBlur={() => setSelected(null)} onKeyDown={readKey}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Lượt khám theo ngày trong 30 ngày gần nhất">
        {Array.from({ length: 5 }, (_, index) => index * step).map(value => (
          <g key={value}>
            {value > 0 && <line className="ao-grid-line" x1={left} x2={right} y1={y(value)} y2={y(value)} />}
            <text className="ao-chart-y-label" x={left - 8} y={y(value) + 4} textAnchor="end">{formatCount.format(value)}</text>
          </g>
        ))}
        <g onPointerLeave={() => setSelected(null)}>
          {days.map(({ date, weekday, count }, index) => (
            <g key={date} onPointerEnter={() => setSelected(index)} onPointerDown={() => setSelected(index)}>
              <rect className="ao-chart-bar" data-weekend={weekday === 0 || weekday === 6} data-active={selected === index}
                x={x(index) - barWidth / 2} y={y(count)} width={barWidth} height={bottom - y(count)}
                rx="4" opacity={selected !== null && selected !== index ? .4 : 1} />
              <rect x={left + index * slot} y={top} width={slot} height={bottom - top} fill="transparent" aria-hidden="true" />
            </g>
          ))}
        </g>
        {[0, 7, 14, 21, last].map(index => (
          <text className="ao-chart-x-label" key={index} x={x(index)} y={height - 5} textAnchor="middle">{dayLabel(days[index].date)}</text>
        ))}
      </svg>
      {active && (
        <div className="ao-chart-tooltip" aria-hidden="true"
          style={{ left: Math.max(104, Math.min(width - 104, x(selected))), top: Math.max(0, y(active.count) - 36) }}>
          {detail}
        </div>
      )}
      <span role="status" className="sr-only">{detail}</span>
    </div>
  );
}

function VisitOverview({ visits }) {
  const headingId = useId();
  const [period] = useState(visitPeriod);
  const [view, setView] = useState({ status: "loading" });

  useEffect(() => {
    if (visits !== undefined) return undefined;
    const controller = new AbortController();
    getVisitAnalytics(period, { signal: controller.signal })
      .then(report => {
        if (!controller.signal.aborted) setView({ status: "ready", report });
      })
      .catch(() => {
        if (!controller.signal.aborted) setView({ status: "error" });
      });
    return () => controller.abort();
  }, [period, visits]);

  const report = view.report;
  const loading = visits === undefined && view.status === "loading";
  const failed = visits === undefined && view.status === "error";
  const ready = !loading && !failed;
  const demoOnly = visits === undefined && report?.demoCount > 0 && report.demoCount === report.validCount;
  const days = ready ? buildVisitDays(period, visits ?? report?.daily ?? [], demoOnly) : [];
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const highest = total > 0 ? days.reduce((peak, day) => day.count > peak.count ? day : peak) : null;

  return (
    <section id="ao-visits" className="ao-visits" aria-labelledby={headingId} aria-busy={loading}>
      <header className="ao-visits-header">
        <div>
          <h2 id={headingId}>Lượt khám 30 ngày gần nhất</h2>
          <p>
            <span>{dayLabel(period.fromDate)} – {dayLabel(period.toDate)}/{period.toDate.slice(0, 4)}</span>
            {demoOnly && <span className="ao-demo">Dữ liệu minh họa</span>}
          </p>
        </div>
        <Link className="ao-secondary-action" to="/admin/bao-cao">
          Xem báo cáo
        </Link>
      </header>
      {highest ? (
        <>
          <dl className="ao-visit-stats">
            <div><dt>Tổng lượt</dt><dd><AnimatedCount value={total} /></dd></div>
            <div><dt>Trung bình / ngày</dt><dd><AnimatedCount value={Math.round(total / periodLength * 10) / 10} /></dd></div>
            <div><dt>Ngày cao nhất</dt><dd><AnimatedCount value={highest.count} /> <time dateTime={highest.date}>{dayLabel(highest.date)}</time></dd></div>
          </dl>
          <ul className="ao-chart-legend" aria-label="Chú thích biểu đồ">
            <li>Ngày thường</li>
            <li>Cuối tuần</li>
          </ul>
          <VisitChart days={days} />
        </>
      ) : (
        <p role="status" className="ao-visits-status">
          {loading ? "Đang tải lượt khám…" : failed
            ? "Chưa tải được lượt khám. Bạn có thể thử lại trong Báo cáo."
            : "Chưa có lượt khám được ghi nhận trong 30 ngày gần nhất."}
        </p>
      )}
    </section>
  );
}

function useSupportRequests() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    OperationsApi.supportRequests("", { signal: controller.signal, timeout: 8000 })
      .then(requests => {
        if (!controller.signal.aborted) setResult({ attempt, requests: Array.isArray(requests) ? requests : null });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ attempt, requests: null });
      });
    return () => controller.abort();
  }, [attempt]);

  return {
    loading: result?.attempt !== attempt,
    requests: result?.requests,
    refresh: () => setAttempt(value => value + 1),
  };
}

function SupportOverview({ loading, requests }) {
  const headingId = useId();
  const newRequests = requests?.filter(request => request.status === "NEW") ?? [];
  const inProgress = requests?.filter(request => request.status === "IN_PROGRESS") ?? [];
  const summary = {
    newCount: newRequests.length,
    inProgressCount: inProgress.length,
    urgentCount: [...newRequests, ...inProgress].filter(request => request.priority === "URGENT").length,
  };

  return (
    <section id="ao-support" className="ao-support" aria-labelledby={headingId}>
      <header className="ao-support-header">
        <div className="ao-support-heading">
          <h2 id={headingId}>Yêu cầu hỗ trợ</h2>
          {requests?.length >= 100 && <p className="ao-support-note">Số liệu trong 100 yêu cầu gần nhất.</p>}
        </div>
        <Link className="ao-support-link" to="/admin/logs">
          Xem tất cả yêu cầu
        </Link>
      </header>
      <div aria-busy={loading}>
        {requests ? (
          <ul className="ao-support-metrics">
            {supportMetrics.map(({ key, label, icon: Icon }) => (
              <li key={key}>
                <Link to="/admin/logs" className={key === "urgentCount" && summary[key] > 0 ? "ao-kpi ao-support-urgent" : "ao-kpi"}>
                  <span className="ao-icon-chip"><Icon size={19} aria-hidden="true" /></span>
                  <span className="ao-kpi-label">{label}</span>
                  <strong className="ao-kpi-count"><AnimatedCount value={summary[key]} /></strong>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ao-support-status" role="status">
            {loading ? "Đang tải số yêu cầu hỗ trợ…" : "Chưa tải được số yêu cầu hỗ trợ. Bấm Làm mới để thử lại."}
          </p>
        )}
      </div>
    </section>
  );
}

function WorkGroup({ title, items }) {
  const headingId = useId();

  return (
    <section className="ao-group" aria-labelledby={headingId}>
      <h3 id={headingId}>{title}</h3>
      <ul className="ao-work-list">
        {items.map(({ path, title: label, text, icon: Icon }) => (
          <li key={path}>
            <Link className="ao-work-item" to={path}>
              <span className="ao-icon-chip"><Icon size={19} aria-hidden="true" /></span>
              <span className="ao-work-copy"><strong>{label}</strong><span>{text}</span></span>
              <ChevronRight className="ao-work-arrow" size={17} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AdminDashboard({ visits }) {
  const { loading, requests, refresh } = useSupportRequests();

  return (
    <div className="admin-overview">
      <header className="ao-page-header">
        <h1>Tổng quan quản trị</h1>
        <button className="ao-secondary-action" type="button" onClick={refresh} disabled={loading}
          title="Làm mới số yêu cầu hỗ trợ">
          <RefreshCw size={16} aria-hidden="true" /> Làm mới
        </button>
      </header>
      <SupportOverview loading={loading} requests={requests} />
      <div className="ao-workspace">
        <VisitOverview visits={visits} />
        <nav id="ao-shortcuts" className="ao-shortcuts" aria-labelledby="ao-shortcuts-heading">
          <h2 id="ao-shortcuts-heading">Truy cập nhanh</h2>
          <WorkGroup title="Quản trị hệ thống" items={administration} />
          <WorkGroup title="Danh mục phòng khám" items={catalogs} />
        </nav>
      </div>
    </div>
  );
}
