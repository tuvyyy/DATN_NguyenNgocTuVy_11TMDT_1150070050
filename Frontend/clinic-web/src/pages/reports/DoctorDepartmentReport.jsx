import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  FlaskConical,
  Loader2,
  Pill,
  RefreshCw,
  Search,
  Settings,
  Stethoscope,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  exportDoctorReport,
  getDoctorReport,
  getGoogleSheetStatus,
  syncDoctorReportToGoogleSheet,
} from "../../api/BaoCaoApi";
import SelectField from "../../components/ui/SelectField";
import DoctorExaminationReport from "./DoctorExaminationReport";
import "./DoctorDepartmentReport.css";

const REPORT_PERIODS = [
  { value: "year", label: "Năm nay" },
  { value: "quarter", label: "Quý này" },
  { value: "30d", label: "30 ngày qua" },
  { value: "custom", label: "Tùy chỉnh" },
];

const fmtInt = new Intl.NumberFormat("vi-VN");
const fmtMoney = (v) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(Number(v) || 0);
const fmtPct = (v) => `${Number(v || 0).toFixed(1)}%`;
const todayInVietnam = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
const formatDate = (value) => (value ? String(value).slice(0, 10).split("-").reverse().join("/") : "");
const formatDateTime = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
};
const formatMonth = (value) => {
  if (!value) return "";
  const s = String(value);
  return `${s.slice(5, 7)}/${s.slice(0, 4)}`;
};

const DISPOSITION_TONE = (label = "") => {
  const s = label.toLowerCase();
  if (s.includes("kê đơn")) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (s.includes("tái khám")) return "bg-sky-50 text-sky-700 border-sky-200";
  if (s.includes("chuyển viện")) return "bg-rose-50 text-rose-700 border-rose-200";
  if (s.includes("theo dõi")) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
};

const BAR_COLORS = [
  "from-[#1b72c8] to-[#2498c8]",
  "from-[#148f99] to-[#26b5b0]",
  "from-[#2c6fb8] to-[#4c9ae0]",
  "from-[#2d8a7e] to-[#44b5a6]",
  "from-[#47699e] to-[#698ec4]",
];

const TABS = [
  { id: "department", label: "Tổng hợp theo khoa", icon: Building2 },
  { id: "doctor", label: "Chi tiết theo bác sĩ", icon: Stethoscope },
  { id: "operations", label: "Nghiệp vụ & CLS", icon: FlaskConical },
  { id: "monthly", label: "Theo tháng", icon: Calendar },
  { id: "visits", label: "Chi tiết lượt khám", icon: ClipboardList },
  { id: "examinations", label: "BÁO CÁO KHÁM BỆNH", icon: FileSpreadsheet },
];

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const getPageItems = (current, totalPages) => {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);
  if (left > 2) pages.push("left-ellipsis");
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push("right-ellipsis");
  pages.push(totalPages);
  return pages;
};

