import { finishDemoStep } from "../utils/demoFlow";
import React, { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Building2, CalendarDays, CheckCircle2, ClipboardList,
  Filter, MapPin, Phone, Search, Stethoscope, User, X,
} from "lucide-react";
import MainLayout from "../layouts/MainLayout";
import SelectField from "../components/ui/SelectField";
import { assignExamRoomV2, getExamRoomV2 } from "../api/TiepDonApi";
import { STATUS_BADGE_CONFIG } from "../utils/receptionStatus";
import { toLooseKey } from "../utils/textCodec";

const PAGE_SIZE = 10;
const roomName = (room) => room.tenPhong || room.maPhong || "Phòng khám";
// Phòng trình diễn: doctor1 trực PK02 và dữ liệu mẫu DEMO-SHOW-A/B nằm ở phòng này,
// nên luôn đưa lên đầu danh sách để tiếp đón chọn nhanh khi trình diễn.
const PINNED_ROOM_CODES = ["PK02"];
const isPinnedRoom = (room) => PINNED_ROOM_CODES.includes(String(room.maPhong || "").toUpperCase());
const formatDate = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC" });
const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

function roomPriceLabel(services = []) {
  const prices = services.map((service) => service.donGia).filter(Number.isFinite);
  if (!prices.length) return "Chưa có giá";
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? currency.format(min) : `${currency.format(min)} – ${currency.format(max)}`;
}

