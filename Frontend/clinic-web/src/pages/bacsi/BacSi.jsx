import CtReview, { CtReviewWorkspace } from "./components/CtReview";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";

import MainLayout from "../../layouts/MainLayout";
import { readDemoVisit } from "../../utils/demoFlow";
import { usePermission } from "../../hooks/UsePermission";

import {
  fetchChoKhamList,
  fetchHomNayList,
  fetchDaKhamList,
  fetchLichSuKham,
  fetchLanKhamDetail,
  handleStartLanKham,
  fetchDonTheoLanKham,
} from "../../controllers/BacSiController";

import { IS_GUEST } from "../../api/apiBase";
import { ensureOk, getChoKham, getPhongCuaNguoiDung } from "../../api/BacSiApi";
import PatientList from "./components/PatientList";
import ResultForm from "./components/ResultForm";
import LichSuKham from "./components/LichSuKham";
import ModalChiDinhDVKT from "./modals/modalbacsichidinhDVKT/ModalChiDinhDVKT";
import ModalKeDonThuoc from "./modals/ModalKeDonThuoc";
import ModalXacNhanHuy from "./modals/ModalXacNhanHuy";
import ModalDichVuKham from "./modals/ModalDichVuKham";

function safeJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getCurrentUser() {
  const u = safeJson("user") || safeJson("userInfo") || {};
  return {
    id: u.userId || u.id,
    hoTen: u.fullName || u.hoTen || u.ten || u.tenNguoiDung,
    tenDangNhap: u.tenDangNhap || u.username,
    vaiTro: Array.isArray(u.roles) ? u.roles[0] : u.vaiTro,
    idPhong: u.idPhong,
  };
}