function TablePagination({ total, page, pageSize, onPageChange, onPageSizeChange, loading = false }) {
  if (total <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);
  const pageItems = getPageItems(safePage, totalPages);

  return (
    <div className="doctor-report__pagination flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-slate-600">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-live="polite">
          Hiển thị <strong className="text-slate-800">{fmtInt.format(start)}–{fmtInt.format(end)}</strong> /{" "}
          <strong className="text-slate-800">{fmtInt.format(total)}</strong> dòng
        </span>
        <label className="inline-flex items-center gap-1.5 text-slate-500">
          <span>Mỗi trang</span>
          <select
            aria-label="Số dòng mỗi trang"
            value={pageSize}
            disabled={loading}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#15558b]"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      {totalPages > 1 && (
        <nav aria-label="Phân trang bảng báo cáo" className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(safePage - 1)}
            disabled={loading || safePage <= 1}
            aria-label="Trang trước"
            className="doctor-report__page-btn inline-flex items-center justify-center px-1.5 cursor-pointer"
          >
            <ChevronLeft size={15} aria-hidden="true" />
          </button>

          {pageItems.map((item) =>
            typeof item === "string" ? (
              <span key={item} className="px-1.5 text-slate-400 select-none">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                disabled={loading}
                aria-current={item === safePage ? "page" : undefined}
                className={`doctor-report__page-btn inline-flex items-center justify-center px-2 cursor-pointer ${
                  item === safePage ? "is-active" : ""
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(safePage + 1)}
            disabled={loading || safePage >= totalPages}
            aria-label="Trang sau"
            className="doctor-report__page-btn inline-flex items-center justify-center px-1.5 cursor-pointer"
          >
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}

export default function DoctorDepartmentReport({ canExport, workspaceTitle, reportSelector }) {
  const [filters, setFilters] = useState(() => {
    const today = todayInVietnam();
    return { fromDate: `${today.slice(0, 4)}-01-01`, toDate: today, department: "", doctorId: "" };
  });
  const [applied, setApplied] = useState(filters);
  const [period, setPeriod] = useState("year");
  const [report, setReport] = useState(null);
  const [activeTab, setActiveTab] = useState("department");
  const [visitSearch, setVisitSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Google Sheets live sync state
  const [sheetStatus, setSheetStatus] = useState(null);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetNotice, setSheetNotice] = useState({ type: "", text: "" });
  const [configOpen, setConfigOpen] = useState(false);
  const sheetActions = useRef(null);

  useEffect(() => {
    if (!canExport) return;
    const closeOutside = (event) => {
      if (!sheetActions.current?.contains(event.target)) sheetActions.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [canExport]);

  useEffect(() => {
    if (typeof getGoogleSheetStatus !== "function") return;
    let ignore = false;
    getGoogleSheetStatus()
      .then((data) => {
        if (ignore || !data) return;
        setSheetStatus(data);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getDoctorReport(applied, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setReport(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setReport(null);
        setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [applied]);

  const changeFilter = (name, value) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
  };

  const moveTabFocus = (event) => {
    const current = TABS.findIndex((tab) => tab.id === activeTab);
    let next;
    switch (event.key) {
      case "ArrowLeft": next = (current - 1 + TABS.length) % TABS.length; break;
      case "ArrowRight": next = (current + 1) % TABS.length; break;
      case "Home": next = 0; break;
      case "End": next = TABS.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const nextTab = TABS[next].id;
    setActiveTab(nextTab);
    event.currentTarget.querySelector(`#doctor-report-tab-${nextTab}`)?.focus();
  };

  const changePeriod = (preset) => {
    if (preset === period) return;
    setPeriod(preset);
    if (preset === "custom") return;

    const today = todayInVietnam();
    const date = new Date(`${today}T00:00:00Z`);
    let from = `${today.slice(0, 4)}-01-01`;
    if (preset === "30d") {
      date.setUTCDate(date.getUTCDate() - 29);
      from = date.toISOString().slice(0, 10);
    } else if (preset === "quarter") {
      const month = Math.floor(date.getUTCMonth() / 3) * 3 + 1;
      from = `${today.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
    }
    const next = { ...filters, fromDate: from, toDate: today };
    setFilters(next);
    setApplied(next);
  };

  const closeSheetActions = () => {
    sheetActions.current?.removeAttribute("open");
    sheetActions.current?.querySelector("summary")?.focus();
  };

  const download = async () => {
    if (!canExport || exporting || loading || !report) return;
    setExporting(true);
    setError("");
    try {
      const blob = await exportDoctorReport(applied);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bao-cao-bac-si-theo-khoa-${applied.fromDate}-${applied.toDate}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      if (sheetStatus?.webhookConfigured && sheetStatus?.autoSync) {
        setSheetNotice({
          type: "success",
          text: "Đã xuất Excel gồm 7 sheet. Báo cáo Google Sheets đang được cập nhật theo cấu hình.",
        });
        window.setTimeout(() => {
          if (typeof getGoogleSheetStatus === "function") {
            getGoogleSheetStatus().then((d) => d && setSheetStatus(d)).catch(() => {});
          }
        }, 2500);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleSyncGoogleSheet = async () => {
    if (syncingSheet || loading || !report) return;
    if (!sheetStatus?.webhookConfigured) {
      setConfigOpen(true);
      return;
    }
    setSyncingSheet(true);
    setSheetNotice({ type: "", text: "" });
    try {
      const res = await syncDoctorReportToGoogleSheet(applied);
      setSheetNotice({
        type: "success",
        text: res?.summary ? `${res.message} ${fmtInt.format(res.summary.completed)} lượt · ${fmtInt.format(res.summary.patients)} người bệnh · ${fmtInt.format(res.summary.revenue)} đồng` : res?.message,
      });
      if (typeof getGoogleSheetStatus === "function") {
        const nextStatus = await getGoogleSheetStatus();
        if (nextStatus) setSheetStatus(nextStatus);
      }
    } catch (err) {
      setSheetNotice({ type: "error", text: err.message || "Không thể đồng bộ lên Google Sheets." });
    } finally {
      setSyncingSheet(false);
    }
  };

  const filteredVisits = useMemo(() => {
    const rows = report?.recentVisits || [];
    const q = visitSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (v) =>
        (v.recordCode || "").toLowerCase().includes(q) ||
        (v.patientCode || "").toLowerCase().includes(q) ||
        (v.patientName || "").toLowerCase().includes(q) ||
        (v.doctorName || "").toLowerCase().includes(q) ||
        (v.department || "").toLowerCase().includes(q) ||
        (v.diagnosis || "").toLowerCase().includes(q) ||
        (v.disposition || "").toLowerCase().includes(q)
    );
  }, [report?.recentVisits, visitSearch]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, applied, visitSearch, pageSize]);

  const byDept = report?.byDepartment || [];
  const byDoctor = report?.byDoctor || [];
  const byDisposition = report?.byDisposition || [];
  const byService = report?.byService || [];
  const byMonth = report?.byMonth || [];
  const maxDeptVisits = Math.max(1, ...byDept.map((d) => d.counts?.completed || 0));
  const totalCompleted = report?.totals?.completed || 0;
  const labRate = totalCompleted > 0 ? ((report?.totals?.lab || 0) * 100) / totalCompleted : 0;
  const rxRate = totalCompleted > 0 ? ((report?.totals?.prescriptions || 0) * 100) / totalCompleted : 0;

  const activeRowsCount =
    activeTab === "department"
      ? byDept.length
      : activeTab === "doctor"
      ? byDoctor.length
      : activeTab === "operations"
      ? byService.length
      : activeTab === "monthly"
      ? byMonth.length
      : activeTab === "visits"
      ? filteredVisits.length
      : 0;

  const totalPages = Math.max(1, Math.ceil(activeRowsCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pagedDept = byDept.slice(pageStart, pageStart + pageSize);
  const pagedDoctor = byDoctor.slice(pageStart, pageStart + pageSize);
  const pagedService = byService.slice(pageStart, pageStart + pageSize);
  const pagedMonth = byMonth.slice(pageStart, pageStart + pageSize);
  const pagedVisits = filteredVisits.slice(pageStart, pageStart + pageSize);

  const sheetSyncTooltip = sheetStatus?.mode==="Mock"?"Mô phỏng cục bộ":sheetStatus?.webhookConfigured?"Chỉ đồng bộ số liệu tổng hợp":"Đồng bộ đang tắt";
  const sheetDotColor = sheetStatus?.webhookConfigured
    ? sheetStatus.lastSyncStatus === "ERROR"
      ? "bg-amber-500"
      : "bg-emerald-500"
    : "bg-sky-500";

  return (
    <div className="doctor-report flex w-full flex-col text-slate-800">
      <header className="doctor-report__topbar shrink-0 shadow-2xs">
        <div className="doctor-report__identity">
          <h1 className={reportSelector ? "sr-only" : "doctor-report__title"}>
            {workspaceTitle || "Báo cáo bác sĩ theo khoa"}
          </h1>
          {reportSelector && (
            <div className="doctor-report__selector">
              <BarChart3 size={17} className="doctor-report__selector-icon" aria-hidden="true" />
              {reportSelector}
            </div>
          )}
        </div>

        <form
          aria-label="Bộ lọc báo cáo"
          className={`doctor-report__filters${period === "custom" ? " doctor-report__filters--custom" : ""}`}
          onSubmit={(event) => {
            event.preventDefault();
            setLoading(true);
            setApplied({ ...filters });
          }}
        >
          <SelectField aria-label="Kỳ báo cáo" prefix="Kỳ" value={period} options={REPORT_PERIODS} onChange={changePeriod} />
          {period === "custom" && (
            <>
              <label>
                <span>Từ</span>
                <input aria-label="Từ ngày" name="fromDate" type="date" required value={filters.fromDate} max={filters.toDate} onChange={(event) => changeFilter("fromDate", event.target.value)} />
              </label>
              <label>
                <span>Đến</span>
                <input aria-label="Đến ngày" name="toDate" type="date" required value={filters.toDate} min={filters.fromDate} max={todayInVietnam()} onChange={(event) => changeFilter("toDate", event.target.value)} />
              </label>
            </>
          )}
          <SelectField
            aria-label="Khoa"
            prefix="Khoa"
            value={filters.department}
            options={[
              { value: "", label: "Tất cả" },
              ...(report?.departmentOptions || []).map((department) => ({ value: department, label: department })),
            ]}
            onChange={(department) => changeFilter("department", department)}
          />
          <SelectField
            aria-label="Bác sĩ"
            prefix="Bác sĩ"
            value={filters.doctorId}
            options={[
              { value: "", label: "Tất cả" },
              ...(report?.doctorOptions || []).map((doctor) => ({
                value: String(doctor.id),
                label: [doctor.name, doctor.code].filter(Boolean).join(" · "),
              })),
            ]}
            onChange={(doctorId) => changeFilter("doctorId", doctorId)}
          />
          <button
            type="submit"
            disabled={loading || exporting}
            className="doctor-report__apply rounded-lg px-3 font-bold transition disabled:opacity-50 cursor-pointer"
          >
            Áp dụng
          </button>
        </form>

        {canExport && (
          <div className="doctor-report__actions flex flex-wrap items-center gap-2">
            {sheetStatus?.canConfigure!==false && <details
              ref={sheetActions}
              className="doctor-report__sheets"
              onKeyDown={(event) => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.stopPropagation();
                  closeSheetActions();
                }
              }}
            >
              <summary title={sheetSyncTooltip}>
                {syncingSheet ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> :
                  sheetStatus && <span className={`h-2 w-2 rounded-full shrink-0 ${sheetDotColor}`} aria-hidden="true" />}
                <span>{syncingSheet ? "Đang đồng bộ…" : "Google Sheets"}</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="doctor-report__sheets-panel">
                <button type="button" disabled={!report || loading || syncingSheet} onClick={() => {
                  closeSheetActions();
                  handleSyncGoogleSheet();
                }}>
                  <RefreshCw size={16} aria-hidden="true" /> Đồng bộ ngay
                </button>
                {sheetStatus?.canConfigure !== false && (
                  <button type="button" aria-label="Cài đặt đồng bộ Google Sheets" onClick={() => {
                    closeSheetActions();
                    setConfigOpen(true);
                  }}>
                    <Settings size={16} aria-hidden="true" /> Cài đặt đồng bộ
                  </button>
                )}
              </div>
            </details>}
            <button
              type="button"
              onClick={download}
              disabled={!report || loading || exporting}
              title="Xuất 7 sheet Excel, có BÁO CÁO KHÁM BỆNH"
              className="doctor-report__export inline-flex items-center gap-1.5 rounded-lg px-3 font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} aria-hidden="true" />}
              <span>{exporting ? "Đang xuất…" : "Xuất Excel"}</span>
            </button>
          </div>
        )}
      </header>

      <div className="doctor-report__body space-y-3.5">
        {sheetNotice.text && (
          <div
            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
              sheetNotice.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            <span>{sheetNotice.text}</span>
            <button
              type="button"
              onClick={() => setSheetNotice({ type: "", text: "" })}
              aria-label="Đóng thông báo"
              className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </p>
      )}

      {loading && (
        <div role="status" className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white py-14 text-sm font-medium text-slate-500">
          <Loader2 size={20} className="animate-spin text-[#1b72c8]" />
          <span>Đang tổng hợp dữ liệu báo cáo bác sĩ theo khoa…</span>
        </div>
      )}

      {report && !loading && (
        <>
          {/* Period Strip */}
          <div className="doctor-report__period flex flex-wrap items-center gap-2 px-1 font-medium">
            <span>
              Kỳ báo cáo <strong>{formatDate(report.from)} – {formatDate(report.to)}</strong>
              {applied.department && <> · {applied.department}</>}
            </span>
          </div>

          {/* 5 KPI Summary Cards */}
          <dl className="doctor-report__metrics grid gap-3">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Lượt hoàn thành</dt>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-[#1b72c8]"><CheckCircle2 size={16} /></span>
              </div>
              <dd className="mt-2 text-2xl font-extrabold tabular-nums text-[#12355b]">{fmtInt.format(totalCompleted)}</dd>
              <p className="mt-1 text-xs text-slate-500">
                TB {report.doctorCount > 0 ? (totalCompleted / report.doctorCount).toFixed(1) : "0.0"} lượt / bác sĩ
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Bệnh nhân</dt>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700"><Users size={16} /></span>
              </div>
              <dd className="mt-2 text-2xl font-extrabold tabular-nums text-[#12355b]">{fmtInt.format(report.totals?.patients || 0)}</dd>
              <p className="mt-1 text-xs text-slate-500">Bệnh nhân khác nhau trong kỳ</p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Khoa / Bác sĩ</dt>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600"><Building2 size={16} /></span>
              </div>
              <dd className="mt-2 text-2xl font-extrabold tabular-nums text-[#12355b]">
                {report.departmentCount ?? byDept.length} <span className="text-sm font-semibold text-slate-400">khoa</span> · {report.doctorCount || 0} <span className="text-sm font-semibold text-slate-400">BS</span>
              </dd>
              <p className="mt-1 text-xs text-slate-500">{report.roomCount || byDept.length} phòng khám hoạt động</p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">CLS &amp; Đơn thuốc</dt>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700"><Activity size={16} /></span>
              </div>
              <dd className="mt-2 flex items-baseline gap-2 text-xl font-extrabold tabular-nums text-[#12355b]">
                <span>{fmtInt.format(report.totals?.lab || 0)} <span className="text-xs font-semibold text-slate-400">CLS</span></span>
                <span className="text-slate-300">/</span>
                <span>{fmtInt.format(report.totals?.prescriptions || 0)} <span className="text-xs font-semibold text-slate-400">đơn</span></span>
              </dd>
              <p className="mt-1 text-xs text-slate-500">Tỷ lệ CLS {fmtPct(labRate)} · Đơn {fmtPct(rxRate)}</p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Doanh thu phát sinh</dt>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><TrendingUp size={16} /></span>
              </div>
              <dd className="mt-2 text-xl font-extrabold tabular-nums text-emerald-700">{fmtMoney(report.totals?.revenue || 0)}</dd>
              <p className="mt-1 text-xs text-slate-500">{fmtInt.format(report.totals?.labOrders || 0)} chỉ định DVKT</p>
            </div>
          </dl>

          {/* Multi-Tab Detailed Tables (mirroring the Excel Sheets) */}
          <section className="doctor-report__table overflow-hidden rounded-xl border bg-white">
            <div className="doctor-report__table-bar flex flex-wrap items-center justify-between gap-2.5 border-b px-3 py-2 sm:px-3.5">
              <div className="doctor-report__tabs flex max-w-full flex-wrap gap-1.5" role="tablist" aria-label="Nội dung báo cáo" onKeyDown={moveTabFocus}>
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls="doctor-report-panel"
                      id={`doctor-report-tab-${tab.id}`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setActiveTab(tab.id)}
                      className="doctor-report__tab inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition cursor-pointer"
                    >
                      <Icon size={15} aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {activeTab === "visits" && (
                <div className="relative w-full sm:w-64">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={visitSearch}
                    onChange={(e) => setVisitSearch(e.target.value)}
                    aria-label="Tìm lượt khám"
                    placeholder="Tìm mã hồ sơ, bệnh nhân, bác sĩ"
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-slate-800 outline-none focus:border-[#1b72c8]"
                  />
                </div>
              )}
            </div>

            {/* TAB 1: TỔNG HỢP THEO KHOA */}
            <div role="tabpanel" id="doctor-report-panel" aria-labelledby={`doctor-report-tab-${activeTab}`}>
            {activeTab === "department" && (
              <div>
                <h3 className="sr-only">Tổng hợp theo khoa</h3>
                <div className="overflow-x-auto">
                  <table aria-label="Tổng hợp theo khoa" className="w-full min-w-[920px] text-sm">
                    <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 text-left">Khoa</th>
                        <th className="px-3 py-3 text-right">Phòng</th>
                        <th className="px-3 py-3 text-right">Bác sĩ</th>
                        <th className="px-3 py-3 text-right">Lượt hoàn thành</th>
                        <th className="px-3 py-3 text-right">Tỷ trọng</th>
                        <th className="px-3 py-3 text-right">Bệnh nhân</th>
                        <th className="px-3 py-3 text-right">TB / BS</th>
                        <th className="px-3 py-3 text-right">Lượt có CLS</th>
                        <th className="px-3 py-3 text-right">Lượt đơn thuốc</th>
                        <th className="px-4 py-3 text-right">Doanh thu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pagedDept.map((row) => (
                        <tr key={row.department} className="hover:bg-sky-50/40 transition-colors">
                          <td className="px-4 py-3 font-bold text-[#12355b]">{row.department}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{fmtInt.format(row.roomCount || 1)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{fmtInt.format(row.doctorCount)}</td>
                          <td className="px-3 py-3 text-right font-extrabold tabular-nums text-[#1b72c8]">{fmtInt.format(row.counts.completed)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{fmtPct(row.sharePercent)}</td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-800">{fmtInt.format(row.counts.patients)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{Number(row.avgPerDoctor || 0).toFixed(1)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-700">{fmtInt.format(row.counts.lab)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-700">{fmtInt.format(row.counts.prescriptions)}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">{fmtMoney(row.counts.revenue)}</td>
                        </tr>
                      ))}
                      {byDept.length > 0 && (
                        <tr className="doctor-report__total bg-[#eef6fd] font-bold text-[#12355b] border-t-2 border-[#1b72c8]/30">
                          <td className="px-4 py-3">TỔNG CỘNG</td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmtInt.format(report.roomCount || 0)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmtInt.format(report.doctorCount || 0)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-[#1b72c8]">{fmtInt.format(totalCompleted)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">100.0%</td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmtInt.format(report.totals?.patients || 0)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {report.doctorCount > 0 ? (totalCompleted / report.doctorCount).toFixed(1) : "0.0"}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmtInt.format(report.totals?.lab || 0)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{fmtInt.format(report.totals?.prescriptions || 0)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{fmtMoney(report.totals?.revenue || 0)}</td>
                        </tr>
                      )}
                      {!byDept.length && (
                        <tr>
                          <td colSpan={10} className="px-4 py-8 text-center text-slate-500">Không có lượt hoàn thành trong kỳ đã chọn.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 2: CHI TIẾT THEO BÁC SĨ */}
            {activeTab === "doctor" && (
              <div className="overflow-x-auto">
                <table aria-label="Chi tiết theo bác sĩ" className="w-full min-w-[960px] text-sm">
                  <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left">Khoa</th>
                      <th className="px-4 py-3 text-left">Bác sĩ</th>
                      <th className="px-3 py-3 text-left">Phòng khám chính</th>
                      <th className="px-3 py-3 text-right">Lượt hoàn thành</th>
                      <th className="px-3 py-3 text-right">Tỷ trọng khoa</th>
                      <th className="px-3 py-3 text-right">Bệnh nhân</th>
                      <th className="px-3 py-3 text-right">Có CLS (CĐ)</th>
                      <th className="px-3 py-3 text-right">Có đơn thuốc</th>
                      <th className="px-4 py-3 text-right">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedDoctor.map((row) => (
                      <tr key={`${row.department}-${row.doctorId}`} className="hover:bg-sky-50/40 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-700">{row.department}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#12355b]">{row.doctorName}</div>
                          {row.doctorCode && <div className="text-xs text-slate-400">{row.doctorCode}</div>}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">{row.primaryRoom || "—"}</td>
                        <td className="px-3 py-3 text-right font-extrabold tabular-nums text-[#1b72c8]">{fmtInt.format(row.counts.completed)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-600">{fmtPct(row.shareInDepartment)}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-800">{fmtInt.format(row.counts.patients)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                          {fmtInt.format(row.counts.lab)} <span className="text-xs text-slate-400">({fmtInt.format(row.counts.labOrders || 0)})</span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                          {fmtInt.format(row.counts.prescriptions)} <span className="text-xs text-slate-400">({fmtPct(row.prescriptionRate)})</span>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">{fmtMoney(row.counts.revenue)}</td>
                      </tr>
                    ))}
                    {!byDoctor.length && (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-slate-500">Không có lượt hoàn thành trong kỳ đã chọn.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 3: NGHIỆP VỤ & CLS */}
            {activeTab === "operations" && (
              <div className="overflow-x-auto">
                <table aria-label="Thống kê chỉ định cận lâm sàng" className="w-full min-w-[820px] text-sm">
                  <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left">Khoa</th>
                      <th className="px-3 py-3 text-left">Mã DVKT</th>
                      <th className="px-4 py-3 text-left">Tên dịch vụ kỹ thuật</th>
                      <th className="px-3 py-3 text-right">Tổng chỉ định</th>
                      <th className="px-3 py-3 text-right">Đã hoàn thành</th>
                      <th className="px-3 py-3 text-right">Tỷ lệ HT</th>
                      <th className="px-4 py-3 text-right">Doanh thu CLS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedService.map((row) => (
                      <tr key={`${row.department}-${row.serviceCode}`} className="hover:bg-sky-50/40 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-700">{row.department}</td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-500">{row.serviceCode}</td>
                        <td className="px-4 py-3 font-semibold text-[#12355b]">{row.serviceName}</td>
                        <td className="px-3 py-3 text-right font-bold tabular-nums text-[#1b72c8]">{fmtInt.format(row.orderCount)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{fmtInt.format(row.completedOrderCount)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-600">{fmtPct(row.completionRate)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">{fmtMoney(row.revenue)}</td>
                      </tr>
                    ))}
                    {!byService.length && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">Không có chỉ định cận lâm sàng trong kỳ đã chọn.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 4: THEO THÁNG */}
            {activeTab === "monthly" && (
              <div className="overflow-x-auto">
                <table aria-label="Thống kê theo tháng" className="w-full min-w-[820px] text-sm">
                  <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left">Tháng</th>
                      <th className="px-4 py-3 text-left">Khoa</th>
                      <th className="px-4 py-3 text-left">Bác sĩ</th>
                      <th className="px-3 py-3 text-right">Lượt hoàn thành</th>
                      <th className="px-3 py-3 text-right">Bệnh nhân</th>
                      <th className="px-3 py-3 text-right">Lượt có CLS</th>
                      <th className="px-3 py-3 text-right">Lượt đơn thuốc</th>
                      <th className="px-4 py-3 text-right">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedMonth.map((row, idx) => (
                      <tr key={`${row.month}-${row.department}-${row.doctorCode}-${idx}`} className="hover:bg-sky-50/40 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#1b72c8]">{formatMonth(row.month)}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">{row.department}</td>
                        <td className="px-4 py-2.5 font-semibold text-[#12355b]">{row.doctorName}</td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#1b72c8]">{fmtInt.format(row.counts.completed)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{fmtInt.format(row.counts.patients)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{fmtInt.format(row.counts.lab)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{fmtInt.format(row.counts.prescriptions)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-emerald-700">{fmtMoney(row.counts.revenue)}</td>
                      </tr>
                    ))}
                    {!byMonth.length && (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Không có dữ liệu theo tháng trong kỳ đã chọn.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 5: CHI TIẾT LƯỢT KHÁM */}
            {activeTab === "visits" && (
              <div className="overflow-x-auto">
                <table aria-label="Chi tiết lượt khám hoàn thành" className="w-full min-w-[1050px] text-sm">
                  <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-3 text-left">Hoàn thành lúc</th>
                      <th className="px-3 py-3 text-left">Mã HS / Bệnh nhân</th>
                      <th className="px-3 py-3 text-left">Khoa / Phòng</th>
                      <th className="px-3 py-3 text-left">Bác sĩ</th>
                      <th className="px-3 py-3 text-left">Chẩn đoán cuối</th>
                      <th className="px-3 py-3 text-left">Hướng xử trí</th>
                      <th className="px-3 py-3 text-center">CLS / Đơn</th>
                      <th className="px-4 py-3 text-right">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedVisits.map((v) => (
                      <tr key={v.id} className="hover:bg-sky-50/40 transition-colors">
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{formatDateTime(v.completedAt)}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-[#12355b]">{v.patientName || v.patientCode}</div>
                          <div className="font-mono text-xs text-slate-500">{v.recordCode || `#${v.id}`} · {v.patientCode}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">{v.department}</div>
                          <div className="text-xs text-slate-400">{v.room || "—"}</div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{v.doctorName}</td>
                        <td className="max-w-[320px] whitespace-normal break-words px-3 py-2.5 text-slate-700">{v.diagnosis || "—"}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className={`inline-flex rounded-lg border px-2 py-0.5 text-xs font-semibold ${DISPOSITION_TONE(v.disposition)}`}>
                            {v.disposition}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center text-xs whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {v.labOrderCount > 0 && <span className="rounded bg-cyan-50 px-1.5 py-0.5 font-bold text-cyan-700">{v.labOrderCount} CLS</span>}
                            {v.hasPrescription && <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">Đơn</span>}
                            {!v.labOrderCount && !v.hasPrescription && <span className="text-slate-300">—</span>}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-emerald-700 whitespace-nowrap">{fmtMoney(v.revenue)}</td>
                      </tr>
                    ))}
                    {!filteredVisits.length && (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Không tìm thấy lượt khám phù hợp.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {activeTab === "examinations" && (
              <DoctorExaminationReport
                filters={applied}
                formatDateTime={formatDateTime}
                formatMoney={fmtMoney}
                numberFormat={fmtInt}
                Pagination={TablePagination}
              />
            )}
            </div>

            {activeTab !== "examinations" && (
              <TablePagination
                total={activeRowsCount}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            )}
          </section>

          <p className="doctor-report__note px-1">
            Số bệnh nhân là số người khác nhau trong từng dòng. Một người có thể có nhiều lượt khám trong kỳ.
          </p>

          {byDept.length > 0 && (
            <details className="doctor-report__visuals rounded-xl border bg-white">
              <summary>Biểu đồ theo khoa và hướng xử trí</summary>
              <div className="grid gap-4 px-4 pb-4 lg:grid-cols-12">
                {/* Department Horizontal Bar Chart */}
                <section className="doctor-report__chart rounded-2xl border bg-white p-5 lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#12355b]">Bệnh nhân &amp; lượt hoàn thành theo khoa</h3>
                      <p className="text-xs text-slate-500">So sánh khối lượng lượt khám hoàn thành giữa các chuyên khoa</p>
                    </div>
                    <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-bold text-[#1b72c8]">{byDept.length} khoa</span>
                  </div>
                  <div className="space-y-3.5">
                    {byDept.map((dept, index) => {
                      const widthPct = Math.max(6, Math.round(((dept.counts?.completed || 0) / maxDeptVisits) * 100));
                      return (
                        <div key={dept.department}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-800">{dept.department}</span>
                            <span className="tabular-nums text-slate-600">
                              <strong className="text-[#12355b]">{fmtInt.format(dept.counts?.completed || 0)}</strong> lượt ·{" "}
                              {fmtInt.format(dept.counts?.patients || 0)} BN ·{" "}
                              <strong className="text-[#1b72c8]">{fmtPct(dept.sharePercent)}</strong>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${BAR_COLORS[index % BAR_COLORS.length]} transition-all duration-500`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
  
                {/* Disposition Breakdown Card */}
                <section className="doctor-report__chart rounded-2xl border bg-white p-5 lg:col-span-5">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#12355b]">Nghiệp vụ &amp; hướng xử trí</h3>
                      <p className="text-xs text-slate-500">Phân bổ kết luận của bác sĩ sau khi hoàn thành khám</p>
                    </div>
                    <Pill size={16} className="text-teal-600" />
                  </div>
                  <div className="space-y-3">
                    {byDisposition.map((item) => (
                      <div key={item.disposition} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex rounded-lg border px-2.5 py-0.5 text-xs font-bold ${DISPOSITION_TONE(item.disposition)}`}>
                            {item.disposition}
                          </span>
                          <span className="text-xs font-bold tabular-nums text-slate-800">
                            {fmtInt.format(item.visitCount)} lượt <span className="font-medium text-slate-400">({fmtPct(item.sharePercent)})</span>
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#1b72c8] to-[#1cb5b3]"
                            style={{ width: `${Math.max(4, Math.min(100, item.sharePercent || 0))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                    {!byDisposition.length && <p className="py-6 text-center text-xs text-slate-400">Chưa có dữ liệu hướng xử trí.</p>}
                  </div>
                </section>
              </div>
            </details>
          )}
        </>
      )}
      </div>

      {/* Google Sheets Auto-Sync Setup Modal */}
      {configOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 py-6 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gsheet-config-title"
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-6 py-4">
              <div>
                <h3 id="gsheet-config-title" className="text-base font-extrabold text-[#12355b]">
                  Kết nối Google Sheets
                </h3>
                <p className="mt-1 text-xs text-slate-500">Cấu hình và quyền ghi do máy chủ quản lý.</p>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <section className="space-y-4 px-6 py-5 text-sm text-slate-700">
              <div className="rounded-xl bg-sky-50 border border-sky-100 p-4">
                <strong className="text-sky-900">{sheetStatus?.mode==="Mock"?"Mô phỏng cục bộ · Không gửi dữ liệu ra ngoài":sheetStatus?.webhookConfigured?"Đã cấu hình đích trên máy chủ":"Đồng bộ đang tắt"}</strong>
                <p className="mt-1">Tự động đồng bộ {sheetStatus?.autoSync?"đang bật":"đang tắt"}</p>
              </div>
              <p>Mỗi lần đồng bộ chỉ ghi kỳ báo cáo, số lượt hoàn tất, số người bệnh và doanh thu vào bảng tổng hợp. Chi tiết lượt khám chỉ có trong Excel nội bộ.</p>
              <p>Giới hạn người gọi ứng dụng web và cấp quyền ghi riêng cho tài khoản thực thi. Chỉ chia sẻ bảng tính với người được phép.</p>
              <button type="button" disabled={!sheetStatus?.webhookConfigured||syncingSheet||!report} className="bg-[#0077b6] text-white rounded-lg font-semibold px-4 py-2 disabled:opacity-50"
                onClick={()=>{setConfigOpen(false);handleSyncGoogleSheet();}}>Đồng bộ ngay</button>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
