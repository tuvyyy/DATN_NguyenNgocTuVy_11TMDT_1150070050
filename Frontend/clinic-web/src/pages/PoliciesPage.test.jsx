import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import PoliciesPage from "./PoliciesPage";

jest.mock("axios", () => jest.fn());
jest.mock("react-router-dom", () => ({ Link: ({ children }) => <span>{children}</span> }), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });

const base = {
  quanTri: true, sanSang: true, homNay: "2026-10-01",
  items: [
    { ma: "CS01", ten: "Khám lại trong ngày", nghiepVu: "Tiếp đón", quyTac: "BR01", dangApDung: true, choPhepTat: true, phienBan: 4 },
    { ma: "CS04", ten: "Đủ kết quả mới kết luận", nghiepVu: "Khám bệnh", dangApDung: true },
  ],
};
beforeEach(() => axios.mockReset());

test("nhân viên tìm không dấu, không thấy lịch sử và cấu hình", async () => {
  axios.mockResolvedValue({ data: { ...base, quanTri: false } });
  render(<PoliciesPage staff />);
  fireEvent.change(await screen.findByLabelText("Tìm chính sách"), { target: { value: "du ket qua" } });
  expect(screen.getByText("CS04")).not.toBeNull();
  expect(screen.queryByText("CS01")).toBeNull();
  expect(screen.queryByText("Chỉnh sửa")).toBeNull();
  expect(screen.queryByText("Lịch sử thay đổi")).toBeNull();
});

test("không gửi lý do trống và giữ dữ liệu khi phiên bản bị thay đổi", async () => {
  axios.mockResolvedValueOnce({ data: base }).mockRejectedValueOnce({ response: { status: 409, data: { message: "Hãy tải lại" } } });
  render(<PoliciesPage />);
  fireEvent.click(await screen.findByText("Chỉnh sửa"));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "false" } });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "   " } });
  fireEvent.click(screen.getByText("Lưu thay đổi"));
  expect(axios).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Tạm dừng" } });
  fireEvent.click(screen.getByText("Lưu thay đổi"));
  await screen.findByText("Hãy tải lại");
  expect(screen.getByRole("textbox").value).toBe("Tạm dừng");
  expect(axios.mock.calls[1][0].data).toEqual({ dangApDung: false, ngayHieuLuc: base.homNay, lyDo: "Tạm dừng", phienBan: 4 });
});

test("chỉ khởi tạo khi quản trị viên xác nhận", async () => {
  axios.mockResolvedValueOnce({ data: { ...base, sanSang: false } }).mockResolvedValueOnce({}).mockResolvedValueOnce({ data: base });
  render(<PoliciesPage />);
  const install = await screen.findByText("Kích hoạt cấu hình");
  fireEvent.click(install);
  fireEvent.click(screen.getByText("Để sau"));
  expect(axios).toHaveBeenCalledTimes(1);
  fireEvent.click(install);
  fireEvent.click(screen.getByText("Xác nhận kích hoạt"));
  await waitFor(() => expect(screen.queryByText("Kích hoạt cấu hình")).toBeNull());
  expect(axios.mock.calls[1][0].method).toBe("POST");
  expect(axios.mock.calls[1][0].url.endsWith("/khoi-tao")).toBe(true);
});

test("bộ lọc đổi chi tiết và khóa chính sách cố định", async () => {
  axios.mockResolvedValue({ data: base });
  render(<PoliciesPage />);
  fireEvent.click(await screen.findByText("Bộ lọc"));
  fireEvent.change(screen.getByLabelText("Nghiệp vụ"), { target: { value: "Khám bệnh" } });
  expect(screen.getByRole("heading", { name: "Đủ kết quả mới kết luận" })).not.toBeNull();
  expect(screen.queryByText("Chỉnh sửa")).toBeNull();
  fireEvent.click(screen.getByText("Xóa bộ lọc"));
  expect(screen.getByText("Chỉnh sửa")).not.toBeNull();
});

test("xem lịch sử của chính sách đã chọn", async () => {
  axios.mockResolvedValueOnce({ data: base }).mockResolvedValueOnce({ data: [] });
  render(<PoliciesPage />);
  fireEvent.click(await screen.findByText("CS04"));
  fireEvent.click(screen.getByText("Lịch sử thay đổi"));
  await screen.findByText("Chưa có thay đổi cho CS04.");
  expect(axios.mock.calls[1][0].url.endsWith("/CS04/lich-su")).toBe(true);
});

test("hủy lịch giữ trạng thái hiện hành và yêu cầu lý do", async () => {
  const next = { ...base.items[0], ngayCho: "2026-10-02", giaTriCho: false };
  axios.mockResolvedValueOnce({ data: { ...base, items: [next] } })
    .mockResolvedValueOnce({ data: { message: "Đã hủy lịch" } }).mockResolvedValueOnce({ data: base });
  render(<PoliciesPage />);
  fireEvent.click(await screen.findByText("Chỉnh sửa"));
  fireEvent.click(screen.getByText("Hủy lịch này"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Duy trì lịch khám" } });
  fireEvent.click(screen.getByText("Hủy lịch thay đổi"));
  await screen.findByText("Đã hủy lịch");
  expect(axios.mock.calls[1][0].data).toEqual({ dangApDung: true, ngayHieuLuc: base.homNay, lyDo: "Duy trì lịch khám", phienBan: 4 });
});

test.each([
  [401, "Phiên đăng nhập không còn hiệu lực"],
  [403, "Tài khoản không có quyền"],
  [404, "Máy chủ chưa có API Chính sách"],
  [500, "HTTP 500"],
])("phân biệt HTTP %i với lỗi kết nối và tải lại được", async (status, message) => {
  axios.mockRejectedValueOnce({ response: { status } }).mockResolvedValueOnce({ data: base });
  render(<PoliciesPage />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain(message);
  fireEvent.click(screen.getByText("Thử lại"));
  await screen.findByText("CS01");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("tra cứu bằng phiên chỉ lưu trong sessionStorage", async () => {
  sessionStorage.setItem("token", "policy-session-test");
  try {
    axios.mockResolvedValue({ data: base });
    render(<PoliciesPage staff />);
    await screen.findByText("CS01");
    expect(axios.mock.calls[0][0].headers.Authorization).toBe("Bearer policy-session-test");
  } finally {
    sessionStorage.removeItem("token");
  }
});