function roomServiceLabel(room, service) {
  const serviceTitle = (service.ten || "").replace(/^khám tại\s+/iu, "").trim();
  const roomTitle = roomName(room);
  const suffix = serviceTitle.slice(roomTitle.length);
  const includesRoomName = serviceTitle.toLocaleLowerCase("vi-VN").startsWith(roomTitle.toLocaleLowerCase("vi-VN"))
    && (suffix === "" || /^[\s(]/u.test(suffix));
  const shortTitle = includesRoomName ? suffix.trim() : serviceTitle;
  return [service.ma, shortTitle].filter(Boolean).join(" · ");
}

function RoomContextCard({ icon: Icon, label, value, detail, tone = "border-slate-200 bg-white", className = "" }) {
  return (
    <div className={`min-w-0 rounded-xl border px-3 py-2 ${tone} ${className}`}>
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
        <Icon size={14} aria-hidden="true" /> {label}
      </dt>
      <dd className="mt-1 break-words text-sm font-bold leading-snug text-slate-800">{value || "—"}</dd>
      {detail && <dd className="mt-1 break-words text-xs text-slate-600">{detail}</dd>}
    </div>
  );
}

function EncounterContext({ data }) {
  const birthDate = new Date(data.ngaySinh || "");
  const hasBirthDate = !Number.isNaN(birthDate.getTime());
  const today = new Date();
  const beforeBirthday = today.getMonth() < birthDate.getUTCMonth()
    || (today.getMonth() === birthDate.getUTCMonth() && today.getDate() < birthDate.getUTCDate());
  const age = today.getFullYear() - birthDate.getUTCFullYear() - Number(beforeBirthday);
  const status = STATUS_BADGE_CONFIG[data.trangThai]?.label || data.trangThai;

  return (
    <dl aria-label="Thông tin hồ sơ" className="app-card grid shrink-0 grid-cols-2 gap-2 rounded-xl p-2.5 xl:grid-cols-5">
      <RoomContextCard icon={User} label="Bệnh nhân" value={data.hoTen}
        detail={[data.gioiTinh, hasBirthDate && age >= 0 && `${age} tuổi`].filter(Boolean).join(" · ")}
        tone="border-sky-200 bg-sky-50/70" />
      <RoomContextCard icon={ClipboardList} label="Mã HS / Mã BN"
        value={[data.maHs, data.maBn].filter(Boolean).join(" · ")} />
      <RoomContextCard icon={MapPin} label="Khu tiếp đón"
        value={[data.maKhu, data.tenKhu].filter(Boolean).join(" - ")} detail={data.tenQuay}
        tone="border-sky-200 bg-sky-50/70" />
      <RoomContextCard icon={CalendarDays} label="Ngày sinh" value={hasBirthDate && formatDate.format(birthDate)}
        detail={data.soDienThoai && <span className="inline-flex items-center gap-1"><Phone size={12} aria-hidden="true" /> {data.soDienThoai}</span>} />
      <RoomContextCard icon={Stethoscope} label="Trạng thái hồ sơ" value={status}
        detail={data.mucUuTien && `Ưu tiên ${data.mucUuTien}`} tone="border-indigo-200 bg-indigo-50/70"
        className="col-span-2 xl:col-span-1" />
    </dl>
  );
}

function RoomAssignmentWorkspace({ encounterId }) {
  const [data, setData] = useState(null);
  const [roomId, setRoomId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [department, setDepartment] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!encounterId) return undefined;
    let active = true;
    getExamRoomV2(encounterId).then((response) => {
      if (!active) return;
      if (response && response.status < 400 && response.data) setData(response.data);
      else setError(response?.data?.message || "Không tải được danh sách phòng khám.");
    });
    return () => { active = false; };
  }, [encounterId]);

  const rooms = data?.rooms || [];
  const assignedRooms = data?.assignedRooms || [];
  const selectedRoom = rooms.find((room) => room.idPhong === roomId);
  const canSelect = Boolean(data?.canAssignRoom && assignedRooms.length === 0);
  const departments = [...new Set(rooms.map((room) => room.khoaPhong).filter(Boolean))];
  const roomNameCounts = new Map();
  rooms.forEach((room) => {
    const key = toLooseKey(roomName(room));
    roomNameCounts.set(key, (roomNameCounts.get(key) || 0) + 1);
  });
  const searchKey = toLooseKey(keyword);
  const filteredRooms = rooms.filter((room) => {
    const terms = [room.maPhong, room.tenPhong, room.khoaPhong,
      ...(room.dichVuKham || []).flatMap((service) => [service.ma, service.ten])];
    return (!department || room.khoaPhong === department) &&
      toLooseKey(terms.filter(Boolean).join(" ")).includes(searchKey);
  }).sort((a, b) => Number(isPinnedRoom(b)) - Number(isPinnedRoom(a)));
  const totalPages = Math.max(1, Math.ceil(filteredRooms.length / PAGE_SIZE));
  const visibleRooms = filteredRooms.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const selectRoom = (id) => {
    setRoomId(id);
    setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!selectedRoom || !canSelect || saving) return;
    setSaving(true);
    setError("");
    const response = await assignExamRoomV2(encounterId, selectedRoom.idPhong);
    setSaving(false);
    if (!response || response.status >= 400) {
      setError(response?.data?.message || "Không chuyển được bệnh nhân đến phòng khám.");
      return;
    }
    setData((previous) => ({
      ...previous,
      canAssignRoom: false,
      trangThai: response.data?.alreadyAssigned ? previous.trangThai : "CHO_KHAM",
      assignedRooms: [{ ...selectedRoom, ...response.data }],
    }));
    finishDemoStep("reception", { idLanKham: response.data?.idLanKham, idPhong: response.data?.idPhong ?? selectedRoom.idPhong });
  };

  const returnToReception = (
    <Link to="/tiep-don/danh-sach" aria-label="Về danh sách tiếp đón"
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
      <ArrowLeft size={15} aria-hidden="true" /> Về tiếp đón
    </Link>
  );

  if (!data) {
    return (
      <section className="app-card rounded-xl p-4">
        <h1 className="text-base font-bold text-slate-800">Chọn phòng khám</h1>
        <p role={error ? "alert" : "status"} className={`my-3 text-sm ${error ? "text-rose-800" : "text-slate-600"}`}>
          {error || (encounterId ? "Đang tải phòng khám…" : "Hãy chọn hồ sơ từ danh sách tiếp đón.")}
        </p>
        {returnToReception}
      </section>
    );
  }

  const displayedRooms = assignedRooms.length
    ? assignedRooms.map((room) => ({ ...rooms.find((item) => item.idPhong === room.idPhong), ...room }))
    : selectedRoom ? [selectedRoom] : [];

  return (
    <>
      <EncounterContext data={data} />
      <form onSubmit={submit} className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(17rem,1fr)] lg:items-stretch lg:[@media(min-height:640px)]:min-h-0 lg:[@media(min-height:640px)]:flex-1">
        <section aria-labelledby="exam-rooms-title" className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 lg:[@media(min-height:640px)]:flex lg:[@media(min-height:640px)]:min-h-0 lg:[@media(min-height:640px)]:flex-col">
          <div className="mb-2 flex shrink-0 flex-wrap items-start justify-between gap-2">
            <div>
              <h1 id="exam-rooms-title" className="flex items-center gap-2 text-base font-bold text-slate-800">
                <Stethoscope size={17} className="text-sky-600" aria-hidden="true" /> Chọn phòng khám
              </h1>
              <p className="mt-0.5 text-xs text-slate-600">Chọn một phòng trong khu của hồ sơ và chuyển bệnh nhân vào hàng đợi.</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              {data.nguonTiepNhan && <span className="rounded-full bg-cyan-100 px-2.5 py-1 text-cyan-800">Nguồn {data.nguonTiepNhan}</span>}
              {data.loaiKham && <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">{data.loaiKham}</span>}
            </div>
          </div>

          <div className="mb-2 grid shrink-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" aria-label="Tìm phòng khám" value={keyword} placeholder="Tìm theo phòng, khoa hoặc dịch vụ…"
                className="app-input h-full min-h-[36px] w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm"
                onChange={(event) => { setKeyword(event.target.value); setPage(1); }} />
            </div>
            <SelectField label="Khoa phòng" hideLabel prefix={<Filter size={15} />} value={department}
              options={[{ value: "", label: "Tất cả khoa phòng" }, ...departments.map((name) => ({ value: name, label: name }))]}
              onChange={(value) => { setDepartment(value); setPage(1); }} />
          </div>

          <div className="mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-sky-100 bg-sky-50/70 px-3 py-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 font-semibold text-sky-800">
              <MapPin size={13} aria-hidden="true" /> {data.tenKhu || "Chưa có khu tiếp đón"}
            </span>
            <span aria-live="polite">Hiển thị {filteredRooms.length}/{rooms.length} phòng</span>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200" role="region" aria-label="Bảng phòng khám" tabIndex={0}>
            <table className="w-full min-w-[780px] border-collapse text-left text-[13px]">
              <thead className="app-table-head sticky top-0 z-10 [&_th]:px-3 [&_th]:py-2">
                <tr>
                  <th scope="col">Mã phòng</th>
                  <th scope="col">Phòng khám</th>
                  <th scope="col">Khoa</th>
                  <th scope="col" className="text-right">Giá khám tham khảo</th>
                  <th scope="col">Khu</th>
                  <th scope="col">Trạng thái phòng</th>
                  <th scope="col" className="text-right">BN chờ</th>
                  <th scope="col" className="text-center">Chọn</th>
                </tr>
              </thead>
              <tbody>
                {!visibleRooms.length && (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-600">
                    {rooms.length ? "Không có phòng phù hợp với bộ lọc." : "Khu tiếp đón chưa có phòng khám đang hoạt động."}
                  </td></tr>
                )}
                {visibleRooms.map((room) => {
                  const chosen = room.idPhong === (assignedRooms[0]?.idPhong ?? roomId);
                  const enabled = canSelect && !saving;
                  const title = roomName(room);
                  const hasNamesake = roomNameCounts.get(toLooseKey(title)) > 1;
                  const serviceLabels = hasNamesake
                    ? (room.dichVuKham || []).map((service) => roomServiceLabel(room, service)).filter(Boolean)
                    : [];
                  return (
                    <tr key={room.idPhong} className={`border-t border-slate-100 [&_td]:px-3 [&_td]:py-1.5 ${chosen ? "bg-sky-100/70" : "bg-white even:bg-slate-50/60"} ${enabled ? "cursor-pointer hover:bg-sky-50" : ""}`}
                      onClick={enabled ? () => selectRoom(room.idPhong) : undefined}>
                      <td className="whitespace-nowrap font-semibold text-slate-700">
                        {room.maPhong || "—"}
                        {isPinnedRoom(room) && (
                          <span className="ml-1.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">Trình diễn</span>
                        )}
                      </td>
                      <td className="font-semibold text-slate-800">
                        <div className="flex items-start gap-1.5">
                          <Building2 size={14} className="mt-0.5 shrink-0 text-sky-700" aria-hidden="true" />
                          <div>
                            {title}
                            {serviceLabels.length > 0 && (
                              <div className="mt-0.5 text-xs font-normal text-slate-600">{serviceLabels.join(" / ")}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="text-slate-600">{room.khoaPhong || "—"}</td>
                      <td className="whitespace-nowrap text-right font-semibold tabular-nums text-sky-800">
                        {roomPriceLabel(room.dichVuKham)}
                      </td>
                      <td className="whitespace-nowrap text-slate-600">{data.tenKhu || "—"}</td>
                      <td className="whitespace-nowrap">
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Hoạt động</span>
                      </td>
                      <td className="text-right tabular-nums text-slate-600">{room.soLuotCho ?? "—"}</td>
                      <td className="text-center">
                        <input type="radio" name="exam-room"
                          aria-label={`Chọn ${hasNamesake && room.maPhong ? `${title} (${room.maPhong})` : title}`} checked={chosen}
                          disabled={!enabled} onChange={() => selectRoom(room.idPhong)}
                          onClick={(event) => event.stopPropagation()} className="h-4 w-4 cursor-pointer accent-sky-700 disabled:cursor-default" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <nav aria-label="Phân trang phòng khám" className="mt-2 flex shrink-0 items-center justify-between text-xs text-slate-600">
              <span>Trang {page}/{totalPages}</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-50">Trước</button>
                <button type="button" disabled={page === totalPages} onClick={() => setPage(page + 1)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-50">Sau</button>
              </div>
            </nav>
          )}
        </section>

        <aside aria-labelledby="selected-room-title" className="flex min-h-0 flex-col self-stretch rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
          <h2 id="selected-room-title" className="shrink-0 border-b border-slate-200 pb-2 text-sm font-bold text-slate-800">Phòng khám đã chọn</h2>
          <div className="mt-3 min-h-0 space-y-2 overflow-y-auto">
            {displayedRooms.map((room) => (
              <div key={room.idPhong} className="rounded-xl border border-sky-100 bg-sky-50/70 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-start gap-1.5 text-sm font-bold text-slate-800">
                    <Building2 size={15} className="mt-0.5 shrink-0 text-sky-700" aria-hidden="true" /> {roomName(room)}
                  </p>
                  {canSelect && (
                    <button type="button" aria-label="Bỏ chọn phòng" disabled={saving} onClick={() => selectRoom(null)}
                      className="rounded p-0.5 text-rose-700 hover:bg-rose-100 disabled:opacity-50"><X size={15} aria-hidden="true" /></button>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">{[room.maPhong, room.khoaPhong, data.tenKhu].filter(Boolean).join(" · ")}</p>
                <div className="mt-2.5 border-t border-sky-100 pt-2.5">
                  <p className="text-xs font-semibold text-slate-700">Đơn giá dịch vụ khám</p>
                  {room.dichVuKham?.length ? (
                    <ul className="mt-1.5 space-y-1.5">
                      {room.dichVuKham.map((service) => (
                        <li key={service.id} className="flex items-start justify-between gap-2 text-xs text-slate-700">
                          <span>{service.ten || service.ma}</span>
                          <span className="shrink-0 font-semibold tabular-nums text-sky-800">
                            {Number.isFinite(service.donGia) ? currency.format(service.donGia) : "Chưa có giá"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-slate-600">Chưa có giá</p>
                  )}
                </div>
              </div>
            ))}
            {!displayedRooms.length && (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                {canSelect && rooms.length ? "Chọn một phòng từ danh sách." : "Hồ sơ hiện chưa thể chuyển phòng."}
              </p>
            )}
          </div>
          {displayedRooms.some((room) => room.dichVuKham?.length) && (
            <p className="mt-2 shrink-0 text-xs text-slate-600">Thành tiền được xác định khi bác sĩ chọn dịch vụ.</p>
          )}
          {assignedRooms.length > 0 && (
            <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
              <CheckCircle2 size={17} className="shrink-0" aria-hidden="true" /> Đã chuyển đến {assignedRooms.map(roomName).join(", ")}.
            </p>
          )}
          {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          <div className="mt-auto shrink-0 pt-4">
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
              {returnToReception}
              {canSelect && (
                <button type="submit" disabled={!selectedRoom || saving}
                className="app-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs">
                  {saving ? "Đang chuyển…" : "Chuyển vào hàng đợi"} <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </aside>
      </form>
    </>
  );
}

export default function ChonPhongKham() {
  const [params] = useSearchParams();
  const { state } = useLocation();
  const id = Number(params.get("encounterId") || state?.patient?.idHoSo || state?.encounterId);
  const encounterId = Number.isSafeInteger(id) && id > 0 ? id : null;

  return (
    <MainLayout>
      <div className="h-full space-y-3 overflow-y-auto bg-sky-50/40 p-3 lg:[@media(min-height:640px)]:flex lg:[@media(min-height:640px)]:flex-col">
        <RoomAssignmentWorkspace key={encounterId} encounterId={encounterId} />
      </div>
    </MainLayout>
  );
}
