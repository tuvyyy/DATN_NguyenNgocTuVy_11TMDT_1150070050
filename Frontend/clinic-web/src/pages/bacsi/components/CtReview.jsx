import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ScanLine } from "lucide-react";
import { toast } from "react-toastify";
import { http } from "../../../api/BacSiApi";
import { finishDemoStep } from "../../../utils/demoFlow";

const FIELDS = [["chanDoanChiDinh", "Chẩn đoán"], ["ghiChu", "Yêu cầu"], ["diUngCt", "Dị ứng"], ["ketQuaText", "Mô tả"], ["ketLuanCt", "Kết luận"], ["danDoCt", "Lời dặn"]];

// CT results assigned to the signed-in doctor that still need their confirmation.
function useCtReviews() {
  const [queue, setQueue] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => http.get("/api/ct-review").then(({ data }) => (Array.isArray(data) ? data : []), () => null), []);

  useEffect(() => {
    let live = true;
    const refresh = () => load().then((list) => { if (live && list) setQueue(list); });
    refresh();
    const id = setInterval(refresh, 30000);
    return () => { live = false; clearInterval(id); };
  }, [load]);

  const confirm = async (item) => {
    setBusy(true);
    try {
      const res = await http.patch(`/api/ct-review/${item.id}`, { nhapLuc: item.nhapLuc });
      if (res.status !== 200) throw new Error();
      setQueue((list) => list.filter((other) => other.id !== item.id));
      toast.success("Đã xác nhận kết quả CT. Kỹ thuật viên có thể gửi kết quả.");
      finishDemoStep("ctConfirmed");
      return true;
    } catch {
      toast.error("Không thể xác nhận. Hãy tải lại và kiểm tra phân công.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { queue, busy, confirm };
}

function CtDetails({ item }) {
  return (
    <>
      <h2 className="text-lg font-bold text-sky-800">{item.tenDvkt} · Lần {item.lanChup}</h2>
      <strong className="block">{item.hoTen} · {item.maBn}</strong>
      {FIELDS.map(([key, label]) => (
        <div className="whitespace-pre-wrap break-words" key={key}><b>{label}</b>　{item[key] || "Chưa ghi nhận"}</div>
      ))}
    </>
  );
}

const confirmStyle = "rounded-lg bg-[#0077B6] px-4 py-2 font-bold text-white disabled:opacity-50";

// Buttons in the header of a doctor who also has their own room.
export default function CtReview() {
  const { queue, busy, confirm } = useCtReviews();
  const [active, setActive] = useState(null);
  return (
    <>
      {queue.map((item) => (
        <button type="button" className="rounded-lg bg-sky-100 px-3 py-2 text-xs font-bold text-sky-800" key={item.id} data-demo={`ct-read-${item.id}`}
          onClick={() => setActive(item)}>Đọc CT · {item.maBn} · #{item.id}</button>
      ))}
      {active && createPortal(
        <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-900/40">
          <section role="dialog" aria-label="Xác nhận kết quả CT" className="max-h-[85vh] w-full max-w-2xl space-y-3 overflow-auto rounded-2xl bg-white p-6 text-sm text-slate-800 shadow-xl">
            <CtDetails item={active} />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setActive(null)}>Đóng</button>
              <button type="button" data-demo="ct-confirm" disabled={busy} className={confirmStyle}
                onClick={async () => { if (await confirm(active)) setActive(null); }}>Xác nhận kết quả</button>
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}

// Whole screen of a doctor who only reads CT: the patients waiting on the left, the chosen patient's result on the right.
// Confirmed patients stay listed until the page is left. `children` shows when there is nothing to read.
export function CtReviewBoard({ children }) {
  const { queue, busy, confirm } = useCtReviews();
  const [finished, setFinished] = useState([]);
  const [activeId, setActiveId] = useState(null);

  const waiting = queue.filter((item) => !finished.some((other) => other.id === item.id));
  const items = [...waiting, ...finished];
  if (!items.length) return children;
  const active = items.find((item) => item.id === activeId);
  const isFinished = (item) => finished.some((other) => other.id === item.id);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto bg-slate-100 p-4 md:flex-row">
      <section aria-label="Phiếu CT chờ đọc" className="flex shrink-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm md:w-[340px]">
        <div className="border-b border-slate-200 p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">Bác sĩ đọc CT</div>
          <div className="text-lg font-bold text-slate-900">Phiếu chờ đọc: {waiting.length}</div>
        </div>
        <div className="space-y-2 overflow-auto p-3">
          {items.map((item) => (
            <button type="button" key={item.id} data-demo={`ct-read-${item.id}`} onClick={() => setActiveId(item.id)} aria-pressed={item.id === activeId}
              className={`block w-full rounded-lg border p-3 text-left transition ${item.id === activeId ? "border-sky-500 bg-sky-50 ring-2 ring-sky-200" : "border-slate-200 bg-white hover:border-sky-300"}`}>
              <span className="block font-bold text-slate-900">{item.hoTen}</span>
              <span className="block text-xs text-slate-500">{item.maBn} · {item.tenDvkt}</span>
              <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${isFinished(item) ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                {isFinished(item) ? "Đã xác nhận" : "Chờ đọc"}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section aria-label="Kết quả CT" className="min-w-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        {active ? (
          <div className="max-w-3xl space-y-4 text-base text-slate-800">
            <CtDetails item={active} />
            {isFinished(active) ? (
              <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 font-bold text-emerald-700">
                <CheckCircle2 size={20} aria-hidden="true" /> Đã xác nhận. Kỹ thuật viên gửi kết quả về phòng khám.
              </p>
            ) : (
              <button type="button" data-demo="ct-confirm" disabled={busy} className={confirmStyle}
                onClick={async () => { if (await confirm(active)) setFinished((list) => [active, ...list]); }}>Xác nhận kết quả</button>
            )}
          </div>
        ) : (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-slate-500">
            <ScanLine size={40} aria-hidden="true" />
            <p className="font-semibold">Chọn bệnh nhân để đọc kết quả CT</p>
          </div>
        )}
      </section>
    </div>
  );
}
