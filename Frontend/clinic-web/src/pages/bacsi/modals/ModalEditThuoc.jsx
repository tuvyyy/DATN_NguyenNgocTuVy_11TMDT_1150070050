import React, { useState } from "react";
import { updateThuocInDon } from "../../../api/DonThuocApi";
import { toast } from "react-toastify";

export default function ModalEditThuoc({ open, onClose, thuoc, onSaved }) {

  // ❗ Hook đặt lên trên cùng — KHÔNG bị conditional
  const [form, setForm] = useState({
    soLuong: thuoc?.soLuong ?? "",
    donVi: thuoc?.donVi ?? "",
    sang: thuoc?.sang ?? "",
    trua: thuoc?.trua ?? "",
    chieu: thuoc?.chieu ?? "",
    toi: thuoc?.toi ?? "",
    khuya: thuoc?.khuya ?? "",
    soNgayUong: thuoc?.soNgayUong ?? "",
    ghiChu: thuoc?.ghiChu ?? "",
    idThuoc: thuoc?.idThuoc ?? ""
  });

  // ❗ KHÔNG return null trước useState, dùng fragment
  if (!open) return <></>;

  // The total follows the doses and the days, as the print check requires.
  const onChange = ({ target: { name, value } }) => {
    const next = { ...form, [name]: value };
    if (name === "soNgayUong" || DOSES.some(([key]) => key === name)) {
      const perDay = DOSES.reduce((sum, [key]) => sum + Number(next[key] || 0), 0);
      if (perDay && Number(next.soNgayUong)) next.soLuong = perDay * Number(next.soNgayUong);
    }
    setForm(next);
  };

  const onSubmit = async () => {
    try {
      const res = await updateThuocInDon(thuoc.id, form);

      if (res.status === 200) {
        toast.success("Cập nhật thuốc thành công!");
        await onSaved();
        onClose();
      } else {
        toast.error("Cập nhật thất bại!");
      }
    } catch (err) {
      console.error(err);
      toast.error("Không thể cập nhật thuốc!");
    }
  };

  const field = (name, label, props = {}) => (
    <label key={name} className="block text-sm font-medium text-slate-700">
      {label}
      <input name={name} type="number" min="0" value={form[name]} onChange={onChange} {...props}
        className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-base text-slate-950 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100" />
    </label>
  );

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-drug-title" className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
        <h2 id="edit-drug-title" className="text-lg font-bold text-slate-950">Sửa {thuoc.tenThuoc}</h2>
        <div className="grid grid-cols-5 gap-2">{DOSES.map(([key, label]) => field(key, label))}</div>
        <div className="grid grid-cols-3 gap-3">
          {field("soNgayUong", "Số ngày", { min: 1, max: 30 })}
          {field("donVi", "Đơn vị", { type: "text" })}
          {field("soLuong", "Tổng cộng", { min: 1 })}
        </div>
        {field("ghiChu", "Hướng dẫn thêm", { type: "text" })}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Đóng</button>
          <button type="button" onClick={onSubmit} className="h-10 rounded-lg bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800">Lưu</button>
        </div>
      </div>
    </div>
  );
}

const DOSES = [["sang", "Sáng"], ["trua", "Trưa"], ["chieu", "Chiều"], ["toi", "Tối"], ["khuya", "Khuya"]];
