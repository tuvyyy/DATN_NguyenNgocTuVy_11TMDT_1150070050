import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Building2, CalendarDays, Plus, Search } from "lucide-react";
import { createAppointmentV2, listAppointmentsV2, lookupPatientV2 } from "../api/TiepDonApi";
import { usePermission } from "../hooks/UsePermission";
import MainLayout from "../layouts/MainLayout";
import { appointmentDateKey, formatAppointmentDate, formatAppointmentTime } from "../utils/appointmentTime";
import CorporateBookingPanel from "./CorporateBookingPanel";

const inputClass = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-200";
const secondaryButton = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:border-sky-600 hover:text-sky-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50";
const primaryButton = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#0077B6] px-3 text-sm font-semibold text-white hover:bg-[#006093] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50";
const statuses = {
  DA_DAT: ["Đã đặt", "bg-sky-50 text-sky-800"],
  DA_CHECKIN: ["Đã check-in", "bg-emerald-50 text-emerald-800"],
  DA_HUY: ["Không còn hiệu lực", "bg-slate-100 text-slate-700"],
};

export default function ReceptionAppointments() {
  const { canView, canAdd, loading: permissionLoading } = usePermission("TIEP_DON");
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedDate = searchParams.get("date");
  const mode = searchParams.get("mode") === "corporate" ? "corporate" : "individual";
  const setMode = (nextMode) => {
    const next = new URLSearchParams(searchParams);
    if (nextMode === "corporate") next.set("mode", "corporate");
    else next.delete("mode");
    setSearchParams(next, { replace: true });
  };
  const [date, setDate] = useState(() => /^\d{4}-\d{2}-\d{2}$/.test(requestedDate || "") ? requestedDate : appointmentDateKey());
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [list, setList] = useState({ data: null, loading: true, error: "" });
  const [bookingOpen, setBookingOpen] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!canView) return;
    let ignore = false;
    setList({ data: null, loading: true, error: "" });
    listAppointmentsV2({ date, page })
      .then(({ status, data }) => {
        if (ignore) return;
        setList(status < 400
          ? { data, loading: false, error: "" }
          : { data: null, loading: false, error: data?.message || "Không tải được lịch hẹn." });
      })
      .catch(() => {
        if (!ignore) setList({ data: null, loading: false, error: "Không kết nối được để tải lịch hẹn." });
      });
    return () => { ignore = true; };
  }, [canView, date, page, refresh]);

  const handleCreated = (appointment, bookingDate) => {
    setNotice(`Đã tạo lịch hẹn ${appointment.maDatLich}.`);
    setDate(bookingDate);
    setPage(1);
    setRefresh((value) => value + 1);
    setBookingOpen(false);
  };

  return (
    <MainLayout>
      <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 sm:py-7">
        <div className="mx-auto max-w-7xl space-y-5">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <Link to="/tiep-don/danh-sach" className="inline-flex items-center gap-2 rounded text-sm font-medium text-sky-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600">
                <ArrowLeft size={16} aria-hidden="true" /> Danh sách tiếp đón
              </Link>
              <div className="mt-2 flex flex-wrap items-center gap-4">
                <h1 className="text-2xl font-semibold text-slate-900">Lịch hẹn</h1>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setMode("individual")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                      mode === "individual" ? "bg-[#0077B6] text-white" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <CalendarDays size={15} aria-hidden="true" /> Lịch hẹn lẻ
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("corporate")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                      mode === "corporate" ? "bg-[#0077B6] text-white" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Building2 size={15} aria-hidden="true" /> Khám đoàn công ty
                  </button>
                </div>
              </div>
            </div>
            {mode === "individual" && canView && canAdd && !bookingOpen && (
              <button type="button" className={primaryButton} onClick={() => { setNotice(""); setBookingOpen(true); }}>
                <Plus size={17} aria-hidden="true" /> Tạo lịch hẹn
              </button>
            )}
          </header>

          {permissionLoading && <p role="status">Đang kiểm tra quyền tiếp đón…</p>}
          {!permissionLoading && !canView && <p>Bạn không có quyền xem lịch hẹn.</p>}
          {canView && mode === "corporate" && <CorporateBookingPanel canAdd={canAdd} />}
          {canView && mode === "individual" && (
            <>
              {notice && <p role="status" className="break-words rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
              {bookingOpen && canAdd && (
                <AppointmentForm
                  date={date}
                  today={list.data?.today || appointmentDateKey()}
                  onCreated={handleCreated}
                  onClose={() => setBookingOpen(false)}
                />
              )}
              <section className="rounded-xl border border-slate-200 bg-white" aria-labelledby="appointment-list-title">
                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
                  <div>
                    <h2 id="appointment-list-title" className="text-base font-semibold text-slate-900">Danh sách lịch hẹn</h2>
                    <p className="mt-1 text-sm text-slate-600">{list.data ? `${list.data.total} lịch hẹn` : "Xem lịch theo ngày"}</p>
                  </div>
                  <label className="text-sm font-medium text-slate-700">
                    Ngày xem lịch
                    <input type="date" className={`${inputClass} mt-1`} value={date} onChange={(event) => {
                      setDate(event.target.value || list.data?.today || appointmentDateKey());
                      setPage(1);
                    }} />
                  </label>
                </div>
                {list.loading && <p role="status" className="px-5 py-8 text-sm text-slate-600">Đang tải lịch hẹn…</p>}
                {list.error && (
                  <div className="flex flex-wrap items-center gap-3 px-5 py-8 text-sm">
                    <p role="alert" className="text-rose-700">{list.error}</p>
                    <button type="button" className={secondaryButton} onClick={() => setRefresh((value) => value + 1)}>Thử lại</button>
                  </div>
                )}
                {list.data?.items.length === 0 && (
                  <div className="px-5 py-10 text-center">
                    <CalendarDays size={26} className="mx-auto mb-3 text-sky-700" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-700">Chưa có lịch hẹn ngày {formatAppointmentDate(date)}.</p>
                  </div>
                )}
                {!!list.data?.items.length && (
                  <ul className="divide-y divide-slate-100">
                    {list.data.items.map((appointment) => {
                      const [statusLabel, statusClass] = statuses[appointment.trangThai] || statuses.DA_HUY;
                      return (
                        <li key={appointment.id} className="grid items-center gap-3 px-4 py-4 text-sm sm:px-5 md:grid-cols-[8rem_minmax(0,1fr)_10rem_10rem]">
                          <time dateTime={`${appointment.ngay}T${appointment.gioBatDau}`} className="font-semibold tabular-nums text-slate-800">{formatAppointmentTime(appointment)}</time>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">{appointment.benhNhan?.hoTen || "Chưa có thông tin bệnh nhân"}</p>
                            <p className="mt-0.5 break-words text-slate-600">{[appointment.benhNhan?.maBn, appointment.maDatLich].filter(Boolean).join(" · ")}</p>
                          </div>
                          <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-medium ${statusClass}`}>{statusLabel}</span>
                          <div className="md:text-right">
                            {appointment.idHoSo ? (
                              <Link to={`/tiep-don/nhap?encounterId=${appointment.idHoSo}`} className={secondaryButton} title={appointment.maHs || undefined}>
                                Mở lượt khám <ArrowRight size={15} aria-hidden="true" />
                              </Link>
                            ) : canAdd && appointment.canCheckIn ? (
                              <Link to={`/tiep-don/nhap?appointmentId=${appointment.id}`} className={secondaryButton}>
                                Check-in <ArrowRight size={15} aria-hidden="true" />
                              </Link>
                            ) : canAdd && appointment.trangThai === "DA_DAT" && (
                              <span className="text-xs text-slate-600">
                                {appointment.ngay < list.data.today ? "Quá ngày hẹn" : appointment.ngay > list.data.today ? "Check-in vào ngày hẹn" : "Chưa thể check-in"}
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {list.data?.totalPages > 1 && (
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
                    <button type="button" className={secondaryButton} disabled={page <= 1} onClick={() => setPage(list.data.page - 1)}>Trước</button>
                    <span>Trang {list.data.page}/{list.data.totalPages}</span>
                    <button type="button" className={secondaryButton} disabled={list.data.page >= list.data.totalPages} onClick={() => setPage(list.data.page + 1)}>Sau</button>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </MainLayout>
  );
}

function AppointmentForm({ date, today, onCreated, onClose }) {
  const [searchBy, setSearchBy] = useState("MaBenhNhan");
  const [keyword, setKeyword] = useState("");
  const [patient, setPatient] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [bookingDate, setBookingDate] = useState(date < today ? today : date);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const lastRequest = useRef(null);

  const findPatient = async (event) => {
    event.preventDefault();
    if (!keyword.trim() || lookupLoading) return;
    setPatient(null);
    setError("");
    setLookupLoading(true);
    const response = await lookupPatientV2({ [searchBy]: keyword.trim() });
    setLookupLoading(false);
    if (!response || response.status >= 400) {
      setError(response?.data?.message || "Không tra cứu được bệnh nhân.");
    } else if (response.data?.exists && response.data?.patient?.id) {
      setPatient(response.data.patient);
    } else {
      setError("Không tìm thấy bệnh nhân. Hãy kiểm tra mã bệnh nhân, số điện thoại hoặc CCCD.");
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!patient || saving) return;
    if (end && end <= start) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }

    const booking = { idBenhNhan: patient.id, ngay: bookingDate, gioBatDau: `${start}:00`, gioKetThuc: end ? `${end}:00` : null };
    const signature = JSON.stringify(booking);
    if (lastRequest.current?.signature !== signature) {
      const bytes = window.crypto.getRandomValues(new Uint8Array(16));
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      const requestId = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
      lastRequest.current = { signature, requestId };
    }
    setSaving(true);
    setError("");
    try {
      const response = await createAppointmentV2({ ...booking, requestId: lastRequest.current.requestId });
      if (response.status >= 400) {
        setError(response.data?.message || "Không tạo được lịch hẹn.");
      } else {
        onCreated(response.data, bookingDate);
      }
    } catch {
      setError("Không kết nối được để lưu lịch hẹn. Bạn có thể bấm lưu lại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="appointment-form-title">
      <h2 id="appointment-form-title" className="text-base font-semibold text-slate-900">Tạo lịch hẹn</h2>
      <form onSubmit={findPatient} className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-slate-700">
          Tra cứu bằng
          <select className={`${inputClass} mt-1`} value={searchBy} disabled={lookupLoading || saving} onChange={(event) => {
            setSearchBy(event.target.value);
            setPatient(null);
            setError("");
          }}>
            <option value="MaBenhNhan">Mã bệnh nhân</option>
            <option value="SoDienThoai">Số điện thoại</option>
            <option value="CCCD">CCCD</option>
          </select>
        </label>
        <label className="min-w-[10rem] max-w-sm flex-1 text-sm font-medium text-slate-700">
          Mã hoặc số tra cứu
          <input className={`${inputClass} mt-1`} value={keyword} disabled={lookupLoading || saving} required onChange={(event) => {
            setKeyword(event.target.value);
            setPatient(null);
            setError("");
          }} />
        </label>
        <button type="submit" className={secondaryButton} disabled={lookupLoading || saving}>
          <Search size={16} aria-hidden="true" /> {lookupLoading ? "Đang tìm…" : "Tìm bệnh nhân"}
        </button>
      </form>

      {patient && (
        <div role="status" className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
          <strong>{patient.hoTen}</strong> · {[patient.maBn, patient.soDienThoai].filter(Boolean).join(" · ")}
        </div>
      )}
      <form onSubmit={save} className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-slate-700">
          Ngày hẹn
          <input type="date" required min={today} value={bookingDate} disabled={saving} onChange={(event) => setBookingDate(event.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Giờ hẹn
          <input type="time" required value={start} disabled={saving} onChange={(event) => setStart(event.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Giờ kết thúc (không bắt buộc)
          <input type="time" value={end} disabled={saving} onChange={(event) => setEnd(event.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <div className="ml-auto flex gap-2">
          <button type="button" className={secondaryButton} onClick={onClose} disabled={saving}>Đóng</button>
          <button type="submit" className={primaryButton} disabled={!patient || saving}>{saving ? "Đang lưu…" : "Lưu lịch hẹn"}</button>
        </div>
      </form>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    </section>
  );
}
