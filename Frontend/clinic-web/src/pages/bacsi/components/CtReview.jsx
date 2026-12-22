import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ClipboardList, FileText, FlaskConical, Pill, ScanLine } from "lucide-react";
import { toast } from "react-toastify";
import { http } from "../../../api/BacSiApi";
import { finishDemoStep } from "../../../utils/demoFlow";
import MainLayout from "../../../layouts/MainLayout";
import PatientList from "./PatientList";
import { ActionButton, PaperInfoLine, PatientSummary, TabButton } from "./ResultForm";

const FIELDS = [["chanDoanChiDinh", "Chẩn đoán"], ["ghiChu", "Yêu cầu"], ["diUngCt", "Dị ứng"], ["ketQuaText", "Mô tả"], ["ketLuanCt", "Kết luận"], ["danDoCt", "Lời dặn"]];

// CT results assigned to the signed-in doctor that still need their confirmation.
function useCtReviews() {
  const [queue, setQueue] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => http.get("/api/ct-review").then(({ data }) => (Array.isArray(data) ? data : []), () => null), []);

  useEffect(() => {
    let live = true;
    const refresh = () => load().then((list) => {
      if (!live) return;
      if (list) setQueue(list);
      setLoaded(true);
    });
    refresh();
    const id = setInterval(refresh, 30000);
    return () => { live = false; clearInterval(id); };
  }, [load]);

  const confirm = async (item, onConfirmed) => {
    setBusy(true);
    try {
      const res = await http.patch(`/api/ct-review/${item.id}`, { nhapLuc: item.nhapLuc });
      if (res.status !== 200) throw new Error();
      onConfirmed?.(item);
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
  const reload = () => load().then((list) => list && setQueue(list));
  return { queue, loaded, busy, confirm, reload };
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

const ONLY_EXAMINING_DOCTOR = "Phần này do bác sĩ khám thực hiện";
const noop = () => {};

function PaperText({ label, value }) {
  return (
    <div>
      <div className="font-semibold">{label}:</div>
      <div className="mt-1 whitespace-pre-wrap break-words border-b border-dotted border-slate-300 pb-2 leading-relaxed">{value || "Chưa ghi nhận"}</div>
    </div>
  );
}

// A doctor without a room who reads CT works on the same layout as the examining doctor:
// queue on the left, the record with its CLS tab in the middle, the order on the right.
// Confirmed patients stay listed until the page is left. `children` shows when there is nothing to read.
export function CtReviewWorkspace({ user, children }) {
  const { queue, loaded, busy, confirm, reload } = useCtReviews();
  const [finished, setFinished] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [filter, setFilter] = useState("CHO_KHAM");

  const waiting = queue.filter((item) => !finished.some((other) => other.id === item.id));
  const items = [...waiting, ...finished];
  if (!loaded) {
    return <MainLayout><div className="p-8 text-center font-semibold text-slate-600">Đang tải phiếu CT chờ đọc...</div></MainLayout>;
  }
  if (!items.length) return children;

  const isFinished = (item) => finished.some((other) => other.id === item.id);
  const toRow = (item) => ({
    id: item.id,
    benhNhan: item.hoTen,
    maBenhNhan: item.maBn,
    thoiGianBatDau: item.nhapLuc,
    trangThai: isFinished(item) ? "DA_DOC_CT" : "CHO_DOC_CT",
    badge: "CT",
    demoId: `ct-read-${item.id}`,
  });
  const active = items.find((item) => item.id === activeId);
  const confirmed = active && isFinished(active);

  return (
    <MainLayout
      headerContext={{
        title: `${user.hoTen || user.tenDangNhap || "Bác sĩ"} | Bác sĩ đọc CT`,
        actions: (
          <div className="flex items-center gap-2 text-sm font-semibold text-white/90">
            <span className="hidden whitespace-nowrap xl:inline">Phòng làm việc</span>
            <span className="whitespace-nowrap rounded-md border border-white/30 bg-white px-2.5 py-1.5 text-slate-800">Đọc kết quả CT · {waiting.length} chờ</span>
          </div>
        ),
      }}
    >
      <div className="flex h-full min-h-0 flex-col bg-slate-100 px-4 pb-4 pt-3">
        <div className="h-1 shrink-0 rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500" />
        <div className="flex min-h-0 flex-1 gap-4 pt-3">
          <PatientList
            list={(filter === "DA_KHAM" ? finished : items).map(toRow)}
            filter={filter}
            setFilter={setFilter}
            selected={active}
            onSelect={(row) => setActiveId(row.id)}
            counts={{ choKham: waiting.length, dangKham: items.length, daKham: finished.length }}
            onRefresh={reload}
          />

          {!active ? (
            <section className="flex h-full min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-slate-400">
              <div className="text-center">
                <ScanLine className="mx-auto mb-3 h-10 w-10 text-sky-300" aria-hidden="true" />
                <div className="text-base font-semibold text-slate-500">Chọn bệnh nhân để đọc kết quả CT</div>
              </div>
            </section>
          ) : (
            <>
              <section aria-label="Kết quả CT" className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                <PatientSummary selected={{ hoTen: active.hoTen, maBenhNhan: active.maBn, dichVu: active.tenDvkt, trangThai: toRow(active).trangThai }}>
                  {!confirmed && (
                    <ActionButton icon={CheckCircle2} label="Xác nhận kết quả" tone="green" compact disabled={busy} demoId="ct-confirm"
                      onClick={() => confirm(active, (item) => setFinished((list) => [item, ...list]))} />
                  )}
                </PatientSummary>
                <div className="flex shrink-0 flex-wrap items-center border-b border-slate-200 px-1">
                  <TabButton id="kham" icon={ClipboardList} label="Khám bệnh" disabled title={ONLY_EXAMINING_DOCTOR} setActiveTab={noop} />
                  <TabButton id="dvkt" icon={FlaskConical} label="CLS" count={1} alert={!confirmed} activeTab="dvkt" setActiveTab={noop} />
                  <TabButton id="don" icon={Pill} label="Kê đơn" disabled title={ONLY_EXAMINING_DOCTOR} setActiveTab={noop} />
                  <TabButton id="ketluan" icon={FileText} label="Kết luận & giấy tờ" disabled title={ONLY_EXAMINING_DOCTOR} setActiveTab={noop} />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto bg-gradient-to-br from-white via-slate-50/60 to-sky-50/40 p-4">
                  {confirmed && (
                    <p className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
                      <CheckCircle2 size={18} aria-hidden="true" /> Đã xác nhận. Kỹ thuật viên gửi kết quả về phòng khám.
                    </p>
                  )}
                  <article className="space-y-5 border border-slate-200 bg-white p-6 text-sm text-slate-900 shadow-sm">
                    <header>
                      <div className="text-lg font-bold uppercase">Phòng khám đa khoa</div>
                      <h3 className="mt-3 border-t border-slate-200 pt-4 text-center text-xl font-bold uppercase">Kết quả {active.tenDvkt}</h3>
                    </header>
                    <div>
                      <div className="mb-2 font-bold uppercase">I. Hành chính</div>
                      <div className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2">
                        <PaperInfoLine label="Họ tên" value={active.hoTen} />
                        <PaperInfoLine label="Mã bệnh nhân" value={active.maBn} />
                      </div>
                    </div>
                    <div className="space-y-3">
                      <div className="font-bold uppercase">II. Kết quả</div>
                      <PaperText label="Mô tả" value={active.ketQuaText} />
                      <PaperText label="Kết luận" value={active.ketLuanCt} />
                      <PaperText label="Lời dặn" value={active.danDoCt} />
                    </div>
                  </article>
                </div>
              </section>

              <aside aria-label="Phiếu chỉ định" className="w-[330px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="flex items-center gap-2 border-b border-slate-200 bg-gradient-to-br from-white via-violet-50/70 to-amber-50/50 px-4 py-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-violet-100 text-violet-700"><ClipboardList className="h-4 w-4" aria-hidden="true" /></div>
                  <div>
                    <div className="text-sm font-bold text-slate-800">Phiếu chỉ định</div>
                    <div className="text-xs text-slate-500">Từ bác sĩ khám · Lần chụp {active.lanChup}</div>
                  </div>
                </div>
                <div className="h-[calc(100%-57px)] space-y-3 overflow-y-auto p-4 text-sm text-slate-800">
                  <PaperText label="Chẩn đoán" value={active.chanDoanChiDinh} />
                  <PaperText label="Yêu cầu" value={active.ghiChu} />
                  <PaperText label="Dị ứng" value={active.diUngCt} />
                </div>
              </aside>
            </>
          )}
        </div>
      </div>
    </MainLayout>
  );
}
