import React, { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { User, Hash, Activity, FileText } from "lucide-react";
import DemoCaseMenu from "../../../components/DemoCaseMenu";
import { RESULT_CASES, createDemoCtResult, createDemoIndicatorValue, createDemoSummary, evaluateIndicator as evaluateValue, indicatorLine } from "../../../utils/demoFill";
import { fetchFullKetQua, saveKetQuaChiTiet, saveKetQuaTong } from "../../../api/ThucHienDVKTApi";
import { ThucHienDVKTController } from "../../../controllers/ThucHienDVKTController";

export default function ModalTraKetQua({ open, onClose, chiDinh, onSaved }) {
  const orderId = chiDinh?.id;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState(null);
  const [indicators, setIndicators] = useState([]);
  const [ct,setCt]=useState(null);
  const [doctors,setDoctors]=useState([]);
  const [summary, setSummary] = useState("");
  const [fileUrl, setFileUrl] = useState("");

  const loadResult = useCallback(async () => {
    if (!open || !orderId) return;
    setLoading(true);
    try {
      const result = await fetchFullKetQua(orderId);
      setInfo(result?.thongTin || null);
      setCt(result.mauKetQua==="CT"?result.ct||{}:null);
      setDoctors(result.bacSiDoc||[]);
      setSummary(result?.ketQuaTong || "");
      setFileUrl(result?.fileUrl || "");
      setIndicators(
        (result?.chiTieus || []).map((item) => ({
          indicatorId: item.chiTieuId,
          name: item.tenChiTieu,
          unit: item.donVi,
          minimum: item.gioiHanThap,
          maximum: item.gioiHanCao,
          value: item.giaTri || "",
          assessment: item.danhGia || "",
        }))
      );
    } catch (error) {
      Swal.fire("Không thể tải kết quả", error?.response?.data?.message || "Vui lòng thử lại.", "error");
    } finally {
      setLoading(false);
    }
  }, [open, orderId]);

  useEffect(() => {
    loadResult();
  }, [loadResult]);

  useEffect(() => {
    const generated = indicators
      .filter((item) => item.value)
      .map((item) => indicatorLine(item.name, item.value, item.unit, item.assessment))
      .join("\n");
    if (generated) setSummary(generated);
  }, [indicators]);

  const updateValue = (index, value) => {
    setIndicators((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, value, assessment: evaluateValue(value, item.minimum, item.maximum) }
          : item
      )
    );
  };

  // Presentation shortcut: fills the result fields; the technician still reviews and saves.
  const fillDemoResult = (demoCase) => {
    const abnormal = demoCase.id === "bat_thuong";
    if (ct) {
      const demo = createDemoCtResult(info?.tenDvkt || chiDinh?.tenDvkt, doctors, demoCase.id);
      setCt((old) => ({ ...old, ...demo.ct, bacSiDocId: old?.bacSiDocId || demo.ct.bacSiDocId }));
      setSummary(demo.summary);
      if (!doctors.length) {
        Swal.fire("Chưa có bác sĩ đọc CT", "Đã điền kết quả mẫu, nhưng hệ thống chưa cấu hình bác sĩ đọc CT nên chưa chọn được bác sĩ.", "warning");
      }
      return;
    }
    if (!indicators.length) {
      setSummary(createDemoSummary(info?.tenDvkt || chiDinh?.tenDvkt, abnormal));
      return;
    }
    // Abnormal case: every other indicator falls outside the range, so the screen shows both states.
    setIndicators((current) =>
      current.map((item, index) => {
        const value = createDemoIndicatorValue(item.minimum, item.maximum, abnormal && index % 2 === 0);
        return { ...item, value, assessment: evaluateValue(value, item.minimum, item.maximum) };
      })
    );
  };

  const saveAll = async () => {
    if (!orderId || saving) return;
    try {
      setSaving(true);
      await saveKetQuaTong({ idChiDinhDVKT: orderId, ketQuaText: summary, fileUrl,...ct });
      const refreshed = await fetchFullKetQua(orderId);
      if (!refreshed?.ketQuaId) throw new Error("Không lấy được mã kết quả sau khi lưu.");

      for (const indicator of indicators) {
        await saveKetQuaChiTiet({
          idKetQua: refreshed.ketQuaId,
          idChiTieu: indicator.indicatorId,
          giaTri: indicator.value,
          danhGia: indicator.assessment,
        });
      }

      await Swal.fire("Đã lưu kết quả", "Kết quả tổng và các chỉ tiêu đã được cập nhật.", "success");
      await loadResult();
      await onSaved?.();
    } catch (error) {
      const isUnpaid = error?.response?.data?.code === "DVKT_CHUA_THANH_TOAN";
      Swal.fire(
        isUnpaid ? "Bệnh nhân chưa đóng tiền" : "Không thể lưu kết quả",
        error?.response?.data?.message || error?.message || "Vui lòng kiểm tra dữ liệu và thử lại.",
        isUnpaid ? "warning" : "error"
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-modal-title"
    >
      <div className="flex h-[88vh] w-full max-w-6xl min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all duration-300">
        <header className="flex shrink-0 items-center justify-between border-b border-[#0077B6]/20 bg-gradient-to-r from-[#0077B6] to-[#0096C7] px-6 py-4 text-white">
          <div>
            <p className="text-[10px] font-extrabold uppercase text-sky-100 tracking-wider leading-none mb-1">
              Phiếu kết quả cận lâm sàng
            </p>
            <h2 id="result-modal-title" className="text-lg font-bold tracking-tight">
              Nhập kết quả thực hiện chỉ định
            </h2>
            <p className="mt-1 text-xs font-medium text-sky-100/70">
              {ct?"Nhập thông tin chụp và chọn bác sĩ đọc kết quả.":"Cập nhật chỉ số, kiểm tra đánh giá và lưu kết quả tổng quan."}
            </p>
          </div>
          <button
            type="button"
            data-demo="result-close"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 transition-all duration-200 font-bold text-base shadow-sm"
          >
            ✕
          </button>
        </header>

        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-slate-500 font-semibold">
            Đang tải dữ liệu kết quả...
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <section className="grid shrink-0 grid-cols-2 gap-4 border-b border-slate-200 bg-white p-5 lg:grid-cols-4">
              <Info label="Người bệnh" value={info?.benhNhan || chiDinh?.benhNhan || "-"} icon={<User size={16} />} />
              <Info label="Mã người bệnh" value={info?.maBenhNhan || chiDinh?.maBenhNhan || "-"} icon={<Hash size={16} />} />
              <Info label="Dịch vụ kỹ thuật" value={info?.tenDvkt || chiDinh?.tenDvkt || "-"} icon={<Activity size={16} />} />
              <Info label="Mã dịch vụ" value={info?.maDvkt || chiDinh?.maDvkt || "-"} icon={<FileText size={16} />} />
              {(info?.chanDoan || info?.yeuCau) && (
                <p className="col-span-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-slate-800 lg:col-span-4">
                  <b>Chẩn đoán của bác sĩ khám:</b> {info.chanDoan || "Chưa ghi"}
                  {info.yeuCau && <><span className="mx-2 text-slate-400">|</span><b>Yêu cầu:</b> {info.yeuCau}</>}
                </p>
              )}
            </section>

            <div className="grid min-h-0 flex-1 grid-cols-12">
              {ct?<section className="col-span-12 lg:col-span-8 overflow-auto grid grid-cols-2 gap-3 p-5 text-sm">
                <label className="font-semibold">Lần chụp<input type="number" min={1} value={ct.lanChup??""}
                  onChange={e=>setCt({...ct,lanChup:Number(e.target.value)||null})} className="block w-full mt-1 p-2 border rounded-lg"/></label>
                <label className="font-semibold">Bác sĩ chuyên khoa
                  <select className="block mt-1 w-full p-2 border rounded-lg" value={ct.bacSiDocId||""} onChange={e=>setCt({...ct,bacSiDocId:Number(e.target.value)||null})}>
                    <option value="">{doctors.length?"Chọn bác sĩ đọc CT":"Chưa cấu hình bác sĩ đọc CT"}</option>
                    {doctors.map(d=><option key={d.id} value={d.id}>{d.hoTen}</option>)}
                  </select>
                </label>
                {[["diUngCt","Thông tin dị ứng",500],["ketLuanCt","Kết luận",2000],["danDoCt","Lời dặn",1000]].map(([k,label,max])=>
                  <label key={k} className="col-span-2 font-semibold">{label}<textarea className="block w-full mt-1 p-2 border rounded-lg font-normal" rows={k==="ketLuanCt"?4:2} maxLength={max} value={ct[k]||""} onChange={e=>setCt({...ct,[k]:e.target.value})}/></label>)}
                <p className="col-span-2 text-sky-800">Sau khi duyệt kỹ thuật, chờ bác sĩ chuyên khoa xác nhận trước khi gửi.</p>
              </section>:<section className="col-span-12 flex min-h-0 flex-col border-r border-slate-200 lg:col-span-8">
                <div className="flex h-12 shrink-0 items-center justify-between bg-slate-50/50 px-4 border-b border-slate-200">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Dữ liệu chuyên môn</p>
                    <h3 className="text-xs font-bold text-slate-700 mt-0.5">Danh sách chỉ tiêu phân tích</h3>
                  </div>
                  <span className="rounded-full bg-[#0077B6]/10 border border-[#0077B6]/15 px-2.5 py-0.5 text-xs font-bold text-[#0077B6]">
                    {indicators.length} chỉ tiêu
                  </span>
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  <table className="min-w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 text-left">Tên chỉ tiêu</th>
                        <th className="px-4 py-3 text-left">Khoảng tham chiếu</th>
                        <th className="w-36 px-4 py-3 text-left">Giá trị đo</th>
                        <th className="w-32 px-4 py-3 text-left">Đánh giá cận lâm sàng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {indicators.length ? (
                        indicators.map((item, index) => (
                          <tr key={item.indicatorId || index} className="hover:bg-slate-50/50 transition-colors">
                            <td className="px-4 py-3.5 font-bold text-slate-900 border-l-4 border-l-[#0077B6]">
                              {item.name || "-"}
                            </td>
                            <td className="px-4 py-3.5 text-slate-600 font-semibold">
                              {item.minimum ?? "-"} - {item.maximum ?? "-"} {item.unit || ""}
                            </td>
                            <td className="px-4 py-2">
                              <input
                                value={item.value}
                                onChange={(event) => updateValue(index, event.target.value)}
                                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3.5 font-mono font-bold text-slate-800 shadow-sm outline-none transition-all duration-200 focus:border-[#0077B6] focus:ring-4 focus:ring-[#0077B6]/10 hover:border-slate-350"
                              />
                            </td>
                            <td className="px-4 py-3.5">
                              <Assessment value={item.assessment} />
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-12 text-center text-slate-400 font-semibold">
                            Dịch vụ này chưa có danh mục chỉ tiêu.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>}

              <section className="col-span-12 flex min-h-0 flex-col overflow-auto bg-slate-50 p-5 border-l border-slate-200 lg:col-span-4 gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#0077B6] tracking-wider leading-none mb-1">
                    Kết luận chẩn đoán
                  </p>
                  <label className="text-sm font-bold text-slate-800" htmlFor="result-summary">
                    {ct?"Mô tả hình ảnh CT":"Kết quả tổng quát"}
                  </label>
                </div>
                <textarea
                  id="result-summary"
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                  className="w-full flex-1 resize-none rounded-lg border border-slate-200 bg-white p-3.5 text-sm font-semibold leading-relaxed shadow-sm outline-none transition-all duration-200 focus:border-[#0077B6] focus:ring-4 focus:ring-[#0077B6]/10 hover:border-slate-350 min-h-[220px]"
                  placeholder={ct?"Nhập mô tả hình ảnh...":"Nhập ghi chú kết luận cận lâm sàng..."}
                />

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600" htmlFor="result-file">
                    Đường dẫn kết quả (File PDF/Hình ảnh)
                  </label>
                  <input
                    id="result-file"
                    value={fileUrl}
                    onChange={(event) => setFileUrl(event.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold shadow-sm outline-none transition-all duration-200 focus:border-[#0077B6] focus:ring-4 focus:ring-[#0077B6]/10 hover:border-slate-350"
                    placeholder="Đường dẫn liên kết kết quả tài liệu..."
                  />
                </div>
              </section>
            </div>
          </div>
        )}

        <footer className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={() => ThucHienDVKTController.handleExportPDF(orderId)}
            disabled={!orderId || saving}
            className="rounded-lg border border-[#0077B6]/25 bg-white px-4 py-2.5 text-sm font-bold text-[#0077B6] shadow-sm hover:bg-[#0077B6]/5 hover:border-[#0077B6]/40 transition-all duration-150 hover:-translate-y-[0.5px] active:translate-y-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:-translate-y-0 disabled:shadow-none"
          >
            Xem PDF kết quả
          </button>
          <DemoCaseMenu
            label="Điền kết quả mẫu"
            cases={RESULT_CASES}
            onPick={fillDemoResult}
            disabled={loading || saving || !orderId}
            className="ml-auto mr-3"
          />
          <button
            type="button"
            data-demo="result-save"
            onClick={saveAll}
            disabled={loading || saving || !orderId}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-6 py-2.5 text-sm font-bold text-white shadow-md transition-all duration-150 hover:-translate-y-[0.5px] active:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-450 disabled:shadow-none"
          >
            {saving ? "Đang ghi nhận..." : "Lưu kết quả chẩn đoán"}
          </button>
        </footer>
      </div>
    </div>
  );
}

function Info({ label, value, icon }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/55 p-3 flex items-center gap-3 transition-all duration-200 hover:shadow-sm hover:border-slate-200">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-[#0077B6] shrink-0 shadow-inner">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none mb-1">{label}</p>
        <p className="truncate font-extrabold text-slate-850 text-sm" title={String(value)}>
          {value}
        </p>
      </div>
    </div>
  );
}

function Assessment({ value }) {
  let badgeStyle = "bg-slate-50 border-slate-200 text-slate-500";
  if (value === "Cao") {
    badgeStyle = "bg-rose-50 border-rose-200 text-rose-700 font-bold";
  } else if (value === "Thấp") {
    badgeStyle = "bg-sky-50 border-sky-200 text-sky-700 font-bold";
  } else if (value === "Bình thường") {
    badgeStyle = "bg-emerald-50 border-emerald-200 text-emerald-700 font-bold";
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs border ${badgeStyle}`}>
      {value || "Chưa có"}
    </span>
  );
}
