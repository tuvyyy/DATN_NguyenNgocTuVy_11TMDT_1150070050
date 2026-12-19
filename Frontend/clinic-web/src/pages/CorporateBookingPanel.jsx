import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as XLSX from "xlsx";
import {
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Package,
  Plus,
  QrCode,
  Receipt,
  ScanLine,
  Trash2,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import {
  createCorporateGroup,
  createCorporatePackage,
  deleteCorporatePackage,
  getCorporateBilling,
  getCorporateGroupDetail,
  importCorporateEmployees,
  listCorporateGroups,
  listCorporatePackages,
  quickCheckInCorporate,
  settleCorporateBilling,
} from "../api/CorporateBookingApi";
import { appointmentDateKey, formatAppointmentDate } from "../utils/appointmentTime";

const inputClass =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-200";
const primaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#0077B6] px-3.5 text-sm font-semibold text-white hover:bg-[#006093] disabled:opacity-50";
const secondaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:border-sky-600 hover:text-sky-800 disabled:opacity-50";
const emeraldButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50";

const formatCurrency = (val) =>
  `${Number(val || 0).toLocaleString("vi-VN")} đ`;

const DEMO_EMPLOYEES = [
  { hoTen: "Nguyễn Minh Anh", ngaySinh: "1995-03-12", gioiTinh: "Nữ", cccd: "079195001101", soDienThoai: "0901112201", email: "minhanh@congty.vn", boPhan: "Kế toán", maGoi: "GOI_DN_CO_BAN" },
  { hoTen: "Trần Quốc Bảo", ngaySinh: "1992-07-24", gioiTinh: "Nam", cccd: "079092001102", soDienThoai: "0901112202", email: "quocbao@congty.vn", boPhan: "Kỹ thuật", maGoi: "GOI_DN_NANG_CAO" },
  { hoTen: "Lê Thị Thu Hà", ngaySinh: "1997-11-05", gioiTinh: "Nữ", cccd: "079197001103", soDienThoai: "0901112203", email: "thuha@congty.vn", boPhan: "Nhân sự", maGoi: "GOI_DN_CO_BAN" },
  { hoTen: "Phạm Hoàng Nam", ngaySinh: "1989-01-19", gioiTinh: "Nam", cccd: "079089001104", soDienThoai: "0901112204", email: "hoangnam@congty.vn", boPhan: "Kinh doanh", maGoi: "GOI_DN_NANG_CAO" },
  { hoTen: "Võ Ngọc Hân", ngaySinh: "1998-08-30", gioiTinh: "Nữ", cccd: "079198001105", soDienThoai: "0901112205", email: "ngochan@congty.vn", boPhan: "Marketing", maGoi: "GOI_DN_CO_BAN" },
];

export default function CorporateBookingPanel({ canAdd }) {
  const [subTab, setSubTab] = useState("groups"); // 'groups' | 'packages'
  const [packagesData, setPackagesData] = useState({ packages: [], catalog: { dichVuList: [], dvktList: [] } });
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [groupDetail, setGroupDetail] = useState(null);
  const [billingData, setBillingData] = useState(null);
  const [detailTab, setDetailTab] = useState("members"); // 'members' | 'billing'
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // Create group form
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupForm, setGroupForm] = useState({
    tenCongTy: "",
    maSoThue: "",
    nguoiLienHe: "",
    sdtLienHe: "",
    ngayKham: appointmentDateKey(),
    gioBatDau: "07:30",
    soNguoiMoiKhung: 20,
    thoiLuongKhungPhut: 60,
    idGoiMacDinh: "",
    ghiChu: "",
  });

  // Excel import preview
  const [previewRows, setPreviewRows] = useState([]);

  // Quick scan check-in
  const [repeatVisit, setRepeatVisit] = useState(null);
  const [scanInput, setScanInput] = useState("");
  const [qrModalMember, setQrModalMember] = useState(null);

  // Settle billing form
  const [settleForm, setSettleForm] = useState({ hinhThucTt: "CHUYEN_KHOAN", giamGia: 0, ghiChu: "" });

  // Create package form
  const [showCreatePkg, setShowCreatePkg] = useState(false);
  const [pkgForm, setPkgForm] = useState({ maGoi: "", tenGoi: "", moTa: "", giaGoi: "", selectedDvIds: [], selectedDvktIds: [] });

  const loadBaseData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pkgRes, grpRes] = await Promise.all([listCorporatePackages(), listCorporateGroups()]);
      if (pkgRes.status < 400) {
        setPackagesData(pkgRes.data);
        if (pkgRes.data?.packages?.length && !groupForm.idGoiMacDinh) {
          setGroupForm((prev) => ({ ...prev, idGoiMacDinh: String(pkgRes.data.packages[0].id) }));
        }
      }
      if (grpRes.status < 400) {
        const items = grpRes.data?.items || [];
        setGroups(items);
        if (items.length > 0 && !selectedGroupId) {
          setSelectedGroupId(items[0].id);
        }
      } else {
        setError(grpRes.data?.message || "Không tải được danh sách đoàn khám.");
      }
    } catch {
      setError("Không kết nối được tới API khám đoàn.");
    } finally {
      setLoading(false);
    }
  }, [groupForm.idGoiMacDinh, selectedGroupId]);

  const loadSelectedGroup = useCallback(async (id) => {
    if (!id) {
      setGroupDetail(null);
      setBillingData(null);
      return;
    }
    try {
      const [detRes, billRes] = await Promise.all([getCorporateGroupDetail(id), getCorporateBilling(id)]);
      if (detRes.status < 400) setGroupDetail(detRes.data);
      if (billRes.status < 400) setBillingData(billRes.data);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    if (selectedGroupId) loadSelectedGroup(selectedGroupId);
  }, [selectedGroupId, loadSelectedGroup]);

  const refreshAll = async (targetGroupId = selectedGroupId) => {
    await loadBaseData();
    if (targetGroupId) await loadSelectedGroup(targetGroupId);
  };

  // --- Handlers: Group ---
  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        ...groupForm,
        soNguoiMoiKhung: Number(groupForm.soNguoiMoiKhung) || 20,
        thoiLuongKhungPhut: Number(groupForm.thoiLuongKhungPhut) || 60,
        idGoiMacDinh: groupForm.idGoiMacDinh ? Number(groupForm.idGoiMacDinh) : null,
      };
      const res = await createCorporateGroup(payload);
      if (res.status >= 400) {
        setError(res.data?.message || "Không tạo được đoàn khám.");
      } else {
        setNotice(`Đã tạo đoàn khám ${res.data.maDoan} cho ${res.data.tenCongTy}.`);
        setShowCreateGroup(false);
        setGroupForm((prev) => ({ ...prev, tenCongTy: "", maSoThue: "", nguoiLienHe: "", sdtLienHe: "", ghiChu: "" }));
        setSelectedGroupId(res.data.id);
        await refreshAll(res.data.id);
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Handlers: Excel Template & Import ---
  const handleDownloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet(
      DEMO_EMPLOYEES.map((e) => ({
        HoTen: e.hoTen,
        NgaySinh: e.ngaySinh,
        GioiTinh: e.gioiTinh,
        Cccd: e.cccd,
        SoDienThoai: e.soDienThoai,
        Email: e.email,
        BoPhan: e.boPhan,
        MaGoi: e.maGoi,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DanhSachNhanVien");
    XLSX.writeFile(wb, "Mau_Import_Kham_Doan_TIUV.xlsx");
  };

  const handleExcelUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
        const normalized = rawRows
          .map((r) => ({
            hoTen: String(r.HoTen || r["Họ tên"] || r.hoTen || "").trim(),
            ngaySinh: String(r.NgaySinh || r["Ngày sinh"] || r.ngaySinh || "").trim(),
            gioiTinh: String(r.GioiTinh || r["Giới tính"] || r.gioiTinh || "").trim(),
            cccd: String(r.Cccd || r.CCCD || r.cccd || "").trim(),
            soDienThoai: String(r.SoDienThoai || r["SĐT"] || r.soDienThoai || "").trim(),
            email: String(r.Email || r.email || "").trim(),
            boPhan: String(r.BoPhan || r["Bộ phận"] || r.boPhan || "").trim(),
            maGoi: String(r.MaGoi || r["Mã gói"] || r.maGoi || "").trim(),
          }))
          .filter((r) => r.hoTen);
        if (normalized.length === 0) {
          setError("Không tìm thấy dòng hợp lệ (cần có cột HoTen / Họ tên).");
        } else {
          setPreviewRows(normalized);
          setNotice(`Đã đọc ${normalized.length} nhân viên từ file ${file.name}. Bấm "Xác nhận nhập lịch" để lưu.`);
        }
      } catch {
        setError("Không đọc được file Excel. Vui lòng dùng đúng file mẫu .xlsx hoặc .csv.");
      }
    };
    reader.readAsArrayBuffer(file);
    event.target.value = "";
  };

  const handleConfirmImport = async (rowsToImport = previewRows) => {
    if (!selectedGroupId || !rowsToImport.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await importCorporateEmployees(selectedGroupId, rowsToImport);
      if (res.status >= 400) {
        setError(res.data?.message || "Nhập danh sách thất bại.");
      } else {
        setNotice(res.data?.message || "Nhập danh sách thành công.");
        setPreviewRows([]);
        await refreshAll(selectedGroupId);
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Handlers: Quick Check-in ---
  const handleQuickCheckIn = async (payload) => {
    if (!selectedGroupId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setRepeatVisit(null);
      const res = await quickCheckInCorporate(selectedGroupId, payload);
      if (res.data?.state === "NEED_ADDITIONAL_VISIT_REASON" && !payload.checkInAll) {
        setRepeatVisit({ groupId: selectedGroupId, payload });
      }
      if (res.status >= 400) {
        setError(res.data?.message || "Check-in thất bại.");
      } else {
        const first = res.data?.results?.[0];
        const extra =
          res.data?.checkedInCount === 1 && first
            ? ` · Phòng: ${first.phongKham} · Mã HS: ${first.maHs} · Tự gán ${first.serviceCount} DV khám & ${first.clsCount} CLS.`
            : "";
        setNotice(`${res.data?.message}${extra}`);
        setScanInput("");
        await refreshAll(selectedGroupId);
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Handlers: Settle Billing ---
  const handleSettle = async (e) => {
    e.preventDefault();
    if (!selectedGroupId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await settleCorporateBilling(selectedGroupId, {
        hinhThucTt: settleForm.hinhThucTt,
        giamGia: Number(settleForm.giamGia) || 0,
        ghiChu: settleForm.ghiChu,
      });
      if (res.status >= 400) {
        setError(res.data?.message || "Quyết toán thất bại.");
      } else {
        setNotice(res.data?.message || "Đã xuất hóa đơn tổng thành công.");
        await refreshAll(selectedGroupId);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportBillingExcel = () => {
    if (!billingData) return;
    const rows = (billingData.lines || []).map((l, idx) => ({
      STT: idx + 1,
      MaDatLich: l.maDatLich,
      MaBN: l.maBn,
      HoTen: l.hoTen,
      CCCD: l.cccd || "",
      MaHoSo: l.maHs || "",
      GoiKham: l.tenGoi,
      SoDichVu: l.soDichVu,
      SoCLS: l.soCls,
      ThanhTien: l.thanhTien,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BangKeQuyetToan");
    XLSX.writeFile(wb, `QuyetToan_${billingData.group?.maDoan || "DoanKham"}.xlsx`);
  };

  // --- Handlers: Packages ---
  const toggleSelection = (listKey, id) => {
    setPkgForm((prev) => {
      const exists = prev[listKey].includes(id);
      return { ...prev, [listKey]: exists ? prev[listKey].filter((x) => x !== id) : [...prev[listKey], id] };
    });
  };

  const handleCreatePackage = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const items = [
        ...pkgForm.selectedDvIds.map((id) => ({ loaiMuc: "DICH_VU", idDichVu: id, soLuong: 1 })),
        ...pkgForm.selectedDvktIds.map((id) => ({ loaiMuc: "DVKT", idDvkt: id, soLuong: 1 })),
      ];
      const res = await createCorporatePackage({
        maGoi: pkgForm.maGoi || null,
        tenGoi: pkgForm.tenGoi,
        moTa: pkgForm.moTa,
        giaGoi: pkgForm.giaGoi ? Number(pkgForm.giaGoi) : null,
        items,
      });
      if (res.status >= 400) {
        setError(res.data?.message || "Không tạo được gói khám.");
      } else {
        setNotice(`Đã tạo gói khám ${res.data.tenGoi} (${formatCurrency(res.data.giaGoi)}).`);
        setShowCreatePkg(false);
        setPkgForm({ maGoi: "", tenGoi: "", moTa: "", giaGoi: "", selectedDvIds: [], selectedDvktIds: [] });
        await loadBaseData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePackage = async (id) => {
    setBusy(true);
    try {
      await deleteCorporatePackage(id);
      setNotice("Đã ẩn gói khám doanh nghiệp.");
      await loadBaseData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation: Đoàn khám vs Gói khám doanh nghiệp */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab("groups")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-semibold transition ${
              subTab === "groups" ? "bg-[#0077B6] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Building2 size={16} /> Đoàn khám công ty ({groups.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("packages")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-semibold transition ${
              subTab === "packages" ? "bg-[#0077B6] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Package size={16} /> Gói khám doanh nghiệp ({packagesData.packages?.length || 0})
          </button>
        </div>

        {canAdd && subTab === "groups" && (
          <button type="button" className={primaryButton} onClick={() => setShowCreateGroup((v) => !v)}>
            <Plus size={16} /> Tạo đoàn công ty mới
          </button>
        )}
        {canAdd && subTab === "packages" && (
          <button type="button" className={primaryButton} onClick={() => setShowCreatePkg((v) => !v)}>
            <Plus size={16} /> Tạo gói khám mới
          </button>
        )}
      </div>

      {notice && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
          {repeatVisit?.groupId === selectedGroupId && repeatVisit && (
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => {
              event.preventDefault();
              const reason = event.currentTarget.elements.reason.value.trim();
              if (reason) handleQuickCheckIn({ ...repeatVisit.payload, lyDoTaoThemLuotTrongNgay: reason });
            }}>
              <input name="reason" required maxLength={300} aria-label="Lý do khám lại" placeholder="Nhập lý do khám lại trong ngày"
                className="min-w-0 flex-1 rounded border border-slate-300 bg-white p-2 text-slate-800" />
              <button type="submit" disabled={busy} className="rounded bg-sky-700 px-3 py-2 text-white">Xác nhận check-in</button>
            </form>
          )}
        </div>
      )}

      {/* ==================== TAB 1: ĐOÀN KHÁM CÔNG TY ==================== */}
      {subTab === "groups" && (
        <>
          {showCreateGroup && (
            <form onSubmit={handleCreateGroup} className="rounded-xl border border-sky-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Tạo hợp đồng / đoàn khám công ty</h2>
                <button type="button" className="text-sm text-slate-500 hover:text-slate-800" onClick={() => setShowCreateGroup(false)}>
                  Đóng
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="text-sm font-medium text-slate-700">
                  Tên công ty *
                  <input required className={`${inputClass} mt-1`} placeholder="VD: Công ty TNHH Công nghệ ABC" value={groupForm.tenCongTy} onChange={(e) => setGroupForm({ ...groupForm, tenCongTy: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Mã số thuế
                  <input className={`${inputClass} mt-1`} placeholder="0312345678" value={groupForm.maSoThue} onChange={(e) => setGroupForm({ ...groupForm, maSoThue: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Gói khám mặc định
                  <select className={`${inputClass} mt-1`} value={groupForm.idGoiMacDinh} onChange={(e) => setGroupForm({ ...groupForm, idGoiMacDinh: e.target.value })}>
                    {(packagesData.packages || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.tenGoi} ({formatCurrency(p.giaGoi)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Người liên hệ
                  <input className={`${inputClass} mt-1`} placeholder="HR / Đại diện công ty" value={groupForm.nguoiLienHe} onChange={(e) => setGroupForm({ ...groupForm, nguoiLienHe: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  SĐT liên hệ
                  <input className={`${inputClass} mt-1`} placeholder="090xxxxxxx" value={groupForm.sdtLienHe} onChange={(e) => setGroupForm({ ...groupForm, sdtLienHe: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Ngày khám *
                  <input type="date" required className={`${inputClass} mt-1`} value={groupForm.ngayKham} onChange={(e) => setGroupForm({ ...groupForm, ngayKham: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Giờ bắt đầu ca đầu
                  <input type="time" className={`${inputClass} mt-1`} value={groupForm.gioBatDau} onChange={(e) => setGroupForm({ ...groupForm, gioBatDau: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Tự chia slot: Số người / khung
                  <input type="number" min={1} max={200} className={`${inputClass} mt-1`} value={groupForm.soNguoiMoiKhung} onChange={(e) => setGroupForm({ ...groupForm, soNguoiMoiKhung: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Thời lượng mỗi khung (phút)
                  <input type="number" min={15} max={240} step={15} className={`${inputClass} mt-1`} value={groupForm.thoiLuongKhungPhut} onChange={(e) => setGroupForm({ ...groupForm, thoiLuongKhungPhut: e.target.value })} />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className={secondaryButton} onClick={() => setShowCreateGroup(false)}>Hủy</button>
                <button type="submit" disabled={busy} className={primaryButton}>Lưu đoàn khám</button>
              </div>
            </form>
          )}

          <div className="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
            {/* Left sidebar: list of corporate groups */}
            <aside className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3">
                <h3 className="text-sm font-semibold text-slate-900">Danh sách đoàn ({groups.length})</h3>
              </div>
              {loading && <p className="p-4 text-sm text-slate-500">Đang tải…</p>}
              {!loading && groups.length === 0 && (
                <div className="p-5 text-center text-sm text-slate-500">
                  Chưa có đoàn công ty nào. Bấm <strong>Tạo đoàn công ty mới</strong> để bắt đầu.
                </div>
              )}
              <ul className="divide-y divide-slate-100">
                {groups.map((g) => {
                  const active = g.id === selectedGroupId;
                  return (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedGroupId(g.id)}
                        className={`w-full px-4 py-3 text-left transition ${active ? "bg-sky-50" : "hover:bg-slate-50"}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 truncate">{g.tenCongTy}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${g.trangThai === "DA_QUYET_TOAN" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800"}`}>
                            {g.trangThai === "DA_QUYET_TOAN" ? "Đã quyết toán" : "Đang mở"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {g.maDoan} · {formatAppointmentDate(g.ngayKham)}
                        </p>
                        <p className="mt-1 text-xs font-medium text-slate-700">
                          Check-in: {g.checkedInCount}/{g.totalBooked} · {formatCurrency(g.tongTienHoaDon ?? g.estimatedTotal)}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            {/* Right panel: selected group workspace */}
            <section className="space-y-4">
              {!groupDetail ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  Chọn một đoàn công ty bên trái hoặc tạo đoàn mới để import danh sách nhân viên, check-in nhanh và quyết toán gộp.
                </div>
              ) : (
                <>
                  {/* Group header summary */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-bold text-slate-900">{groupDetail.group.tenCongTy}</h2>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            {groupDetail.group.maDoan}
                          </span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${groupDetail.group.trangThai === "DA_QUYET_TOAN" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800"}`}>
                            {groupDetail.group.trangThai === "DA_QUYET_TOAN" ? `Đã quyết toán (${groupDetail.group.maHoaDonTong})` : "Đang tiếp nhận"}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">
                          Ngày khám: <strong>{formatAppointmentDate(groupDetail.group.ngayKham)}</strong> · Ca đầu: <strong>{groupDetail.group.gioBatDau}</strong> · Tự chia <strong>{groupDetail.group.soNguoiMoiKhung} người / {groupDetail.group.thoiLuongKhungPhut} phút</strong>
                          {groupDetail.group.tenGoiMacDinh ? ` · Gói mặc định: ${groupDetail.group.tenGoiMacDinh}` : ""}
                        </p>
                      </div>

                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                        <button
                          type="button"
                          onClick={() => setDetailTab("members")}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${detailTab === "members" ? "bg-white text-sky-800 shadow-sm" : "text-slate-600"}`}
                        >
                          <Users size={15} /> Nhân viên & Check-in ({groupDetail.members.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailTab("billing")}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${detailTab === "billing" ? "bg-white text-sky-800 shadow-sm" : "text-slate-600"}`}
                        >
                          <Receipt size={15} /> Quyết toán công ty
                        </button>
                      </div>
                    </div>

                    {/* Auto-slot pills */}
                    {groupDetail.slotSummary?.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 self-center mr-1">Khung giờ tự chia:</span>
                        {groupDetail.slotSummary.map((s) => (
                          <span key={s.slot} className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900">
                            {s.slot}: <strong>{s.checkedIn}/{s.total}</strong> đã check-in
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* ---------- DETAIL TAB A: IMPORT + QUICK CHECK-IN ---------- */}
                  {detailTab === "members" && (
                    <>
                      {/* Action bar: Excel import + Quick QR/CCCD scanner */}
                      {canAdd && groupDetail.group.trangThai !== "DA_QUYET_TOAN" && (
                        <div className="grid gap-4 md:grid-cols-2">
                          {/* Box 1: Import Excel hàng loạt */}
                          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <FileSpreadsheet size={17} className="text-sky-700" /> 1. Nhập danh sách Excel (tự chống trùng & chia giờ)
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button type="button" className={secondaryButton} onClick={handleDownloadTemplate}>
                                <Download size={15} /> Tải Excel mẫu
                              </button>
                              <label className={`${primaryButton} cursor-pointer`}>
                                <Upload size={15} /> Chọn file Excel
                                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleExcelUpload} />
                              </label>
                              <button
                                type="button"
                                disabled={busy}
                                className={secondaryButton}
                                onClick={() => handleConfirmImport(DEMO_EMPLOYEES)}
                                title="Thêm nhanh 5 nhân viên mẫu để thử ngay"
                              >
                                <Zap size={15} className="text-amber-500" /> Nạp nhanh 5 NV demo
                              </button>
                            </div>
                          </div>

                          {/* Box 2: Quét QR / CCCD Check-in siêu tốc */}
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (scanInput.trim()) handleQuickCheckIn({ codeOrCccd: scanInput.trim() });
                            }}
                            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                          >
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <ScanLine size={17} className="text-emerald-700" /> 2. Check-in siêu tốc (Quét QR / CCCD / Mã BN)
                            </div>
                            <div className="flex gap-2">
                              <input
                                className={inputClass}
                                placeholder="Quét mã LD-... hoặc nhập CCCD / SĐT rồi Enter"
                                value={scanInput}
                                onChange={(e) => setScanInput(e.target.value)}
                              />
                              <button type="submit" disabled={busy || !scanInput.trim()} className={emeraldButton}>
                                Check-in
                              </button>
                            </div>
                          </form>
                        </div>
                      )}

                      {/* Excel preview confirmation box */}
                      {previewRows.length > 0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-amber-900">
                              Xem trước {previewRows.length} nhân viên từ file Excel (sẽ tự chống trùng CCCD/SĐT & tự chia khung giờ)
                            </p>
                            <div className="flex gap-2">
                              <button type="button" className={secondaryButton} onClick={() => setPreviewRows([])}>Hủy</button>
                              <button type="button" disabled={busy} className={primaryButton} onClick={() => handleConfirmImport(previewRows)}>
                                Xác nhận nhập {previewRows.length} lịch hẹn
                              </button>
                            </div>
                          </div>
                          <div className="max-h-44 overflow-y-auto rounded-lg border border-amber-200 bg-white">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 text-slate-600">
                                <tr>
                                  <th className="px-3 py-2">Họ tên</th>
                                  <th className="px-3 py-2">CCCD</th>
                                  <th className="px-3 py-2">SĐT</th>
                                  <th className="px-3 py-2">Bộ phận</th>
                                  <th className="px-3 py-2">Mã gói</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {previewRows.map((r, i) => (
                                  <tr key={i}>
                                    <td className="px-3 py-1.5 font-medium">{r.hoTen}</td>
                                    <td className="px-3 py-1.5">{r.cccd}</td>
                                    <td className="px-3 py-1.5">{r.soDienThoai}</td>
                                    <td className="px-3 py-1.5">{r.boPhan}</td>
                                    <td className="px-3 py-1.5">{r.maGoi || "(Mặc định)"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Member table */}
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                          <h3 className="text-sm font-semibold text-slate-900">
                            Danh sách nhân viên đoàn ({groupDetail.members.length})
                          </h3>
                          {canAdd &&
                            groupDetail.group.trangThai !== "DA_QUYET_TOAN" &&
                            groupDetail.members.some((m) => m.canCheckIn) && (
                              <button
                                type="button"
                                disabled={busy}
                                className={emeraldButton}
                                onClick={() => handleQuickCheckIn({ checkInAll: true })}
                              >
                                <CheckCircle2 size={15} /> Check-in nhanh tất cả còn lại
                              </button>
                            )}
                        </div>
                        {groupDetail.members.length === 0 ? (
                          <div className="p-8 text-center text-sm text-slate-500">
                            Chưa có nhân viên nào trong đoàn. Hãy chọn file Excel hoặc bấm <strong>Nạp nhanh 5 NV demo</strong> ở trên.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                                <tr>
                                  <th className="px-4 py-3">Khung giờ</th>
                                  <th className="px-4 py-3">Nhân viên / CCCD</th>
                                  <th className="px-4 py-3">Gói khám</th>
                                  <th className="px-4 py-3">Trạng thái / Phòng</th>
                                  <th className="px-4 py-3 text-right">Thao tác</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {groupDetail.members.map((m) => (
                                  <tr key={m.appointmentId} className="hover:bg-slate-50/70">
                                    <td className="px-4 py-3 font-semibold tabular-nums text-slate-800 whitespace-nowrap">
                                      {m.gioBatDau} – {m.gioKetThuc}
                                      <div className="text-xs font-normal text-slate-500">{m.maDatLich}</div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="font-semibold text-slate-900">{m.benhNhan?.hoTen}</div>
                                      <div className="text-xs text-slate-500">
                                        {[m.benhNhan?.maBn, m.benhNhan?.cccd && `CCCD: ${m.benhNhan.cccd}`, m.benhNhan?.soDienThoai]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="font-medium text-slate-800">{m.goiKham?.tenGoi || "—"}</div>
                                      {m.goiKham && <div className="text-xs text-sky-700">{formatCurrency(m.goiKham.giaGoi)}</div>}
                                    </td>
                                    <td className="px-4 py-3">
                                      {m.trangThai === "DA_CHECKIN" ? (
                                        <div>
                                          <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                            Đã check-in
                                          </span>
                                          <div className="mt-1 text-xs text-slate-600">
                                            {m.phongKham || "Đã phân phòng"} {m.maHs ? `· ${m.maHs}` : ""}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="inline-block rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                                          Đã đặt
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-2">
                                        <button
                                          type="button"
                                          className={secondaryButton}
                                          title="Xem mã QR check-in"
                                          onClick={() => setQrModalMember(m)}
                                        >
                                          <QrCode size={15} />
                                        </button>
                                        {m.idHoSo ? (
                                          <Link to={`/tiep-don/nhap?encounterId=${m.idHoSo}`} className={secondaryButton}>
                                            Mở hồ sơ
                                          </Link>
                                        ) : (
                                          canAdd &&
                                          m.canCheckIn && (
                                            <button
                                              type="button"
                                              disabled={busy}
                                              className={emeraldButton}
                                              onClick={() => handleQuickCheckIn({ appointmentId: m.appointmentId })}
                                            >
                                              Check-in 1 chạm
                                            </button>
                                          )
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* ---------- DETAIL TAB B: QUYẾT TOÁN GỘP CÔNG TY ---------- */}
                  {detailTab === "billing" && billingData && (
                    <div className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                          <div className="text-xs text-slate-500">Tổng nhân viên đặt</div>
                          <div className="mt-1 text-xl font-bold text-slate-900">{billingData.summary.totalBooked}</div>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                          <div className="text-xs text-emerald-700">Thực tế đã check-in</div>
                          <div className="mt-1 text-xl font-bold text-emerald-900">{billingData.summary.checkedInCount}</div>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                          <div className="text-xs text-slate-500">Chưa đến</div>
                          <div className="mt-1 text-xl font-bold text-slate-700">{billingData.summary.notArrivedCount}</div>
                        </div>
                        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
                          <div className="text-xs text-sky-700">Tổng tiền quyết toán</div>
                          <div className="mt-1 text-xl font-bold text-sky-900">{formatCurrency(billingData.summary.grandTotal)}</div>
                        </div>
                      </div>

                      {billingData.invoice ? (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-bold text-emerald-900">
                              Đã xuất hóa đơn tổng công ty: {billingData.invoice.maHd}
                            </div>
                            <p className="mt-1 text-sm text-emerald-800">
                              Hình thức: <strong>{billingData.invoice.hinhThucTt}</strong> · Tổng thanh toán:{" "}
                              <strong>{formatCurrency(billingData.invoice.tongTien)}</strong>
                            </p>
                          </div>
                          <button type="button" className={secondaryButton} onClick={handleExportBillingExcel}>
                            <Download size={15} /> Xuất bảng kê Excel
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleSettle} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-slate-900">Xuất 1 hóa đơn tổng cho công ty (chỉ tính người đã check-in)</h3>
                            <button type="button" className={secondaryButton} onClick={handleExportBillingExcel}>
                              <Download size={15} /> Xuất bảng kê Excel
                            </button>
                          </div>
                          <div className="grid gap-3 md:grid-cols-3">
                            <label className="text-sm font-medium text-slate-700">
                              Hình thức thanh toán
                              <select className={`${inputClass} mt-1`} value={settleForm.hinhThucTt} onChange={(e) => setSettleForm({ ...settleForm, hinhThucTt: e.target.value })}>
                                <option value="CHUYEN_KHOAN">Chuyển khoản công ty</option>
                                <option value="TIEN_MAT">Tiền mặt</option>
                              </select>
                            </label>
                            <label className="text-sm font-medium text-slate-700">
                              Chiết khấu hợp đồng (đ)
                              <input type="number" min={0} className={`${inputClass} mt-1`} value={settleForm.giamGia} onChange={(e) => setSettleForm({ ...settleForm, giamGia: e.target.value })} />
                            </label>
                            <label className="text-sm font-medium text-slate-700">
                              Ghi chú quyết toán
                              <input className={`${inputClass} mt-1`} placeholder="Số hợp đồng / đợt thanh toán" value={settleForm.ghiChu} onChange={(e) => setSettleForm({ ...settleForm, ghiChu: e.target.value })} />
                            </label>
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={busy || billingData.summary.checkedInCount === 0}
                              className={emeraldButton}
                            >
                              <Receipt size={16} /> Xuất hóa đơn tổng ({formatCurrency(Math.max(0, billingData.summary.grandTotal - Number(settleForm.giamGia || 0)))})
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                            <tr>
                              <th className="px-4 py-3">Nhân viên</th>
                              <th className="px-4 py-3">Mã hồ sơ</th>
                              <th className="px-4 py-3">Gói khám</th>
                              <th className="px-4 py-3">Đã gán tự động</th>
                              <th className="px-4 py-3 text-right">Thành tiền</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {billingData.lines.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                                  Chưa có nhân viên nào check-in.
                                </td>
                              </tr>
                            ) : (
                              billingData.lines.map((l) => (
                                <tr key={l.appointmentId}>
                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-slate-900">{l.hoTen}</div>
                                    <div className="text-xs text-slate-500">{l.maBn}</div>
                                  </td>
                                  <td className="px-4 py-3 text-slate-700">{l.maHs || "—"}</td>
                                  <td className="px-4 py-3 text-slate-800">{l.tenGoi}</td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {l.soDichVu} DV khám · {l.soCls} CLS
                                  </td>
                                  <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatCurrency(l.thanhTien)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </>
      )}

      {/* ==================== TAB 2: GÓI KHÁM DOANH NGHIỆP ==================== */}
      {subTab === "packages" && (
        <div className="space-y-4">
          {showCreatePkg && (
            <form onSubmit={handleCreatePackage} className="rounded-xl border border-sky-200 bg-white p-5 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">Tạo gói khám doanh nghiệp mới (Combo dịch vụ + CLS)</h3>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="text-sm font-medium text-slate-700">
                  Mã gói (tùy chọn)
                  <input className={`${inputClass} mt-1`} placeholder="VD: GOI_DN_VIP" value={pkgForm.maGoi} onChange={(e) => setPkgForm({ ...pkgForm, maGoi: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Tên gói *
                  <input required className={`${inputClass} mt-1`} placeholder="Gói khám tổng quát VIP" value={pkgForm.tenGoi} onChange={(e) => setPkgForm({ ...pkgForm, tenGoi: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Giá trọn gói (để trống = tự cộng)
                  <input type="number" min={0} className={`${inputClass} mt-1`} placeholder="Tự tính theo dịch vụ" value={pkgForm.giaGoi} onChange={(e) => setPkgForm({ ...pkgForm, giaGoi: e.target.value })} />
                </label>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 text-xs font-semibold uppercase text-slate-600">Chọn dịch vụ khám</div>
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {(packagesData.catalog?.dichVuList || []).map((dv) => (
                      <label key={dv.id} className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input type="checkbox" checked={pkgForm.selectedDvIds.includes(dv.id)} onChange={() => toggleSelection("selectedDvIds", dv.id)} />
                          {dv.ten}
                        </span>
                        <span className="text-xs text-slate-500">{formatCurrency(dv.donGia)}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 text-xs font-semibold uppercase text-slate-600">Chọn dịch vụ cận lâm sàng (CLS)</div>
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {(packagesData.catalog?.dvktList || []).map((d) => (
                      <label key={d.id} className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input type="checkbox" checked={pkgForm.selectedDvktIds.includes(d.id)} onChange={() => toggleSelection("selectedDvktIds", d.id)} />
                          {d.ten}
                        </span>
                        <span className="text-xs text-slate-500">{formatCurrency(d.donGia)}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className={secondaryButton} onClick={() => setShowCreatePkg(false)}>Hủy</button>
                <button type="submit" disabled={busy} className={primaryButton}>Lưu gói khám</button>
              </div>
            </form>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {(packagesData.packages || []).map((pkg) => (
              <div key={pkg.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">{pkg.maGoi}</span>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{pkg.tenGoi}</h3>
                    </div>
                    <span className="text-base font-bold text-[#0077B6]">{formatCurrency(pkg.giaGoi)}</span>
                  </div>
                  {pkg.moTa && <p className="mt-1 text-xs text-slate-600">{pkg.moTa}</p>}
                  <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm text-slate-700">
                    {(pkg.items || []).map((it) => (
                      <li key={it.id} className="flex items-center justify-between gap-2">
                        <span>
                          <span className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${it.loaiMuc === "DICH_VU" ? "bg-indigo-50 text-indigo-700" : "bg-amber-50 text-amber-800"}`}>
                            {it.loaiMuc === "DICH_VU" ? "Khám" : "CLS"}
                          </span>
                          {it.ten || it.ma}
                        </span>
                        <span className="text-xs text-slate-500">{formatCurrency(it.donGia)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {canAdd && (
                  <div className="flex justify-end border-t border-slate-100 pt-2">
                    <button type="button" className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline" onClick={() => handleDeletePackage(pkg.id)}>
                      <Trash2 size={13} /> Ẩn gói
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal hiển thị mã QR / mã check-in */}
      {qrModalMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setQrModalMember(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-slate-900">Phiếu mã Check-in nhanh</h3>
            <p className="text-sm font-semibold text-sky-800">{qrModalMember.benhNhan?.hoTen}</p>
            <div className="mx-auto flex h-36 w-36 flex-col items-center justify-center rounded-xl border-2 border-dashed border-sky-300 bg-sky-50">
              <QrCode size={72} className="text-sky-900" />
              <span className="mt-2 font-mono text-xs font-bold text-sky-950">{qrModalMember.maDatLich}</span>
            </div>
            <p className="text-xs text-slate-600">
              Khung giờ: <strong>{qrModalMember.gioBatDau} – {qrModalMember.gioKetThuc}</strong>
              {qrModalMember.benhNhan?.cccd ? ` · CCCD: ${qrModalMember.benhNhan.cccd}` : ""}
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                className={secondaryButton}
                onClick={() => {
                  setScanInput(qrModalMember.maDatLich);
                  setQrModalMember(null);
                }}
              >
                Điền vào ô quét
              </button>
              <button type="button" className={primaryButton} onClick={() => setQrModalMember(null)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