const valueOf = (obj, ...keys) => {
  for (const key of keys) {
    if (obj && obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
};

function normalizeRow(row) {
  if (!row) return null;
  return {
    ...row,
    id: valueOf(row, "id", "Id"),
    idBenhNhan: valueOf(row, "idBenhNhan", "IdBenhNhan"),
    benhNhan: valueOf(row, "benhNhan", "BenhNhan") || "",
    maBenhNhan: valueOf(row, "maBenhNhan", "MaBenhNhan") || "",
    maHoSo: valueOf(row, "maHoSo", "MaHoSo") || "",
    createdAt: valueOf(row, "createdAt", "CreatedAt"),
    thoiGianBatDau: valueOf(row, "thoiGianBatDau", "ThoiGianBatDau"),
    thoiGianKetThuc: valueOf(row, "thoiGianKetThuc", "ThoiGianKetThuc"),
    trangThai: valueOf(row, "trangThai", "TrangThai") || "",
    mucUuTien: valueOf(row, "mucUuTien", "MucUuTien") || "",
    sttKham: valueOf(row, "sttKham", "SttKham"),
  };
}

function normalizeRoom(room) {
  if (!room) return null;
  const idPhong = Number(valueOf(room, "idPhong", "IdPhong", "id", "Id"));
  if (!idPhong) return null;

  return {
    ...room,
    idPhong,
    maPhong: valueOf(room, "maPhong", "MaPhong") || "",
    tenPhong: valueOf(room, "tenPhong", "TenPhong") || `Phong #${idPhong}`,
    khoa: valueOf(room, "khoa", "Khoa", "khoaPhong", "KhoaPhong", "idKhoa", "IdKhoa") || "",
  };
}

function uniqueRows(rows) {
  const map = new Map();
  rows.map(normalizeRow).filter(Boolean).forEach((row) => {
    if (!row.id) return;
    const old = map.get(row.id);
    if (!old || old.trangThai === "CHO_KHAM") map.set(row.id, row);
  });
  return [...map.values()];
}

function getVisitSortTime(row) {
  const value = row?.thoiGianKetThuc || row?.thoiGianBatDau || row?.createdAt;
  const time = value ? new Date(value).getTime() : Number.NaN;
  return Number.isNaN(time) ? Number(row?.id || 0) : time;
}

function latestRowsByPatient(rows) {
  const map = new Map();
  uniqueRows(rows)
    .filter((row) => row.trangThai === "DA_KHAM")
    .forEach((row) => {
      const key = row.idBenhNhan || row.maBenhNhan || row.id;
      const old = map.get(key);
      if (!old || getVisitSortTime(row) > getVisitSortTime(old)) {
        map.set(key, row);
      }
    });

  return [...map.values()].sort((a, b) => getVisitSortTime(b) - getVisitSortTime(a));
}

export default function BacSi() {
  const user = getCurrentUser();
  const idBacSi = Number(user.id);
  const permission = usePermission("KHAM_BENH");

  const [phongList, setPhongList] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomError, setRoomError] = useState(false);
  const [checkingRooms, setCheckingRooms] = useState(false);
  const [idPhong, setIdPhong] = useState(null);
  const currentRoom = useRef(null);
  const request = useRef(null);

  // Nhớ phòng làm việc gần nhất của từng bác sĩ trên trình duyệt này.
  const roomKey = `bacsi_phong_${idBacSi}`;
  const chooseRoom = useCallback((room) => {
    currentRoom.current = room;
    setIdPhong(room?.idPhong ?? null);
    if (room?.idPhong) localStorage.setItem(roomKey, String(room.idPhong));
  }, [roomKey]);

  const refreshRooms = useCallback(async () => {
    if (!idBacSi) return;
    const version = Symbol();
    request.current = version;
    setCheckingRooms(true);
    try {
      const rooms = ensureOk(await getPhongCuaNguoiDung(idBacSi));
      if (request.current !== version) return;
      if (!Array.isArray(rooms)) throw new Error("Invalid room list");
      const list = rooms.map(normalizeRoom).filter(Boolean);
      const previous = currentRoom.current;
      const preferred = previous?.idPhong ?? (Number(localStorage.getItem(roomKey)) || Number(user.idPhong));
      // Khi trình diễn, lần vào đầu tiên mở đúng phòng của bệnh nhân vừa tiếp đón.
      const demoRoom = previous ? null : list.find((room) => room.idPhong === Number(readDemoVisit()?.idPhong));
      const match = demoRoom ?? list.find((room) => room.idPhong === preferred);
      // Bản khách có đủ mọi phòng: lần đầu mở phòng có sẵn ca mẫu.
      const guestRoom = IS_GUEST ? list.find((room) => room.maPhong === "PK02") : null;
      const next = match ?? guestRoom ?? list[0] ?? null;
      if (preferred && !match && next) {
        const from = previous?.maPhong || previous?.tenPhong || "#" + preferred;
        toast.info(`Phòng ${from} không còn trong phạm vi, đã chuyển sang ${next.maPhong || next.tenPhong}`);
      }
      setRoomError(false);
      setPhongList(list);
      chooseRoom(next);
    } catch {
      if (request.current !== version) return;
      setRoomError(true);
      toast.error("Không tải được phạm vi phòng. Vui lòng thử lại.");
    } finally {
      if (request.current === version) {
        setLoadingRooms(false);
        setCheckingRooms(false);
      }
    }
  }, [chooseRoom, idBacSi, roomKey, user.idPhong]);

  useEffect(() => {
    refreshRooms();
    let timer;
    const onReturn = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(refreshRooms, 350);
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      request.current = null;
      clearTimeout(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [refreshRooms]);

  if (!idBacSi) {
    return (
      <MainLayout>
        <div className="p-8 text-center text-red-600 font-semibold">
          Không xác định bác sĩ. Vui lòng đăng nhập lại.
        </div>
      </MainLayout>
    );
  }

  if (permission.loading) {
    return (
      <MainLayout>
        <div className="p-8 text-center text-slate-600 font-semibold">Đang kiểm tra quyền...</div>
      </MainLayout>
    );
  }

  if (!permission.canView) {
    return (
      <MainLayout>
        <div className="p-8 text-center text-red-600 font-semibold">
          Bạn không có quyền truy cập trang bác sĩ.
        </div>
      </MainLayout>
    );
  }

  if (loadingRooms) {
    return (
      <MainLayout>
        <div className="p-8 text-center text-slate-600 font-semibold">Đang tải phạm vi phòng...</div>
      </MainLayout>
    );
  }

  if (!phongList.length) {
    // Bác sĩ đọc CT không cần phòng khám: vẫn đọc và xác nhận được các kết quả được phân công.
    return (
      <CtReviewWorkspace user={user}>
        <MainLayout
          headerContext={{
            title: `${user.hoTen || user.tenDangNhap || "Người dùng"} | Chưa phân phòng`,
            subtitle: "Có quyền xem màn khám, nhưng chưa có phạm vi dữ liệu.",
          }}
        >
          <div className="flex h-full min-h-[60vh] items-center justify-center bg-slate-100 p-6">
            <div className="max-w-xl rounded-lg border border-amber-200 bg-white p-6 text-center shadow-sm">
              <div className="text-lg font-bold text-slate-800">{roomError ? "Không tải được danh sách phòng" : "Tài khoản chưa được phân khoa/phòng"}</div>
              <p className="mt-2 text-sm text-slate-600">
                {roomError ? "Kiểm tra kết nối rồi thử lại." : "Hiện không có phiếu CT nào chờ đọc. Muốn khám bệnh, liên hệ quản trị để được phân phòng."}
              </p>
              <button type="button" disabled={checkingRooms} onClick={refreshRooms}
                className="mt-4 rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {checkingRooms ? "Đang tải" : "Làm mới"}
              </button>
            </div>
          </div>
        </MainLayout>
      </CtReviewWorkspace>
    );
  }

  // Đổi phòng sẽ đóng hồ sơ, hộp thoại và bỏ các phản hồi thuộc phòng cũ.
  return (
    <RoomWorkspace
      key={idPhong}
      user={user}
      idBacSi={idBacSi}
      idPhong={idPhong}
      permission={permission}
      phongList={phongList}
      chooseRoom={chooseRoom}
      refreshRooms={refreshRooms}
      checkingRooms={checkingRooms}
    />
  );
}

function RoomWorkspace({ user, idBacSi, idPhong, permission, phongList, chooseRoom, refreshRooms, checkingRooms }) {
  const phong = phongList.find((room) => room.idPhong === idPhong);
  const [waiting, setWaiting] = useState({});
  const listRequest = useRef(0);
  const [demoVisitId] = useState(() => Number(readDemoVisit()?.idLanKham) || null);
  const demoOpened = useRef(false);
  const [listChoKham, setListChoKham] = useState([]);
  const [listHomNay, setListHomNay] = useState([]);
  const [listDaKham, setListDaKham] = useState([]);
  const [lichSu, setLichSu] = useState([]);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("CHO_KHAM");
  const [openKeDon, setOpenKeDon] = useState(false);
  const [openChiDinh, setOpenChiDinh] = useState(false);
  const [chanDoanSoBo, setChanDoanSoBo] = useState("");
  const [examServiceVisitId, setExamServiceVisitId] = useState(null);
  const [donThuoc, setDonThuoc] = useState(null);
  const [selectingId, setSelectingId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshLists = useCallback(async () => {
    const version = ++listRequest.current;
    const apply = (setter) => (rows) => {
      if (version === listRequest.current) setter(rows);
    };
    setRefreshing(true);
    try {
      await Promise.all([
        fetchChoKhamList(idBacSi, idPhong, apply(setListChoKham)),
        fetchHomNayList(idBacSi, idPhong, apply(setListHomNay)),
        fetchDaKhamList(idBacSi, idPhong, apply(setListDaKham)),
      ]);
    } finally {
      if (version === listRequest.current) setRefreshing(false);
    }
  }, [idBacSi, idPhong]);

  const refreshSelected = useCallback(async () => {
    if (selected?.id) {
      await fetchLanKhamDetail(selected.id, setSelected);
      await fetchDonTheoLanKham(selected.id, setDonThuoc);
    }
  }, [selected?.id]);

  const handleSelectPatient = async (rawRow) => {
    const row = normalizeRow(rawRow);
    if (!row?.id) {
      toast.error("Không đọc được lượt khám được chọn.");
      return;
    }

    // Hồ sơ đang mở: tải lại sẽ mất phần kết luận bác sĩ đang nhập.
    if (row.id === selected?.id && !selected._loadingDetail && selected.trangThai === "DANG_KHAM") return;

    setSelectingId(row.id);

    // Đổ một bản tạm ngay để cột bên phải phản hồi tức thì, không mang theo nội dung của bệnh nhân trước.
    setSelected((old) => ({
      ...(old?.id === row.id ? old : {}),
      id: row.id,
      idLanKham: row.id,
      idBenhNhan: row.idBenhNhan || null,
      hoTen: row.benhNhan || "",
      maBenhNhan: row.maBenhNhan || "",
      maHoSo: row.maHoSo || "",
      trangThai: row.trangThai || "",
      mucUuTien: row.mucUuTien || "",
      _loadingDetail: true,
    }));

    if (row.idBenhNhan) {
      fetchLichSuKham(row.idBenhNhan, setLichSu);
    }

    try {
      const status = String(row.trangThai || "").trim().toUpperCase();
      if ((status === "CHO_KHAM" || status === "DA_THANH_TOAN") && permission.canEdit) {
        try {
          await handleStartLanKham(row.id, idBacSi);
        } catch (err) {
          toast.warning(err?.message || "Chưa chuyển được trạng thái bắt đầu khám, vẫn mở hồ sơ để xem.");
        }
      }

      await fetchLanKhamDetail(row.id, setSelected);
      await refreshLists();
    } finally {
      setSelectingId(null);
    }
  };

  const handleSelectHistory = async (rawRow) => {
    const row = normalizeRow(rawRow);
    if (!row?.id) return;

    setSelectingId(row.id);
    try {
      const detail = await fetchLanKhamDetail(row.id, setSelected);
      if (detail?.id) {
        await fetchDonTheoLanKham(detail.id, setDonThuoc);
      }
    } finally {
      setSelectingId(null);
    }
  };

  function handleOpenKeDon() {
    if (!selected?.id) return toast.error("Chưa chọn lượt khám!");
    if (!permission.canAdd) return toast.warning("Bạn chỉ có quyền xem, không thể kê đơn.");
    setOpenKeDon(true);
  }

  function handleOpenChiDinh(preliminary = "") {
    if (!selected?.id) return toast.error("Chưa chọn lượt khám!");
    if (!permission.canAdd) return toast.warning("Bạn chỉ có quyền xem, không thể thêm chỉ định.");
    setChanDoanSoBo(preliminary);
    setOpenChiDinh(true);
  }

  useEffect(() => {
    refreshLists();
    let cancelled = false;
    setWaiting({});
    phongList.filter((room) => room.idPhong !== idPhong).forEach(async (room) => {
      try {
        const rows = ensureOk(await getChoKham({ idBacSi, idPhong: room.idPhong }));
        if (!cancelled && Array.isArray(rows)) {
          setWaiting((old) => ({ ...old, [room.idPhong]: uniqueRows(rows).length }));
        }
      } catch {
        // Không hiển thị số 0 giả khi chưa tải được phòng khác.
      }
    });
    return () => { cancelled = true; };
  }, [refreshLists, phongList, idBacSi, idPhong]);

  useEffect(() => {
    const handler = () => refreshLists();
    window.addEventListener("reload-patient-list", handler);
    return () => window.removeEventListener("reload-patient-list", handler);
  }, [refreshLists]);

  useEffect(() => {
    if (selected?.idBenhNhan) fetchLichSuKham(selected.idBenhNhan, setLichSu);
    if (selected?.id) fetchDonTheoLanKham(selected.id, setDonThuoc);
    if (!selected?.id) setDonThuoc(null);
  }, [selected?.id, selected?.idBenhNhan]);

  // Trình diễn: mở sẵn bệnh nhân vừa tiếp đón, không phải tìm trong hàng đợi.
  useEffect(() => {
    if (!demoVisitId || demoOpened.current || selected?.id) return;
    const row = uniqueRows([...listChoKham, ...listHomNay]).find((item) => Number(item.id) === demoVisitId);
    if (!row || !["CHO_KHAM", "DANG_KHAM"].includes(row.trangThai)) return;
    demoOpened.current = true;
    handleSelectPatient(row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoVisitId, listChoKham, listHomNay, selected?.id]);

  const currentList = useMemo(() => {
    const demoFirst = (rows) => [...rows].sort((a, b) => Number(Number(b.id) === demoVisitId) - Number(Number(a.id) === demoVisitId));
    if (filter === "DA_KHAM") {
      return latestRowsByPatient(listDaKham);
    }

    if (filter === "HOM_NAY") {
      return demoFirst(uniqueRows(listHomNay));
    }

    // Ca đang khám của hôm nay lên trước, các lượt cũ còn dở xếp sau.
    const today = new Date().toDateString();
    const startedToday = (row) => new Date(row.thoiGianBatDau || row.createdAt || 0).toDateString() === today;
    const inProgress = uniqueRows(listHomNay).filter((x) => x.trangThai === "DANG_KHAM");
    return demoFirst(uniqueRows([
      ...listChoKham,
      ...inProgress.filter(startedToday),
      ...inProgress.filter((x) => !startedToday(x)),
    ]));
  }, [filter, listChoKham, listHomNay, listDaKham, demoVisitId]);

  const counts = {
    choKham: uniqueRows(listChoKham).length,
    dangKham: uniqueRows(listHomNay).filter((x) => x.trangThai === "DANG_KHAM").length,
    daKham: latestRowsByPatient(listDaKham).length,
  };

  return (
    <MainLayout
      headerContext={{
        title: `${user.hoTen || user.tenDangNhap || "Bác sĩ"} | ${phong?.tenPhong || "Đang tải phòng khám"}`,
        subtitle: phong?.khoa ? `Khoa/phòng: ${phong.khoa}` : "",
        // Phòng làm việc nằm trên thanh header để nhường chiều cao cho phiếu khám.
        actions: (
          <>
            <CtReview />
            <label className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white/90">
              <span className="hidden whitespace-nowrap xl:inline">Phòng làm việc</span>
              <select
                value={idPhong || ""}
                aria-label="Phòng làm việc"
                title={permission.canEdit ? "Chế độ thao tác" : "Chế độ xem"}
                onChange={(event) => chooseRoom(phongList.find((room) => room.idPhong === Number(event.target.value)))}
                className="min-w-0 max-w-[360px] rounded-md border border-white/30 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-white/60"
              >
                {phongList.map((item) => (
                  <option key={item.idPhong} value={item.idPhong}>
                    {[item.maPhong, item.tenPhong, item.khoa].filter(Boolean).join(" - ")}
                    {" · "}{item.idPhong === idPhong ? counts.choKham : waiting[item.idPhong] ?? "…"} chờ
                  </option>
                ))}
              </select>
            </label>
            {!permission.canEdit && (
              <span className="whitespace-nowrap rounded-md bg-white/15 px-2 py-1 text-xs font-bold text-white">Chế độ xem</span>
            )}
          </>
        ),
      }}
    >
      <div className="flex h-full min-h-0 flex-col bg-slate-100 px-4 pb-4 pt-3">
        <div className="h-1 shrink-0 rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500" />

        <div className="flex min-h-0 flex-1 gap-4 pt-3">
          <PatientList
            list={currentList}
            filter={filter}
            setFilter={setFilter}
            selected={selected}
            onSelect={handleSelectPatient}
            counts={counts}
            loadingId={selectingId}
            refreshing={checkingRooms || refreshing}
            onRefresh={refreshRooms}
          />

          <div className="flex min-h-0 flex-1 min-w-0 flex-col">
            <ResultForm
              selected={selected}
              idBacSi={idBacSi}
              idPhong={idPhong}
              modalOpen={openKeDon || openChiDinh || Boolean(examServiceVisitId)}
              donThuoc={donThuoc}
              permission={permission}
              onOpenKeDon={handleOpenKeDon}
              onOpenChiDinh={handleOpenChiDinh}
              onOpenExamServices={() => setExamServiceVisitId(selected.id)}
              examServiceLoading={selectingId === selected?.id}
              refresh={async () => {
                await refreshLists();
                if (selected?.id) await fetchDonTheoLanKham(selected.id, setDonThuoc);
                if (selected?.idBenhNhan) fetchLichSuKham(selected.idBenhNhan, setLichSu);
              }}
              onReloadSelected={refreshSelected}
            />
          </div>

          <LichSuKham list={lichSu} selectedId={selected?.id} onSelect={handleSelectHistory} />
        </div>
      </div>

      {examServiceVisitId && (
        <ModalDichVuKham key={examServiceVisitId} visitId={examServiceVisitId} onClose={() => setExamServiceVisitId(null)} />
      )}

      {openChiDinh && (
        <ModalChiDinhDVKT
          open={openChiDinh}
          idLanKham={selected?.id}
          idBacSi={idBacSi}
          chanDoanSoBo={chanDoanSoBo}
          onClose={async (needRefresh, { chiDinhIds = [] } = {}) => {
            const currentId = selected?.id;
            setOpenChiDinh(false);
            if (needRefresh) {
              window.dispatchEvent(new CustomEvent("dvkt-updated", { detail: { printOrderIds: chiDinhIds } }));
              // Không tải lại lượt khám: form khám sẽ bị nạp lại và mất nội dung bác sĩ chưa lưu.
              if (currentId) await fetchDonTheoLanKham(currentId, setDonThuoc);
              await refreshLists();
            }
          }}
        />
      )}

      {openKeDon && (
        <ModalKeDonThuoc
          isOpen={openKeDon}
          onClose={() => setOpenKeDon(false)}
          idLanKham={selected?.id}
          idBenhNhan={selected?.idBenhNhan}
          idBacSi={idBacSi}
          clinicalContext={selected}
          onSaved={async () => {
            setOpenKeDon(false);
            await refreshLists();
            if (selected?.id) await fetchDonTheoLanKham(selected.id, setDonThuoc);
          }}
        />
      )}

      <ModalXacNhanHuy />
    </MainLayout>
  );
}
