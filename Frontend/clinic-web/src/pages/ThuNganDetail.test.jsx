import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Swal from "sweetalert2";
import { cancelExamFee, getBillDetail } from "../api/ThuNganApi";
import ThuNganDetail from "./ThuNganDetail";

jest.mock("react-router-dom", () => ({
  useNavigate: () => jest.fn(),
  useParams: () => ({ maHoaDon: "HD-MAU" }),
  useLocation: () => ({}),
}), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../layouts/MainLayout", () => ({ children }) => <main>{children}</main>);
jest.mock("../api/ThuNganApi", () => ({ getBillDetail: jest.fn(), cancelExamFee: jest.fn() }));
jest.mock("../controllers/ThuNganController", () => ({}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

const fee = { id: 23, maHd: "HD-MAU", loaiHoaDon: "KHAM", tongTien: 120000,
  trangThai: "CHO_THANH_TOAN", canThanhToan: true, canHuyPhiKham: true, chiTiet: [] };
const cancelled = { ...fee, trangThai: "HUY", canThanhToan: false, canHuyPhiKham: false };
beforeEach(() => {
  jest.resetAllMocks();
  localStorage.setItem("userInfo", JSON.stringify({ userId: 9 }));
});
afterEach(() => localStorage.removeItem("userInfo"));

test("giữ nguyên khi thu ngân đóng hộp thoại và yêu cầu lý do không rỗng", async () => {
  getBillDetail.mockResolvedValue(fee);
  Swal.fire.mockResolvedValue({ isConfirmed: false });
  render(<ThuNganDetail />);
  fireEvent.click(await screen.findByRole("button", { name: "Hủy phí khám" }));
  expect(Swal.fire.mock.calls[0][0].inputValidator("   ")).toBeTruthy();
  expect(cancelExamFee).not.toHaveBeenCalled();
});

test("hủy riêng phí khám, tải lại và khóa thu", async () => {
  getBillDetail.mockResolvedValueOnce(fee).mockResolvedValue(cancelled);
  Swal.fire.mockResolvedValueOnce({ isConfirmed: true, value: "  Đã đối chiếu  " });
  cancelExamFee.mockResolvedValue({});
  render(<ThuNganDetail />);
  fireEvent.click(await screen.findByRole("button", { name: "Hủy phí khám" }));
  await waitFor(() => expect(cancelExamFee).toHaveBeenCalledWith(23, "Đã đối chiếu"));
  expect((await screen.findByRole("button", { name: "Hóa đơn đã hủy" })).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Hủy phí khám" })).toBeNull();
});

test.each(["DA_THANH_TOAN", "DANG_THANH_TOAN", "CHO_THANH_TOAN"])(
  "ẩn thao tác khi máy chủ không cho hủy ở trạng thái %s", async (trangThai) => {
    getBillDetail.mockResolvedValue({ ...fee, trangThai, canHuyPhiKham: false });
    render(<ThuNganDetail />);
    await screen.findByText("HD-MAU");
    expect(screen.queryByRole("button", { name: "Hủy phí khám" })).toBeNull();
  }
);
