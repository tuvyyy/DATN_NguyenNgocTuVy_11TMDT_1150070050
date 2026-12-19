import React, { useEffect, useRef, useState } from "react";
import { createMedicineInvoice, getMedicinePrescriptions } from "../api/ThuNganApi";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const secondaryButton = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:border-sky-300 hover:text-sky-700 disabled:opacity-50";

function getErrorMessage(error, fallback) {
  const data = error.response?.data;
  return (typeof data === "string" ? data : data?.message) || fallback;
}

export default function ThuNganDonThuoc({ onOpenInvoice }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({ search: "", page: 1 });
  const [result, setResult] = useState(null);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingId, setPendingId] = useState(null);
  const activeRequest = useRef(null);

  useEffect(() => {
    const request = new AbortController();
    setResult(null);
    setListError("");
    getMedicinePrescriptions(query.search, query.page, request.signal)
      .then((data) => { if (!request.signal.aborted) setResult(data); })
      .catch((error) => {
        if (!request.signal.aborted) setListError(getErrorMessage(error, "Không tải được danh sách đơn thuốc."));
      });
    return () => request.abort();
  }, [query]);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function createInvoice(idDonThuoc) {
    if (activeRequest.current) return;
    const request = new AbortController();
    activeRequest.current = request;
    setPendingId(idDonThuoc);
    setActionError("");
    try {
      const invoice = await createMedicineInvoice(idDonThuoc, request.signal);
      if (request.signal.aborted) return;
      if (!invoice?.maHd) throw new Error("Missing invoice code");
      onOpenInvoice(invoice.maHd);
    } catch (error) {
      if (!request.signal.aborted) setActionError(getErrorMessage(error, "Không mở được hóa đơn thuốc. Vui lòng thử lại."));
    } finally {
      activeRequest.current = null;
      if (!request.signal.aborted) setPendingId(null);
    }
  }

  return (
    <section className="min-h-0 flex-1 p-4" aria-labelledby="cashier-prescriptions">
      <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/50 px-4 py-3">
          <h2 id="cashier-prescriptions" className="text-sm font-bold text-slate-800">Danh sách đơn thuốc</h2>
          <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
            event.preventDefault();
            setActionError("");
            setQuery({ search: search.trim(), page: 1 });
          }}>
            <input type="search" aria-label="Tìm đơn thuốc" placeholder="Tên, mã bệnh nhân, SĐT hoặc mã đơn"
              className="h-9 w-72 max-w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
              value={search} onChange={(event) => setSearch(event.target.value)} />
            <button type="submit" className={secondaryButton}>Tìm kiếm</button>
            <button type="button" className={secondaryButton} onClick={() => setQuery({ ...query })}>Làm mới</button>
          </form>
        </div>
        {(listError || actionError) && <p role="alert" className="px-4 py-3 text-sm text-rose-700">{listError || actionError}</p>}
        <div className="min-h-0 flex-1 overflow-auto" aria-busy={!result && !listError}>
          {result?.items.length > 0 ? (
            <table className="min-w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Mã đơn</th>
                  <th scope="col" className="px-4 py-3">Người bệnh</th>
                  <th scope="col" className="px-4 py-3">Phòng khám</th>
                  <th scope="col" className="px-4 py-3">Ngày kê</th>
                  <th scope="col" className="px-4 py-3">Hóa đơn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((item) => (
                  <tr key={item.idDonThuoc} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-800">#{item.idDonThuoc}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{item.benhNhan || "—"}</p>
                      <p className="text-xs text-slate-500">{item.maBenhNhan}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{item.phongKham || "Chưa xác định"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">{item.ngayKe ? dateFormat.format(new Date(item.ngayKe)) : "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {item.maHd ? (
                        <button type="button" className={secondaryButton} disabled={pendingId !== null} onClick={() => onOpenInvoice(item.maHd)}>
                          Xem hóa đơn
                        </button>
                      ) : (
                        <button type="button" className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                          disabled={pendingId !== null} onClick={() => createInvoice(item.idDonThuoc)}>
                          {pendingId === item.idDonThuoc ? "Đang lập hóa đơn…" : "Lập hóa đơn thuốc"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : !listError && (
            <p role="status" className="p-8 text-center text-sm text-slate-500">{result ? "Không tìm thấy đơn thuốc phù hợp." : "Đang tải đơn thuốc…"}</p>
          )}
        </div>
        {result?.totalPages > 1 && (
          <nav aria-label="Phân trang đơn thuốc" className="flex items-center justify-end gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <button type="button" className={secondaryButton} disabled={result.page === 1}
              onClick={() => setQuery({ ...query, page: result.page - 1 })}>Trang trước</button>
            <span>Trang {result.page}/{result.totalPages}</span>
            <button type="button" className={secondaryButton} disabled={result.page === result.totalPages}
              onClick={() => setQuery({ ...query, page: result.page + 1 })}>Trang sau</button>
          </nav>
        )}
      </div>
    </section>
  );
}
