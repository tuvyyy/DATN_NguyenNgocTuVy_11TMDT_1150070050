// src/pages/bacsi/modals/ModalKeDonThuoc.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, X, Search } from "lucide-react";
import { toast } from "react-toastify";
import Swal from "sweetalert2";
import DemoCaseMenu from "../../../components/DemoCaseMenu";
import { PRESCRIPTION_CASES, createDemoPrescriptionCase } from "../../../utils/demoFill";

// ✅ Các API dùng cho modal (tùy file DonThuocApi.js của bạn)
import {
  apiGetThuocList,
  apiGetDonTheoLanKham,
  apiCheckDonThuoc,
  apiCreateDonThuoc,
  apiUpdateDonThuoc,
} from "../../../api/DonThuocApi";


// ======================
// Helper
// ======================
const fmtVnd = (n) =>
  typeof n === "number"
    ? n.toLocaleString("vi-VN", {
        style: "currency",
        currency: "VND",
        maximumFractionDigits: 0,
      })
    : "";

// ICD code with the doctor's own words; the disease name is left out when the words already say it.
export const diagnosisLabel = (disease, text) => {
  const words = text?.trim() || "";
  if (!disease?.ma) return words;
  const name = disease.ten || "";
  if (words.toLowerCase().includes(name.toLowerCase())) return `${disease.ma} - ${words}`;
  return [`${disease.ma} - ${name}`, words].filter(Boolean).join(". ");
};

const toInt = (v, def = 0) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? def : n;
};

// ======================
// Hộp thoại an toàn kê đơn
// Đỏ (lỗi): chặn lưu, "Đồng ý" chỉ đóng hộp thoại.
// Vàng (cảnh báo): "Đồng ý" xác nhận đã đọc và vẫn lưu đơn.
// ======================
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const safetyList = (items, color) =>
  `<ul style="margin:0;padding-left:1.25rem;text-align:left;line-height:1.6;font-weight:600;color:${color}">` +
  items.map((item) => `<li>${escapeHtml(item)}</li>`).join("") +
  "</ul>";

export const showPrescriptionErrors = (errors = [], warnings = []) =>
  Swal.fire({
    icon: "error",
    title: "Đơn thuốc bị chặn",
    html:
      safetyList(errors, "#b91c1c") +
      (warnings.length
        ? `<p style="margin:14px 0 6px;text-align:left;font-weight:700;color:#b45309">Cảnh báo kèm theo:</p>${safetyList(warnings, "#b45309")}`
        : "") +
      '<p style="margin-top:14px;color:#475569">Sửa đơn thuốc rồi lưu lại.</p>',
    width: 640,
    confirmButtonText: "Đồng ý",
    confirmButtonColor: "#dc2626",
    allowOutsideClick: false,
  });

export const showPrescriptionWarnings = (warnings = []) =>
  Swal.fire({
    icon: "warning",
    title: "Cảnh báo kê đơn",
    html: safetyList(warnings, "#b45309") + '<p style="margin-top:12px;color:#475569">Bấm Đồng ý để vẫn lưu đơn thuốc.</p>',
    width: 460,
    confirmButtonText: "Đồng ý",
    confirmButtonColor: "#d97706",
    allowOutsideClick: false,
  });

