import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import ThuNgan from "./ThuNgan";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => {
    const [params, setParams] = jest.requireActual("react").useState(() => new URLSearchParams());
    return [params, (next) => setParams(new URLSearchParams(next))];
  },
}), { virtual: true });
jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock("lucide-react", () => ({ AlertTriangle: () => null, CheckCircle2: () => null, MapPin: () => null, Search: () => null }), { virtual: true });
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));
jest.mock("../layouts/MainLayout", () => ({ children }) => <main>{children}</main>);

const newPrescription = { idDonThuoc: 12, benhNhan: "Bệnh nhân kiểm thử", maBenhNhan: "BN12", phongKham: "Phòng khám A" };
const billedPrescription = { idDonThuoc: 21, benhNhan: "Bệnh nhân có hóa đơn", maHd: "HDTHUOC-OLD" };

function openPrescriptions() {
  render(<ThuNgan />);
  fireEvent.click(screen.getByRole("button", { name: "Đơn thuốc" }));
}

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.setItem("access_token", "test-cashier-token");
  axios.get.mockImplementation((url) => Promise.resolve({
    data: url.endsWith("/don-thuoc") ? { items: [newPrescription, billedPrescription], page: 1, totalPages: 1 } : [],
  }));
});

afterEach(() => localStorage.removeItem("access_token"));

test("thu ngân lập hóa đơn một lần rồi mở chi tiết hóa đơn API trả về", async () => {
  let resolveInvoice;
  axios.post.mockImplementation(() => new Promise((resolve) => { resolveInvoice = resolve; }));
  openPrescriptions();

  fireEvent.click(await screen.findByRole("button", { name: "Lập hóa đơn thuốc" }));
  const pending = screen.getByRole("button", { name: "Đang lập hóa đơn…" });
  expect(pending.disabled).toBe(true);
  fireEvent.click(pending);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/tao-hoa-don-thuoc$/), { idDonThuoc: 12 },
    expect.objectContaining({ headers: { Authorization: "Bearer test-cashier-token" } }));

  await act(async () => resolveInvoice({ data: { maHd: "HDTHUOC-NEW", daTonTai: true } }));
  expect(mockNavigate).toHaveBeenCalledWith("/thu-ngan/detail/HDTHUOC-NEW", { state: { fromPrescriptions: true } });
});

test("đơn đã có hóa đơn hiện nút xem và mở hóa đơn cũ", async () => {
  openPrescriptions();

  const row = (await screen.findByText("Bệnh nhân có hóa đơn")).closest("tr");
  expect(within(row).queryByRole("button", { name: "Lập hóa đơn thuốc" })).toBeNull();
  fireEvent.click(within(row).getByRole("button", { name: "Xem hóa đơn" }));
  expect(mockNavigate).toHaveBeenCalledWith("/thu-ngan/detail/HDTHUOC-OLD", { state: { fromPrescriptions: true } });
  expect(axios.post).not.toHaveBeenCalled();
});

test("thu ngân tìm đơn trên API và có thể thử lại nếu lập hóa đơn lỗi", async () => {
  axios.post.mockRejectedValue({ response: { data: { message: "Không thể lập hóa đơn lúc này." } } });
  openPrescriptions();

  await screen.findByText("Phòng khám A");
  fireEvent.change(screen.getByRole("searchbox", { name: "Tìm đơn thuốc" }), { target: { value: " BN12 " } });
  fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/\/don-thuoc$/),
    expect.objectContaining({ params: { search: "BN12", page: 1 } })));
  fireEvent.click(await screen.findByRole("button", { name: "Lập hóa đơn thuốc" }));

  expect((await screen.findByRole("alert")).textContent).toBe("Không thể lập hóa đơn lúc này.");
  expect(screen.getByRole("button", { name: "Lập hóa đơn thuốc" }).disabled).toBe(false);
  expect(mockNavigate).not.toHaveBeenCalled();
});
