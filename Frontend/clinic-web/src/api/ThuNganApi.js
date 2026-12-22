import { API_ORIGIN } from "./apiBase";
import axios from "axios";

const API_BASE = `${API_ORIGIN}/api/HoaDon`;

const getAuthToken = () => {
  const direct = localStorage.getItem("access_token") || localStorage.getItem("token") || localStorage.getItem("jwt");
  if (direct) return direct;
  try {
    const user = JSON.parse(localStorage.getItem("userInfo") || "{}");
    return user.accessToken || user.token || user.jwt || user.access_token || "";
  } catch {
    return "";
  }
};

const getAuthHeaders = () => {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const cancelExamFee = async (id, lyDo) => {
  const res = await axios.patch(`${API_BASE}/${id}/huy-phi-kham`, { lyDo }, { headers: getAuthHeaders() });
  return res.data;
};

export const getMedicinePrescriptions = async (search, page, signal) => {
  const res = await axios.get(`${API_BASE}/don-thuoc`, {
    params: { search, page },
    headers: getAuthHeaders(),
    signal,
  });
  return res.data;
};

export const createMedicineInvoice = async (idDonThuoc, signal) => {
  const res = await axios.post(`${API_BASE}/tao-hoa-don-thuoc`, { idDonThuoc }, {
    headers: getAuthHeaders(),
    signal,
  });
  return res.data;
};

// ================== DANH SÁCH CHỜ THANH TOÁN ==================
export const getWaitingPatients = async (type = "") => {
  try {
    const res = await axios.get(`${API_BASE}/benh-nhan-cho-thanh-toan`, {
      params: { loai: type || "" },
      headers: getAuthHeaders(),
    });
    return res.data;
  } catch (err) {
    console.error("❌ Lỗi khi lấy danh sách bệnh nhân:", err);
    return [];
  }
};

export const getInvoicePage = async (params, signal) => {
  const res = await axios.get(`${API_BASE}/benh-nhan-cho-thanh-toan`, {
    params,
    headers: getAuthHeaders(),
    signal,
  });
  return res.data;
};

// ================== XEM CHI TIẾT HÓA ĐƠN ==================
export const getBillDetail = async (idOrCode) => {
  try {
    if (!idOrCode) return null;
    const url = `${API_BASE}/ma/${idOrCode}`;
    const res = await axios.get(url, {
      headers: getAuthHeaders(),
    });
    return res.data;
  } catch (err) {
    console.error("❌ Lỗi khi lấy chi tiết hóa đơn:", err);
    return null;
  }
};
// ================== TẠO URL THANH TOÁN VNPAY ==================
export const getVnpayPaymentUrl = async (maHoaDon) => {
  try {
    const res = await axios.post(
      `${API_ORIGIN}/api/Vnpay/CreatePaymentUrl`,
      null,
      {
        params: { maHd: maHoaDon },
        headers: getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {},
      }
    );

    return res.data; // { paymentUrl: "https://..." }
  } catch (err) {
    console.error("❌ Lỗi tạo URL thanh toán VNPay:", err);
    return null;
  }
};

export const cancelVnpayPending = async (maHoaDon) => {
  const token = getAuthToken();
  const res = await axios.patch(
    `${API_ORIGIN}/api/Vnpay/CancelPending/${encodeURIComponent(maHoaDon)}`,
    null,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
  );
  return res.data;
};

// ================== XÁC NHẬN THANH TOÁN ==================
export const confirmPayment = async (idOrCode, idThuNgan, hinhThucThanhToan = "TIEN_MAT") => {
  try {
    const token = getAuthToken();
    const isStringCode = typeof idOrCode === "string";
    const url = isStringCode
      ? `${API_BASE}/xac-nhan-thanh-toan/ma/${idOrCode}`
      : `${API_BASE}/xac-nhan-thanh-toan/${idOrCode}`;
    const res = await axios.put(
  url,
  { idThuNgan, hinhThucThanhToan },
  {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  }
);

    return res.data;
  } catch (err) {
    console.error("❌ Lỗi khi xác nhận thanh toán:", err);
    throw err;
  }
};

// ================== IN PHIẾU THU ==================
export const getReceipt = async (idOrCode,pdf=false) => {
  try {
    if (!idOrCode) return null;
    const isStringCode =
      typeof idOrCode === "string" && !/^\d+$/.test(idOrCode.trim());
    const url = isStringCode
      ? `${API_BASE}/phieu-thu/ma/${idOrCode}`
      : `${API_BASE}/phieu-thu/${idOrCode}`;
    const res = await axios.get(url, {
      ...(pdf?{params:{pdf:true},responseType:"blob"}:{}),
      headers: getAuthHeaders(),
    });
    return res.data;
  } catch (err) {
    console.error("❌ Lỗi khi lấy phiếu thu:", err);
    return null;
  }
};