// ======================
// Component chính
// ======================
export default function ModalKeDonThuoc({
  isOpen,
  onClose,
  idLanKham,
  idBenhNhan,
  idBacSi,
  clinicalContext,
  donCu, // có/không đều được, modal sẽ tự load theo idLanKham nếu cần
  onSaved,
}) {
  const [loadingThuoc, setLoadingThuoc] = useState(false);
  const [thuocList, setThuocList] = useState([]);

  const [search, setSearch] = useState("");

  // Map theo idThuoc => detail dòng đã chọn
  const [selectedMap, setSelectedMap] = useState({});
  const demoIdsRef = useRef("");
  const selectedList = useMemo(
    () => Object.values(selectedMap),
    [selectedMap]
  );

  const [donId, setDonId] = useState(null); // để biết là create hay update
  const [extra,setExtra]=useState({});
  const [ghiChuDon, setGhiChuDon] = useState("");

  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkResult, setCheckResult] = useState(null); // {errors:[], warnings:[]}

  // ================================
  // Load danh sách thuốc
  // ================================
  useEffect(() => {
    if (!isOpen) return;

    async function loadThuoc() {
      try {
        setLoadingThuoc(true);

        // gọi API lấy danh sách thuốc
        const res = await apiGetThuocList({
          keyword: "",
          page: 1,
          pageSize: 500,
        });

        // tùy backend trả gì
        const list =
          res?.data?.items ||
          res?.data?.data ||
          res?.data ||
          [];

        setThuocList(list);
      } catch (err) {
        console.error(err);
        toast.error("Không tải được danh sách thuốc!");
      } finally {
        setLoadingThuoc(false);
      }
    }

    loadThuoc();
  }, [isOpen]);


  // ================================
  // Load đơn cũ theo lần khám (nếu có)
  // ================================
  useEffect(() => {
    if (!isOpen || !idLanKham) return;

    async function loadDonCu() {
      try {
        const res = await apiGetDonTheoLanKham(idLanKham);
        const data = res?.data;
        if (!data || !data.chiTiet || data.chiTiet.length === 0) {
          setDonId(null);
          setSelectedMap({});
          setGhiChuDon(data?.ghiChu || "");
          return;
        }

        setExtra({canNangKe:data.canNangKe,nguoiDuaTre:data.nguoiDuaTre,maBaoHiem:data.maBaoHiem,lienHeKe:data.lienHeKe});
        setDonId(data.id || null);
        setGhiChuDon(data.ghiChu || "");

        const map = {};
        data.chiTiet.forEach((ct) => {
          map[ct.idThuoc] = {
            idThuoc: ct.idThuoc,
            ma: ct.maThuoc || ct.idThuoc,
            ten: ct.tenThuoc,
            hoatChat: ct.hoatChat || ct.HoatChat || "",
            loaiThuoc: ct.loaiThuoc || ct.LoaiThuoc || "",
            donVi: ct.donVi,
            donGia: ct.donGia || 0,
            soLuongTon: ct.soLuongTon || 0,

            soNgay: ct.soNgayUong || "",
            ...Object.fromEntries(doseTimes.map(([k])=>[k,ct.loaiTen ? ct[k]||"" : ""])),
            loaiTen:ct.loaiTen || "",hoatChatKe:ct.hoatChatKe||"",hamLuongKe:ct.hamLuongKe||"",
            legacy:ct.loaiTen ? null : "Dữ liệu gốc · SL "+ct.soLuong+" · "+doseTimes.map(([k,label])=>label+" "+(ct[k]??"—")).join(", "),
            cachDung: ct.ghiChu || "",
            duongDung: ct.duongDung || "",
          };
        });

        setSelectedMap(map);
      } catch (err) {
        console.error(err);
        // Không có đơn cũ cũng không sao
        setDonId(null);
        setSelectedMap({});
      }
    }

    loadDonCu();
  }, [isOpen, idLanKham]);

  // Reset khi đóng modal
  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setSelectedMap({});
      setDonId(null);
      setGhiChuDon("");
      setExtra({});
      setCheckResult(null);
      setChecking(false);
      setSaving(false);
    }
  }, [isOpen]);

  // ================================
  // Filter trên danh sách thuốc
  // ================================
  const filteredThuoc = useMemo(() => {
    if (!search) return thuocList;
    const s = search.toLowerCase();

    return thuocList.filter(
      (t) =>
        `${t.ma || ""} ${t.ten || ""} ${t.tenThuoc || ""}`
          .toLowerCase()
          .includes(s)
    );
  }, [thuocList, search]);

  const duplicateIngredients = useMemo(() => {
    const groups = new Map();
    selectedList.forEach((item) => {
      // Catalogue ingredient first, then the INN the doctor entered, then the drug name.
      const key = String(item.hoatChat || item.hoatChatKe || item.ten || "").trim().toLowerCase();
      if (!key) return;
      groups.set(key, [...(groups.get(key) || []), item.ten]);
    });
    return [...groups.entries()]
      .filter(([, names]) => names.length > 1)
      .map(([ingredient, names]) => ({ ingredient, names }));
  }, [selectedList]);


  // ================================
  // Handle chọn thuốc
  // ================================
  const toggleThuoc = (row) => {
    const id = row.id || row.idThuoc || row.id_thuoc;
    if (!id) return;

    setSelectedMap((old) => {
      const clone = { ...old };
      if (clone[id]) {
        delete clone[id];
      } else {
        clone[id] = createSelectedItem(row, id);
      }
      return clone;
    });
  };

  // Presentation shortcut: picks sample drugs with full dosing; the doctor still checks and saves.
  const fillDemoPrescription = async (demoCase) => {
    if (saving || checking) return;
    const demo = createDemoPrescriptionCase(thuocList, demoCase.id);
    if (!demo.items.length) {
      toast.warning(`Danh mục thuốc chưa có: ${demo.missing.join(", ")}. Không dựng được case "${demoCase.title}".`);
      return;
    }
    // Switching between sample prescriptions needs no question; drugs the doctor picked still do.
    const currentIds = Object.keys(selectedMap).sort().join();
    if (selectedList.length && currentIds !== demoIdsRef.current) {
      const answer = await Swal.fire({
        icon: "question",
        title: "Thay các thuốc đang chọn bằng đơn mẫu?",
        showCancelButton: true,
        confirmButtonText: "Kê đơn mẫu",
        cancelButtonText: "Giữ nguyên",
        confirmButtonColor: "#7c3aed",
      });
      if (!answer.isConfirmed) return;
    }

    const map = {};
    demo.items.forEach(({ row, fields }) => {
      const id = row.id || row.idThuoc || row.id_thuoc;
      if (id) map[id] = { ...createSelectedItem(row, id), ...fields };
    });
    demoIdsRef.current = Object.keys(map).sort().join();
    setSelectedMap(map);
    setGhiChuDon((old) => old.trim() || demo.ghiChu);
    setCheckResult(null);
    toast.info(`${demoCase.title}: ${demoCase.expect}`, { autoClose: 6000 });
  };

  function createSelectedItem(row, id) {
    return {
          idThuoc: id,
          ma: row.ma || row.code || "",
          ten: row.tenDayDu || row.ten || row.tenThuoc || "",
          hoatChat: row.hoatChat || row.HoatChat || "",
          loaiThuoc: row.loaiThuoc || row.LoaiThuoc || row.tenNhom || row.TenNhom || "",
          donVi:
            row.donVi ||
            row.donViTinh ||
            row.dvt ||
            row.don_vi || "",
          donGia:
            row.donGia || row.giaBan || row.price || row.don_gia || 0,
          soLuongTon: row.soLuongTon || row.stock || row.so_luong_ton || 0,

          soNgay: "",
          loaiTen: "",hoatChatKe:row.hoatChat||"",hamLuongKe:row.hamLuong||"",

          cachDung: "",
          duongDung: "",
    };
  }

  const updateItemField = (idThuoc, field, value) => {
    setSelectedMap((old) => {
      const it = old[idThuoc];
      if (!it) return old;
      const clone = { ...old };
      clone[idThuoc] = {
        ...it,
        [field]:
          field === "soNgay" || doseTimes.some(([k])=>k===field)
            ? toInt(value, 0)
            : value,
      };
      return clone;
    });
  };

  const calcSoLuong = (it) => {
    const soNgay = it.soNgay || 0;
    return soNgay*doseTimes.reduce((n,[k])=>n+Number(it[k]||0),0);
  };

  // ================================
  // Build payload cho API
  // ================================
  const buildPayload = () => {
    const chiTiet = selectedList.map((it) => ({
      idThuoc: it.idThuoc,
      soLuong: calcSoLuong(it),
      donVi: it.donVi,
      dungTich: null,
      ...Object.fromEntries(doseTimes.map(([k])=>[k,Number(it[k]||0)])),
      duongDung:it.duongDung.trim(), loaiTen:it.loaiTen,
      hoatChatKe:it.hoatChatKe.trim()||null,hamLuongKe:it.hamLuongKe.trim(),
      soNgayUong: it.soNgay,
      ghiChu: it.cachDung,
    }));

    const soNgayUong =
      selectedList.reduce(
        (max, it) => Math.max(max, it.soNgay || 0),
        0
      ) || 0;

    return {
      idLanKham: idLanKham,
      idBenhNhan: idBenhNhan,
      idBacSi: idBacSi,
      soNgayUong,
      ...extra,canNangKe:extra.canNangKe?Number(extra.canNangKe):null,
      ghiChu: ghiChuDon,
      loiDan: ghiChuDon,
      // Main diagnosis on screen, so disease contraindications are checked before the conclusion is saved.
      idBenh: toInt(clinicalContext?.idBenhHienTai ?? clinicalContext?.idBenh, 0) || null,
      chiTiet,
    };
  };


  // ================================
  // Validate client
  // ================================
  const validateLocal = () => {
    if (!selectedList.length) {
      if (ghiChuDon.trim()) return true;
      toast.error("Chưa chọn thuốc nào. Nếu phòng không kê thuốc, hãy nhập lời dặn/ghi chú đơn trắng.");
      return false;
    }

    if (duplicateIngredients.length) {
      // Show the duplicate in the same safety panel as the server checks, not only as a toast.
      const errors = duplicateIngredients.map(({ ingredient, names }) =>
        `Trùng hoạt chất ${ingredient}: ${names.join(" + ")}. Chỉ giữ một thuốc chứa hoạt chất này.`);
      setCheckResult({ isSafe: false, warnings: [], errors });
      showPrescriptionErrors(errors);
      return false;
    }

    for (const it of selectedList) {
      if (!it.soNgay || it.soNgay <= 0) {
        toast.error(`Thuốc ${it.ten}: Số ngày phải > 0`);
        return false;
      }
      if(!it.hamLuongKe.trim() || (it.loaiTen==="INN" && !it.hoatChatKe.trim())){
        toast.error("Cần hàm lượng và tên hoạt chất với thuốc đơn chất. Vui lòng đối chiếu danh mục.");
        return false;
      }
      if(!it.loaiTen || !it.duongDung?.trim() || !it.donVi?.trim() || it.soNgay>30 ||
         !calcSoLuong(it) || doseTimes.some(([k])=>it[k]<0)){
        toast.error("Nhập loại thuốc, đơn vị, đường dùng và liều từng buổi. Đơn thông thường tối đa 30 ngày.");
        return false;
      }
      const qty = calcSoLuong(it);
      if (it.soLuongTon && qty > it.soLuongTon) {
        toast.warning(
          `Thuốc ${it.ten}: kê ${qty} > tồn kho ${it.soLuongTon}`
        );
      }
    }

    return true;
  };

  // An alert that is already closing must not swallow the shortcut.
  const alertOpen = () => Swal.isVisible() && !Swal.getPopup()?.classList.contains("swal2-hide");

  // The confirm button is labelled F4.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "F4" || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (!event.repeat && !saving && !checking && !alertOpen()) handleSubmit();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // ================================
  // Submit (check + save)
  // ================================
  const handleSubmit = async () => {
    if (!validateLocal()) return;

    const payload = buildPayload();

    try {
      setChecking(true);
      const resCheck = await apiCheckDonThuoc(payload);
      const cr = resCheck?.data || { errors: [], warnings: [], isSafe: true };
      setCheckResult(cr);

      if (!cr.isSafe || cr.errors?.length) {
        setChecking(false);
        await showPrescriptionErrors(cr.errors?.length ? cr.errors : ["Đơn thuốc chưa an toàn."], cr.warnings || []);
        return;
      }

      setChecking(false);
      if (cr.warnings?.length) {
        await showPrescriptionWarnings(cr.warnings);
      }
      setSaving(true);

      if (donId) {
        await apiUpdateDonThuoc(donId, payload);
      } else {
        const res = await apiCreateDonThuoc(payload);
        const newId = res?.data?.id;
        if (newId) setDonId(newId);
      }

      toast.success("Lưu đơn thuốc thành công!");
      onSaved?.();       // reload đơn thuốc ở ResultForm
      onClose?.();       // đóng modal → UI re-render

    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || "Không thể lưu đơn thuốc!");
    } finally {
      setChecking(false);
      setSaving(false);
    }
  };

  // ================================
  // Render
  // ================================
  if (!isOpen) return null;

  const field = "mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100";
  const total = selectedList.reduce((sum, it) => sum + (calcSoLuong(it) || 0) * (it.donGia || 0), 0);
  const diagnosis = diagnosisLabel(clinicalContext?.benh, clinicalContext?.chanDoanCuoi || clinicalContext?.chanDoanSoBo) || "Chưa có";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="prescription-title" className="flex h-[94vh] w-[98vw] max-w-[1500px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 bg-[#0077B6] px-6 py-3 text-white">
          <div className="min-w-0">
            <h2 id="prescription-title" className="text-lg font-bold">Kê đơn thuốc{clinicalContext?.hoTen ? ` cho ${clinicalContext.hoTen}` : ""}</h2>
            <p className="truncate text-sm" title={diagnosis}>Chẩn đoán: {diagnosis}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-white/15">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Danh mục thuốc */}
          <section aria-label="Danh mục thuốc" className="flex w-[36%] flex-col border-r border-slate-200 bg-slate-50">
            <div className="relative p-4 pb-3">
              <Search className="absolute left-7 top-7 h-4 w-4 text-slate-500" />
              <input
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-950 outline-none placeholder:text-slate-500 focus:border-sky-600 focus:ring-2 focus:ring-sky-100"
                placeholder="Tìm tên hoặc mã thuốc"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
              {loadingThuoc ? <p className="p-6 text-center text-sm text-slate-600">Đang tải danh sách thuốc...</p> : (
                <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {filteredThuoc.map((t) => {
                    const id = t.id || t.idThuoc || t.id_thuoc;
                    const checked = !!selectedMap[id];
                    const stock = t.soLuongTon || t.stock || t.so_luong_ton || 0;
                    return (
                      <li key={id}>
                        <label className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${checked ? "bg-sky-50" : "hover:bg-slate-50"}`}>
                          <input type="checkbox" className="h-5 w-5 shrink-0 accent-sky-700" checked={checked} onChange={() => toggleThuoc(t)} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-slate-950">{t.tenDayDu || t.ten || t.tenThuoc}</span>
                            <span className="block text-xs text-slate-600">{[t.ma || t.code, t.hoatChat].filter(Boolean).join(" · ")}</span>
                          </span>
                          <span className="shrink-0 text-right text-xs">
                            <span className="block font-semibold text-slate-900">{fmtVnd(t.donGia || t.giaBan || t.price || t.don_gia)}</span>
                            <span className={stock > 0 ? "text-slate-600" : "font-semibold text-red-700"}>{stock > 0 ? `Còn ${stock}` : "Hết hàng"}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                  {!filteredThuoc.length && <li className="px-4 py-8 text-center text-sm text-slate-600">Không có thuốc phù hợp.</li>}
                </ul>
              )}
            </div>
          </section>

          {/* Đơn đang kê */}
          <section aria-label="Đơn đang kê" className="min-w-0 flex-1 space-y-3 overflow-auto p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-base font-bold text-slate-950">Thuốc đã chọn ({selectedList.length})</h3>
              {total > 0 && <p className="text-sm text-slate-700">Tạm tính <b className="text-slate-950">{fmtVnd(total)}</b></p>}
            </div>

            {duplicateIngredients.length > 0 && (
              <div role="alert" className="flex items-center gap-3 rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <span><b>Trùng hoạt chất:</b> {duplicateIngredients.map((x) => x.names.join(" + ")).join("; ")}. Đơn sẽ bị chặn khi kiểm tra.</span>
              </div>
            )}

            {!selectedList.length && (
              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-600">
                Chọn thuốc ở danh mục bên trái. Không kê thuốc thì chỉ cần ghi lời dặn.
              </p>
            )}

            {selectedList.map((it, idx) => (
              <article key={it.idThuoc} className="rounded-xl border border-slate-300 p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-base font-bold text-slate-950">{idx + 1}. {it.ten}</h4>
                    <p className="text-xs text-slate-600">{[it.hoatChat, it.loaiThuoc, `Còn ${it.soLuongTon}`].filter(Boolean).join(" · ")}</p>
                    {it.legacy && <p className="text-xs text-amber-800">{it.legacy}. Vui lòng đối chiếu.</p>}
                  </div>
                  <p className="shrink-0 text-right text-sm text-slate-700">Tổng <b className="text-lg text-slate-950">{calcSoLuong(it)}</b> {it.donVi}</p>
                  <button type="button" onClick={() => toggleThuoc({ id: it.idThuoc })} aria-label={`Bỏ ${it.ten}`} title="Bỏ thuốc này"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-50">
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-7 gap-2">
                  {doseTimes.map(([k, label]) => (
                    <label key={k} className="text-xs font-medium text-slate-700">{label}
                      <input className={`${field} px-1 text-center text-base font-semibold`} name={k} type="number" min="0" value={it[k] || ""} placeholder="0"
                        onChange={(e) => updateItemField(it.idThuoc, k, e.target.value)} />
                    </label>
                  ))}
                  <label className="text-xs font-medium text-slate-700">Số ngày
                    <input className={`${field} px-1 text-center text-base font-semibold`} name="soNgay" type="number" min={1} max={30} value={it.soNgay ?? ""}
                      onChange={(e) => updateItemField(it.idThuoc, "soNgay", e.target.value)} />
                  </label>
                  <label className="text-xs font-medium text-slate-700">Đơn vị
                    <input className={`${field} px-1 text-center`} name="donVi" value={it.donVi || ""} onChange={(e) => updateItemField(it.idThuoc, "donVi", e.target.value)} />
                  </label>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-[1fr_2fr]">
                  {[["duongDung", "Đường dùng"], ["cachDung", "Hướng dẫn thêm"]].map(([k, label]) => (
                    <label key={k} className="text-xs font-medium text-slate-700">{label}
                      <input name={k} className={field} value={it[k] || ""} onChange={(e) => updateItemField(it.idThuoc, k, e.target.value)} />
                    </label>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <label className="text-xs font-medium text-slate-700">Loại thuốc
                    <select name="loaiTen" className={field} value={it.loaiTen} onChange={(e) => updateItemField(it.idThuoc, "loaiTen", e.target.value)}>
                      <option value="">Chọn loại</option><option value="INN">Đơn chất</option><option value="MULTI">Phối hợp</option><option value="BIO">Sinh phẩm</option>
                    </select>
                  </label>
                  {[["hoatChatKe", "Hoạt chất"], ["hamLuongKe", "Hàm lượng"]].map(([k, label]) => (
                    <label key={k} className="text-xs font-medium text-slate-700">{label}
                      <input name={k} className={field} value={it[k] || ""} onChange={(e) => updateItemField(it.idThuoc, k, e.target.value)} />
                    </label>
                  ))}
                </div>
              </article>
            ))}

            <label className="block text-sm font-semibold text-slate-800">Lời dặn
              <input className={`${field} font-normal`} name="ghiChuDon" value={ghiChuDon} onChange={(e) => setGhiChuDon(e.target.value)} placeholder="Ví dụ: uống sau ăn, tái khám khi đau tăng" />
            </label>
            <details open={Object.values(extra).some(Boolean) || undefined} className="rounded-xl border border-slate-200 px-4 py-2.5">
              <summary className="cursor-pointer text-sm font-semibold text-slate-800">Liên hệ, bảo hiểm và thông tin trẻ dưới 72 tháng</summary>
              <div className="mt-2 grid grid-cols-2 gap-2 pb-1 xl:grid-cols-4">
                {[["lienHeKe", "Số liên hệ khác"], ["maBaoHiem", "Mã bảo hiểm"], ["canNangKe", "Cân nặng trẻ (kg)"], ["nguoiDuaTre", "Người đưa trẻ"]].map(([k, label]) => (
                  <label key={k} className="text-xs font-medium text-slate-700">{label}
                    <input className={field} name={k} type={k === "canNangKe" ? "number" : "text"} step={k === "canNangKe" ? "0.1" : undefined} value={extra[k] ?? ""} onChange={(e) => setExtra({ ...extra, [k]: e.target.value })} />
                  </label>
                ))}
              </div>
            </details>
          </section>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <div className="max-h-40 flex-1 overflow-auto text-sm" aria-live="polite">
            {checkResult && (
              <div className={`rounded-xl border-2 p-3 shadow-sm ${checkResult.errors?.length ? "border-red-300 bg-red-50" : checkResult.warnings?.length ? "border-amber-300 bg-amber-50" : "border-emerald-300 bg-emerald-50"}`}>
                {!!checkResult.errors?.length && (
                  <div className="mb-1.5">
                    <div className="font-bold text-base text-red-700 flex items-center gap-1.5">
                      <AlertTriangle className="w-5 h-5" />
                      Lỗi an toàn:
                    </div>
                    <ul className="list-disc pl-6 text-red-700 font-semibold mt-1 space-y-0.5">
                      {checkResult.errors.map((e, idx) => (
                        <li key={idx}>{e}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!!checkResult.warnings?.length && (
                  <div>
                    <div className="font-bold text-base text-amber-700 flex items-center gap-1.5">
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                      Cảnh báo:
                    </div>
                    <ul className="list-disc pl-6 text-amber-700 font-semibold mt-1 space-y-0.5">
                      {checkResult.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!checkResult.errors?.length &&
                  !checkResult.warnings?.length && (
                    <div className="text-emerald-600 font-bold flex items-center gap-1">
                      <span>✅ Đơn thuốc an toàn.</span>
                    </div>
                  )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <DemoCaseMenu
              label="Kê đơn mẫu"
              cases={PRESCRIPTION_CASES}
              onPick={fillDemoPrescription}
              disabled={saving || checking || loadingThuoc}
            />
            <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100">Đóng</button>
            <button type="button" onClick={handleSubmit} disabled={saving || checking} className="h-10 rounded-lg bg-sky-700 px-6 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60">
              {saving || checking ? "Đang xử lý..." : "Lưu đơn (F4)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const doseTimes=[["sang","Sáng"],["trua","Trưa"],["chieu","Chiều"],["toi","Tối"],["khuya","Khuya"]];
