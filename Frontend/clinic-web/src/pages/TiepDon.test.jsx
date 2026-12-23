import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastContainer } from "react-toastify";
import { TextDecoder, TextEncoder } from "util";
import {
  getEncounterListV2,
  getReceptionAreasV2,
  getReceptionDictionariesV2,
  lookupPatientV2,
  saveEncounterV2, searchWardLocationsV2,
  upsertPatientV2,
} from "../api/TiepDonApi";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/tiep-don/nhap", search: "" }),
  useNavigate: () => mockNavigate,
}), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../layouts/MainLayout", () => ({ children }) => <main>{children}</main>);
jest.mock("../hooks/UsePermission", () => ({ usePermission: () => ({ canAdd: true, canView: true, loading: false }) }));
jest.mock("../api/TiepDonApi", () => ({
  getEncounterListV2: jest.fn(),
  getReceptionAreasV2: jest.fn(),
  getReceptionDictionariesV2: jest.fn(),
  lookupPatientV2: jest.fn(),
  saveEncounterV2: jest.fn(),
  searchWardLocationsV2: jest.fn(),
  upsertPatientV2: jest.fn(),
}));

Object.assign(global, { TextDecoder, TextEncoder });
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
const TiepDon = require("./TiepDon").default;

function renderReception() {
  render(
    <>
      <ToastContainer containerId="app-global" />
      <TiepDon viewMode="form" />
    </>
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  getEncounterListV2.mockResolvedValue({ items: [] });
  searchWardLocationsV2.mockResolvedValue({ ok: true, data: [] });
  getReceptionDictionariesV2.mockResolvedValue(null);
  getReceptionAreasV2.mockResolvedValue({ items: [
    { id: 1, tenKhu: "Khu A", counters: [{ id: 1, tenQuay: "Quầy 1" }] },
    { id: 2, tenKhu: "Khu B", counters: [{ id: 3, tenQuay: "Quầy 3" }] },
  ] });
  lookupPatientV2.mockResolvedValue({ status: 200, data: { exists: false } });
});

test.each(["nút lưu", "F4"])("điền bệnh nhân mẫu và lưu để chọn phòng qua %s", async (saveMethod) => {
  upsertPatientV2.mockResolvedValue({ status: 200, data: { patient: { id: 4, maBn: "BN04" } } });
  saveEncounterV2.mockResolvedValue({ status: 200, data: { encounter: { id: 9 } } });
  renderReception();

  fireEvent.click(await screen.findByText("Khu A", { exact: true }));
  fireEvent.click(await screen.findByRole("option", { name: "Khu B" }));
  fireEvent.click(screen.getByRole("button", { name: /Tạo bệnh nhân mẫu/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: /Bệnh nhân mới, đủ thông tin/ }));

  const fullName = screen.getByLabelText("Họ tên *").value;
  expect(fullName).toMatch(/^Mẫu - /);
  expect(screen.getByLabelText("CCCD *").value).toMatch(/^\d{12}$/);
  expect(screen.getByLabelText("Số điện thoại *").value).toMatch(/^\d{10}$/);
  expect(screen.getByLabelText("Lý do khám *").value).toBeTruthy();
  expect(upsertPatientV2).not.toHaveBeenCalled();
  expect(saveEncounterV2).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Lưu tiếp đón", exact: true })).toBeNull();

  if (saveMethod === "F4") {
    fireEvent.keyDown(window, { key: "F4" });
  } else {
    fireEvent.click(screen.getByRole("button", { name: "Lưu tiếp đón & chọn phòng khám" }));
  }
  await waitFor(() => {
    expect(upsertPatientV2).toHaveBeenCalledWith(expect.objectContaining({ ho_ten: fullName }));
    expect(saveEncounterV2).toHaveBeenCalledWith(expect.objectContaining({
      idBenhNhan: 4,
      thongTinTiepDon: expect.objectContaining({ idKhuTiepDon: 2, idQuayTiepDon: 3, nguonTiepNhan: "Trực tiếp", doiTuongThanhToan: "Tự phí" }),
      sinhHieu: expect.objectContaining({ nhipTim: expect.any(Number) }),
    }));
    expect(mockNavigate).toHaveBeenCalledWith("/tiep-don/chon-phong?encounterId=9");
  });
  expect(Object.keys(saveEncounterV2.mock.calls[0][0].thongTinTiepDon).some(key => key.startsWith("insurance"))).toBe(false);
});

test("Không hiển thị BHYT kể cả khi API trả danh mục cũ hoặc bấm F7", async () => {
  getReceptionDictionariesV2.mockResolvedValue({
    doiTuongThanhToan: ["Tự phí", "Bảo hiểm", "BHYT", "Công ty chi trả"],
  });
  renderReception();
  await screen.findByText("Khu A", { exact: true });
  fireEvent.keyDown(window, { key: "F7" });
  fireEvent.click(screen.getByText("Tự phí"));
  await screen.findByRole("option", { name: "Công ty chi trả" });
  expect(screen.queryAllByText(/BHYT|Bảo hiểm/i)).toHaveLength(0);
  expect(screen.queryByLabelText(/Số thẻ|Nơi đăng ký KCB/i)).toBeNull();
});

test("Mở và thu gọn thông tin bổ sung, dùng phím tắt để nhập dữ liệu", async () => {
  renderReception();
  await screen.findByText("Khu A", { exact: true });
  const toggle = screen.getByRole("button", { name: "Mở thông tin bổ sung" });
  fireEvent.click(toggle);
  const contact = screen.getByLabelText("Người liên hệ khẩn cấp");
  fireEvent.change(contact, { target: { value: "Người nhà" } });
  fireEvent.click(toggle);
  expect(screen.queryByLabelText("Người liên hệ khẩn cấp")).toBeNull();
  fireEvent.keyDown(window, { key: "F8" });
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Người liên hệ khẩn cấp")));
  expect(document.activeElement.value).toBe("Người nhà");
  fireEvent.keyDown(window, { key: "F9" });
  expect(document.activeElement).toBe(screen.getByLabelText("Nhiệt độ (°C)"));
});

test("giữ dữ liệu đang nhập đến khi người dùng xác nhận điền mẫu", async () => {
  renderReception();
  await screen.findByText("Khu A", { exact: true });
  const fullName = screen.getByLabelText("Họ tên *");
  fireEvent.change(fullName, { target: { value: "Bệnh nhân đang nhập" } });
  fireEvent.click(screen.getByRole("button", { name: /Tạo bệnh nhân mẫu/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: /Bệnh nhân mới, đủ thông tin/ }));
  expect(fullName.value).toBe("Bệnh nhân đang nhập");
  expect(screen.queryByText(/Bệnh nhân mới, đủ thông tin: /)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Điền mẫu" }));
  expect(fullName.value).toMatch(/^Mẫu - /);
  const message = await screen.findByText(/Bệnh nhân mới, đủ thông tin: /);
  expect(message.closest(".Toastify__toast-container--bottom-left")).not.toBeNull();
  expect(message.closest("main")).toBeNull();
});
