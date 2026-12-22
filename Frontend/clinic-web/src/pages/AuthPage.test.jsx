import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AuthPage from "./AuthPage";

const mockNavigate = jest.fn();
jest.mock("axios", () => ({ post: jest.fn() }));
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: "/login" }),
}), { virtual: true });
jest.mock("react-toastify", () => ({ toast: { success: jest.fn() } }));
jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, key) => key === "__esModule" ? true : () => null,
}), { virtual: true });

beforeEach(() => {
  jest.clearAllMocks();
  axios.post.mockResolvedValue({
    status: 200,
    data: { message: "Đăng nhập thành công", token: "test-token" },
  });
});

afterEach(() => localStorage.clear());

function selectRole(label) {
  const { container } = render(<AuthPage />);
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập nhanh theo vai trò" }));
  fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(label) }));
  return within(container.querySelector(".sign-in-container"));
}

test.each([
  ["Admin", "admin@example.com", "/admin"],
  ["Bác sĩ", "doctor1", "/bac-si"],
  ["Lễ tân", "recep1", "/tiep-don/nhap"],
  ["Thu ngân", "cashier1", "/thu-ngan"],
  ["Đọc CT", "doctor2", "/bac-si"],
  ["Kỹ thuật viên", "doctor1", "/can-lam-sang"],
])("Chọn %s chỉ điền thông tin, chờ bấm Đăng nhập", async (role, username, path) => {
  const login = selectRole(role);
  expect(login.queryByRole("menu")).toBeNull();
  expect(login.getByPlaceholderText("VD: NV001").value).toBe(username);
  const password = login.getByPlaceholderText("Nhập mật khẩu").value;
  expect(password).not.toBe("");
  expect(axios.post).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();

  fireEvent.click(login.getByRole("button", { name: "Đăng nhập" }));
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/Auth\/login$/), {
    TenDangNhap: username, MatKhau: password,
  });
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(path));
});

test("Đổi mã nhân viên sau khi chọn vai trò sẽ bỏ điều hướng theo vai trò cũ", async () => {
  const login = selectRole("Admin");
  fireEvent.change(login.getByPlaceholderText("VD: NV001"), { target: { value: "other" } });
  fireEvent.click(login.getByRole("button", { name: "Đăng nhập" }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/dashboard"));
});

test("Đường dẫn chuyển bước điền sẵn tài khoản và mở đúng trang kế tiếp", async () => {
  window.history.pushState({}, "", "/login?buoc=du-bao");
  const { container } = render(<AuthPage />);
  const login = within(container.querySelector(".sign-in-container"));
  expect(login.getByPlaceholderText("VD: NV001").value).toBe("admin@example.com");
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.click(login.getByRole("button", { name: "Đăng nhập" }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/admin/du-bao?kich-ban=ket-qua"));
  window.history.pushState({}, "", "/login");
});
