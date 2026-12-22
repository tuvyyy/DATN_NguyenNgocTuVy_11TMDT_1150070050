import { API_ORIGIN } from "../api/apiBase";
import axios from "axios";
import { DEMO_PASS, DEMO_USERNAMES } from "./demoAccounts";
import { createDemoCtResult, createDemoIndicatorValue, createDemoSummary, evaluateIndicator, indicatorLine } from "./demoFill";

const API = `${API_ORIGIN}/api`;

export const AUTO_RUN_STEPS = [
  { id: "pay", label: "Thu ngân thu tiền mặt" },
  { id: "perform", label: "Kỹ thuật viên thực hiện, nhập và duyệt kết quả" },
  { id: "review", label: "Bác sĩ đọc CT xác nhận" },
  { id: "send", label: "Gửi kết quả về phòng khám" },
];

// Only CT results wait for a second doctor. Orders without the flag come from before other services were supported.
export const isCtOrder = (order) => order.ct !== false;
export const needsCtReview = (orders) => orders.some(isCtOrder);

// Enters a normal result for a service other than CT, with its indicators when it has any.
async function enterDemoResult(id, name, headers) {
  const { data } = await axios.get(`${API}/ktv/dvkt/ketqua/full/${id}`, { headers });
  const values = (data.chiTieus || []).map((item) => {
    const giaTri = createDemoIndicatorValue(item.gioiHanThap, item.gioiHanCao);
    return { ...item, giaTri, danhGia: evaluateIndicator(giaTri, item.gioiHanThap, item.gioiHanCao) };
  });
  const ketQuaText = values.map((item) => indicatorLine(item.tenChiTieu, item.giaTri, item.donVi, item.danhGia)).join("\n")
    || createDemoSummary(name);
  const { data: saved } = await axios.post(`${API}/ktv/dvkt/ketqua`, { idChiDinhDVKT: id, ketQuaText, fileUrl: null }, { headers });
  for (const { chiTieuId, giaTri, danhGia } of values) {
    await axios.post(`${API}/ktv/dvkt/ketqua/chitiet`, { idKetQua: saved.id, idChiTieu: chiTieuId, giaTri, danhGia }, { headers });
  }
}

// Calls already made for one order, read from its row in the doctor's order list.
export function finishedCalls({ id, trangThai, trangThaiKetQua, trangThaiHienThi }) {
  const state = String(trangThai || "").toLowerCase();
  const result = String(trangThaiKetQua || "").toLowerCase();
  const approved = result === "approved" || result === "sent";
  const calls = [];
  if (["processing", "done", "sent"].includes(state)) calls.push("nhan");
  if (["completed", "approved", "sent"].includes(result)) calls.push("ketqua");
  if (["done", "sent"].includes(state)) calls.push("hoanthanh");
  if (approved) calls.push("duyet");
  if (approved && trangThaiHienThi !== "Chờ bác sĩ xác nhận CT") calls.push("review");
  if (state === "sent") calls.push("send");
  return calls.map((call) => `${call}-${id}`);
}

// Signs in one demo role and returns the same user record the login screen stores.
export async function signInDemo(role) {
  const { data } = await axios.post(`${API}/Auth/login`, { TenDangNhap: DEMO_USERNAMES[role], MatKhau: DEMO_PASS });
  return { userId: data.userId, tenDangNhap: data.tenDangNhap, roles: data.roles || [], accessToken: data.token || "" };
}

// Performs the middle roles through the same endpoints as their screens, each with its own demo account.
// Tokens stay in memory, so the doctor who is signed in keeps their session.
// `done` remembers finished calls, so a retry continues from the one that failed.
// Steps already done by hand on the real screens are skipped too.
export async function runDemoMiddleSteps({ idLanKham, orders }, { done = new Set(), onStep, pause = 600 } = {}) {
  const sessions = {};
  const signIn = async (role) => {
    if (!sessions[role]) {
      const user = await signInDemo(role);
      sessions[role] = { userId: user.userId, headers: { Authorization: `Bearer ${user.accessToken}` } };
    }
    return sessions[role];
  };
  const once = async (key, action) => {
    if (done.has(key)) return;
    await action();
    done.add(key);
  };
  const step = async (id, action) => {
    onStep?.(id);
    await once(id, action);
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
  };

  const { headers: doctorHeaders } = await signIn("technician");
  const { data: rows } = await axios.get(`${API}/bacsi/dvkt/lankham/${idLanKham}`, { headers: doctorHeaders });
  const current = (Array.isArray(rows) ? rows : []).filter((row) => orders.some(({ id }) => Number(id) === Number(row.id)));
  current.forEach((row) => finishedCalls(row).forEach((call) => done.add(call)));
  if (current.length === orders.length && current.every((row) => row.daThanhToan)) done.add("pay");

  await step("pay", async () => {
    const { userId, headers } = await signIn("cashier");
    const { data } = await axios.get(`${API}/HoaDon/benh-nhan-cho-thanh-toan`, {
      params: { loai: "DVKT", status: "CHUA_THANH_TOAN", page: 1, pageSize: 100 }, headers,
    });
    const bill = (data.items || []).find((item) => Number(item.idLanKham) === Number(idLanKham));
    if (!bill) throw new Error("Không tìm thấy hóa đơn cận lâm sàng chưa thu của bệnh nhân này.");
    await axios.put(`${API}/HoaDon/xac-nhan-thanh-toan/ma/${encodeURIComponent(bill.maHd)}`,
      { idThuNgan: userId, hinhThucThanhToan: "TIEN_MAT" }, { headers });
  });

  await step("perform", async () => {
    const { headers } = await signIn("technician");
    const reviewer = needsCtReview(orders) ? await signIn("ctReviewer") : null;
    for (const order of orders) {
      const { id, name } = order;
      const patch = (action) => once(`${action}-${id}`, () => axios.patch(`${API}/ktv/dvkt/${action}/${id}`, null, { headers }));
      await patch("nhan");
      await once(`ketqua-${id}`, () => {
        if (!isCtOrder(order)) return enterDemoResult(id, name, headers);
        const { ct, summary } = createDemoCtResult(name, [{ id: reviewer.userId }], "binh_thuong");
        return axios.post(`${API}/ktv/dvkt/ketqua`, { idChiDinhDVKT: id, ketQuaText: summary, fileUrl: null, ...ct }, { headers });
      });
      await patch("hoanthanh");
      await patch("duyet");
    }
  });

  const ctOrders = orders.filter(isCtOrder);
  if (ctOrders.length) await step("review", async () => {
    const { headers } = await signIn("ctReviewer");
    if (ctOrders.every(({ id }) => done.has(`review-${id}`))) return;
    const { data: queue } = await axios.get(`${API}/ct-review`, { headers });
    for (const { id } of ctOrders) {
      await once(`review-${id}`, async () => {
        const item = queue.find((row) => Number(row.id) === Number(id));
        if (!item) throw new Error("Chưa thấy phiếu CT trong danh sách chờ bác sĩ đọc xác nhận.");
        await axios.patch(`${API}/ct-review/${id}`, { nhapLuc: item.nhapLuc }, { headers });
      });
    }
  });

  await step("send", async () => {
    const { headers } = await signIn("technician");
    for (const { id } of orders) {
      await once(`send-${id}`, () => axios.patch(`${API}/ktv/dvkt/send/${id}`, null, { headers }));
    }
  });
}

export function autoRunError(error) {
  const data = error?.response?.data;
  return (typeof data === "string" ? data : data?.message) || error?.message || "Có bước chưa chạy được.";
}
