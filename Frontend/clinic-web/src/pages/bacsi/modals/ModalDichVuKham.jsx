import { finishDemoStep } from "../../../utils/demoFlow";
import React, { useEffect, useRef, useState } from "react";
import { getExamServices, selectExamServices } from "../../../api/BacSiApi";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export default function ModalDichVuKham({ visitId, onClose }) {
  const dialogRef = useRef(null);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    let active = true;
    getExamServices(visitId)
      .then((result) => { if (active) setData(result); })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || "Không tải được dịch vụ của lượt khám.");
      });
    return () => { active = false; };
  }, [visitId]);

  const submit = async (event) => {
    event.preventDefault();
    if (!selected.length || saving) return;
    setSaving(true);
    setError("");
    try {
      const invoice = await selectExamServices(visitId, selected);
      setData((previous) => ({
        ...previous,
        canSelect: false,
        invoice,
        orderedServices: invoice.orderedServices,
      }));
      finishDemoStep("examService");
    } catch (err) {
      setError(err.response?.data?.message || "Không lưu được dịch vụ khám.");
    } finally {
      setSaving(false);
    }
  };

  const total = data?.catalog.reduce((sum, service) =>
    sum + (selected.includes(service.id) ? service.donGia : 0), 0) || 0;

  return (
    <dialog ref={dialogRef} aria-labelledby="exam-service-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
      className="w-[calc(100%-2rem)] max-w-xl rounded-xl border border-slate-200 p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/40">
      <header className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 id="exam-service-title" className="text-lg font-bold">Dịch vụ khám</h2>
          {data?.tenPhong && <p className="text-sm text-slate-600">{data.tenPhong}</p>}
        </div>
        <button type="button" onClick={onClose} disabled={saving}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold">Đóng</button>
      </header>
      {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-600">Đang tải dịch vụ…</p>}
      {data?.invoice && (
        <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
          Hóa đơn {data.invoice.maHd} · {money.format(data.invoice.tongTien)} ·{" "}
          {data.invoice.trangThai === "DA_THANH_TOAN" ? "Đã thanh toán" : "Chuyển thu ngân"}
        </p>
      )}
      {data?.orderedServices.length > 0 && (
        <ul className="divide-y rounded-lg border border-slate-200 text-sm">
          {data.orderedServices.map((service) => (
            <li key={service.id} className="flex justify-between gap-3 p-3">
              <span>{service.ten}</span>
              {service.donGia != null && <span>{money.format(service.donGia)}</span>}
            </li>
          ))}
        </ul>
      )}
      {data?.canSelect && data.catalog.length > 0 ? (
        <form onSubmit={submit}>
          <fieldset disabled={saving} className="max-h-80 overflow-auto rounded-lg border border-slate-200">
            <legend className="px-2 text-sm font-semibold">Chọn dịch vụ tại phòng</legend>
            {data.catalog.map((service) => (
              <label key={service.id} className="flex items-center gap-3 border-b border-slate-100 p-3 text-sm">
                <input type="checkbox" disabled={service.donGia == null} checked={selected.includes(service.id)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setSelected((previous) => checked
                      ? [...previous, service.id]
                      : previous.filter((id) => id !== service.id));
                  }} />
                <span className="flex-1 font-medium">{service.ten}</span>
                <span>{service.donGia == null ? "Chưa có giá" : money.format(service.donGia)}</span>
              </label>
            ))}
          </fieldset>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm font-semibold">
            <span>Tổng tiền {money.format(total)}</span>
            <button type="submit" disabled={!selected.length || saving}
              className="rounded-lg bg-sky-700 px-4 py-2 text-white disabled:opacity-50">
              {saving ? "Đang lưu…" : "Xác nhận và lập hóa đơn"}
            </button>
          </div>
        </form>
      ) : data && !data.invoice && !data.orderedServices.length ? (
        <p className="text-sm text-slate-600">
          {data.canSelect ? "Phòng chưa có dịch vụ đang hoạt động." : "Lượt khám hiện chưa thể chọn dịch vụ."}
        </p>
      ) : null}
    </dialog>
  );
}
