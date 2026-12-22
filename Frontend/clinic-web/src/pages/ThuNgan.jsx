import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, MapPin, Search } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { handleViewBill } from "../controllers/ThuNganController";
import { getInvoicePage } from "../api/ThuNganApi";
import MainLayout from "../layouts/MainLayout";
import ThuNganDonThuoc from "./ThuNganDonThuoc";

const getPatientName = (item) => item?.hoTen || item?.benhNhan || "-";
const getBillCode = (item) => item?.maHoaDon || item?.maHd || "";
const getAreaName = (item) => item?.tenKhuTiepDon || item?.maKhuTiepDon || "Chưa có khu";
const getRoomName = (item) => item?.phongKham || "Chưa xác định";
const formatMoney = (value) => `${Number(value || 0).toLocaleString("vi-VN")} đ`;
const formatDate = (value) => value ? new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "-";
const invoiceTypeLabels = {
  KHAM: "Khám bệnh",
  DANG_KY_DICH_VU: "Phiếu dịch vụ",
  DVKT: "Dịch vụ kỹ thuật",
  THUOC: "Thuốc",
};
const controlClass = "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition-all duration-200 hover:border-slate-350 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 shadow-sm";
const views = [{ id: "hoa-don", label: "Hóa đơn" }, { id: "don-thuoc", label: "Đơn thuốc" }];

