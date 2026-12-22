import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DemoContinueCt from "./DemoContinueCt";
import { finishDemoStep, setDemoFlow } from "../utils/demoFlow";
import { runDemoMiddleSteps } from "../utils/demoAutoRun";

jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, key) => key === "__esModule" ? true : () => null,
}), { virtual: true });
jest.mock("react-toastify", () => ({ toast: { success: jest.fn() } }));
jest.mock("../utils/demoAutoRun", () => ({ ...jest.requireActual("../utils/demoAutoRun"), AUTO_RUN_STEPS: [{ id: "pay", label: "Thu" }], autoRunError: String, runDemoMiddleSteps: jest.fn() }));

const ct = { id: 51, tenDvkt: "CT Scan sọ não", loaiKetQua: "CT", trangThai: "done" };
const button = () => screen.queryByRole("button", { name: /Chạy nhanh/ });
beforeEach(() => { sessionStorage.clear(); runDemoMiddleSteps.mockReset(); runDemoMiddleSteps.mockResolvedValue(); });

test("Tab mới không có dấu vết trình diễn vẫn chạy tiếp được ca CT đang dở", async () => {
  const updated = jest.fn();
  window.addEventListener("dvkt-updated", updated);
  render(<DemoContinueCt idLanKham={9} orders={[ct, { ...ct, id: 50, trangThai: "sent" }]} />);
  fireEvent.click(button());
  await waitFor(() => expect(updated).toHaveBeenCalled());
  expect(runDemoMiddleSteps.mock.calls[0][0]).toEqual({ idLanKham: 9, orders: [{ id: 51, name: "CT Scan sọ não", ct: true }] });
  window.removeEventListener("dvkt-updated", updated);
});

test.each([[[]], [[{ ...ct, trangThai: "sent" }]]])("Không hiện khi không còn dịch vụ chờ", (orders) => {
  render(<DemoContinueCt idLanKham={9} orders={orders} />);
  expect(button()).toBeNull();
});

test("CT đã gửi rồi, chỉ định thêm điện tâm đồ thì chạy tiếp riêng dịch vụ mới", async () => {
  render(<DemoContinueCt idLanKham={9} orders={[{ ...ct, trangThai: "sent" }, { id: 52, tenDvkt: "Điện tâm đồ (ECG)", loaiKetQua: "Chẩn đoán hình ảnh", trangThai: "pending" }]} />);
  fireEvent.click(button());
  await waitFor(() => expect(runDemoMiddleSteps).toHaveBeenCalled());
  expect(runDemoMiddleSteps.mock.calls.at(-1)[0].orders).toEqual([{ id: 52, name: "Điện tâm đồ (ECG)", ct: false }]);
});

test("Ẩn khi nút nổi đang có cùng chức năng", () => {
  setDemoFlow(true);
  render(<DemoContinueCt idLanKham={9} orders={[ct]} />);
  expect(button()).not.toBeNull();
  act(() => finishDemoStep("order", { idLanKham: 9, orders: [] }));
  expect(button()).toBeNull();
});