export default function ThuNgan() {
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [includeDemo, setIncludeDemo] = useState(false);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [status, setStatus] = useState("TAT_CA");
  const [type, setType] = useState("TAT_CA");
  const [area, setArea] = useState("TAT_CA");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPrescriptionView = searchParams.get("view") === "don-thuoc";

  useEffect(() => {
    if (isPrescriptionView) return;
    const request = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        const data = await getInvoicePage({ page, includeDemo, search: searchTerm.trim() || undefined,
          status: status === "TAT_CA" ? undefined : status, loai: type === "TAT_CA" ? undefined : type,
          area: area === "TAT_CA" ? undefined : area, tuNgay: dateFrom || undefined, denNgay: dateTo || undefined }, request.signal);
        if (!request.signal.aborted) setResult(data);
      } catch (err) {
        if (!request.signal.aborted) {
          setResult(null);
          setError(err.response?.data?.message || "Không tải được danh sách hóa đơn.");
        }
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { clearTimeout(timer); request.abort(); };
  }, [area, dateFrom, dateTo, includeDemo, isPrescriptionView, page, searchTerm, status, type]);

  const filtered = result?.items || [];
  const stats = result?.counts || { total: 0, paid: 0, unpaid: 0 };
  const areaOptions = [...(result?.areas || []), { id: "UNMAPPED", name: "Chưa có khu" }];
  const changeFilter = (setter) => (event) => { setter(event.target.value); setPage(1); };

  const openInvoice = useCallback((item) => handleViewBill(getBillCode(item), navigate), [navigate]);
  const openPrescriptionInvoice = (code) => handleViewBill(code, navigate, { state: { fromPrescriptions: true } });

  return (
    <MainLayout>
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-50 text-slate-800">
        <header className="shrink-0 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Quản lý thu ngân</h1>
              <div className="mt-2 inline-flex gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Phân hệ thu ngân">
                {views.map(({ id, label }) => {
                  const active = id === (isPrescriptionView ? "don-thuoc" : "hoa-don");
                  return (
                    <button key={id} type="button" aria-pressed={active}
                      onClick={() => setSearchParams(id === "hoa-don" ? {} : { view: id })}
                      className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${active
                        ? "bg-white text-sky-700 shadow-sm" : "text-slate-600 hover:text-sky-700"}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            {!isPrescriptionView && <div className="flex flex-wrap items-center gap-3">
              <Stat label="Tổng hóa đơn" value={stats.total} tone="text-slate-800" borderTone="border-t-sky-500" />
              <Stat label="Chưa thanh toán" value={stats.unpaid} tone="text-amber-600" borderTone="border-t-amber-500" />
              <Stat label="Đã thanh toán" value={stats.paid} tone="text-emerald-600" borderTone="border-t-emerald-500" />
            </div>}
          </div>

          {!isPrescriptionView && <div className="mt-4 grid grid-cols-12 gap-2">
            <div className="relative col-span-12 lg:col-span-4">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={searchTerm} onChange={changeFilter(setSearchTerm)} className={`${controlClass} pl-9`} placeholder="Tìm mã hóa đơn, người bệnh, số điện thoại..." />
            </div>
            <select value={status} onChange={changeFilter(setStatus)} className={`${controlClass} col-span-6 lg:col-span-2`}>
              <option value="TAT_CA">Tất cả trạng thái</option>
              <option value="CHUA_THANH_TOAN">Chưa thanh toán</option>
              <option value="DA_THANH_TOAN">Đã thanh toán</option>
            </select>
            <select value={type} onChange={changeFilter(setType)} className={`${controlClass} col-span-6 lg:col-span-2`}>
              <option value="TAT_CA">Tất cả loại hóa đơn</option>
              <option value="KHAM">Khám bệnh</option>
              <option value="DANG_KY_DICH_VU">Phiếu dịch vụ</option>
              <option value="DVKT">Dịch vụ kỹ thuật</option>
              <option value="THUOC">Thuốc</option>
            </select>
            <select value={area} onChange={changeFilter(setArea)} className={`${controlClass} col-span-6 lg:col-span-2`}>
              <option value="TAT_CA">Tất cả khu</option>
              {areaOptions.map((item) => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
            </select>
            <div className="col-span-6 grid grid-cols-2 gap-2 lg:col-span-2">
              <input type="date" value={dateFrom} onChange={changeFilter(setDateFrom)} className={controlClass} title="Từ ngày" />
              <input type="date" value={dateTo} onChange={changeFilter(setDateTo)} className={controlClass} title="Đến ngày" />
            </div>
            <label className="col-span-12 flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={includeDemo} onChange={(event) => { setIncludeDemo(event.target.checked); setPage(1); }} />
              Hiện hóa đơn demo đã thanh toán
            </label>
          </div>}
        </header>

        {isPrescriptionView ? <ThuNganDonThuoc onOpenInvoice={openPrescriptionInvoice} /> : <section className="min-h-0 flex-1 p-4">
          <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4 bg-slate-50/50">
              <h2 className="font-bold text-slate-800 text-sm">Danh sách hóa đơn</h2>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{result?.total ?? 0} kết quả</span>
            </div>
            {error && <p role="alert" className="px-4 py-2 text-sm text-rose-700">{error}</p>}
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 text-left">Mã hóa đơn</th>
                    <th className="px-4 py-3 text-left">Người bệnh</th>
                    <th className="px-4 py-3 text-left">Liên hệ</th>
                    <th className="px-4 py-3 text-left">Phòng / Khu</th>
                    <th className="px-4 py-3 text-left">Loại</th>
                    <th className="px-4 py-3 text-right">Tổng tiền</th>
                    <th className="px-4 py-3 text-left">Ngày tạo</th>
                    <th className="px-4 py-3 text-left">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? Array.from({ length: 9 }).map((_, index) => (
                    <tr key={index}>
                      {Array.from({ length: 8 }).map((__, cell) => (
                        <td key={cell} className="px-4 py-3.5"><span className="app-skeleton-line block h-3.5 w-full" /></td>
                      ))}
                    </tr>
                  ))
                    : filtered.length ? filtered.map((item) => (
                      <tr 
                        key={getBillCode(item)} 
                        data-demo={`bill-${getBillCode(item)}`}
                        tabIndex={0} 
                        role="link" 
                        onClick={() => openInvoice(item)} 
                        onKeyDown={(event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); openInvoice(item); } }} 
                        className={`cursor-pointer outline-none transition-colors duration-150 hover:bg-sky-50/40 focus:bg-sky-50/40 ${
                          item.canThanhToan === false ? "bg-rose-50/30 hover:bg-rose-50/50" : ""
                        }`}
                      >
                        <td className="px-4 py-3.5 font-bold text-sky-700">{getBillCode(item)}</td>
                        <td className="px-4 py-3.5 font-semibold text-slate-900">{getPatientName(item)}</td>
                        <td className="px-4 py-3.5 text-slate-500 font-medium">{item.soDienThoai || "-"}</td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-700">{getRoomName(item)}</p>
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                            <MapPin size={10} />{getAreaName(item)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-500 font-medium">{invoiceTypeLabels[item.loaiHoaDon] || item.loaiHoaDon || "-"}</td>
                        <td className="px-4 py-3.5 text-right font-mono text-base font-extrabold text-slate-950">{formatMoney(item.tongTien)}</td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-slate-500 font-medium">{formatDate(item.ngayTao)}</td>
                        <td className="px-4 py-3.5"><InvoiceStatus item={item} /></td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={8} className="p-10 text-center text-slate-400 font-semibold">
                          Không có hóa đơn phù hợp với bộ lọc.
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </div>
            {result && <nav aria-label="Trang hóa đơn" className="flex shrink-0 items-center justify-end gap-4 border-t border-slate-200 px-4 py-2 text-sm">
              <button type="button" disabled={loading || result.page <= 1} onClick={() => setPage(result.page - 1)} className="disabled:text-slate-400">Trang trước</button>
              <span>Trang {result.page} / {result.totalPages}</span>
              <button type="button" disabled={loading || result.page >= result.totalPages} onClick={() => setPage(result.page + 1)} className="disabled:text-slate-400">Trang sau</button>
            </nav>}
          </div>
        </section>}
      </div>
    </MainLayout>
  );
}

function Stat({ label, value, tone, borderTone }) {
  return (
    <div className={`relative min-w-[180px] bg-white border border-slate-200 border-t-4 ${borderTone} rounded-xl px-5 py-3 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`mt-1.5 text-2xl font-extrabold leading-none ${tone}`}>{value}</p>
    </div>
  );
}

function InvoiceStatus({ item }) {
  if (item.trangThai === "DANG_THANH_TOAN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
        Đang chờ QR/VNPay
      </span>
    );
  }
  if (item.canThanhToan === false && item.trangThai !== "DA_THANH_TOAN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-600" title={item.lyDoKhongThanhToan}>
        <AlertTriangle size={12} />Cần kiểm tra
      </span>
    );
  }
  if (item.trangThai === "DA_THANH_TOAN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-600">
        <CheckCircle2 size={12} />Đã thanh toán
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-600">
      Chưa thanh toán
    </span>
  );
}
