import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DemoContinueCt from "./DemoContinueCt";
import { finishDemoStep, setDemoFlow } from "../utils/demoFlow";
import { runDemoMiddleSteps } from "../utils/demoAutoRun";

jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, key) => key === "__esModule" ? true : () => null,
}), { virtual: true });
jest.mock("react-toastify", () => ({ toast: { success: jest.fn() } }));
jest.mock("../utils/demoAutoRun", () => ({ AUTO_RUN_STEPS: [{ id: "pay", label: "Thu" }], autoRunError: String, runDemoMiddleSteps: jest.fn() }));

const ct = { id: 51, tenDvkt: "CT Scan sọ não", loaiKetQua: "CT", trangThai: "done" };
const button = () => screen.queryByRole("button", { name: /Chạy nhanh/ });
beforeEach(() => { sessionStorage.clear(); runDemoMiddleSteps.mockResolvedValue(); });

test("Tab mới không có dấu vết trình diễn vẫn chạy tiếp được ca CT đang dở", async () => {
  const updated = jest.fn();
  window.addEventListener("dvkt-updated", updated);
  render(<DemoContinueCt idLanKham={9} orders={[ct, { ...ct, id: 50, trangThai: "sent" }]} />);
  fireEvent.click(button());
  await waitFor(() => expect(updated).toHaveBeenCalled());
  expect(runDemoMiddleSteps.mock.calls[0][0]).toEqual({ idLanKham: 9, orders: [{ id: 51, name: "CT Scan sọ não" }] });
  window.removeEventListener("dvkt-updated", updated);
});

test.each([[[]], [[{ ...ct, trangThai: "sent" }]], [[ct, { ...ct, id: 52, loaiKetQua: "Xét nghiệm" }]]])("Không hiện khi không còn CT chờ hoặc có dịch vụ khác", (orders) => {
  render(<DemoContinueCt idLanKham={9} orders={orders} />);
  expect(button()).toBeNull();
});

test("Ẩn khi nút nổi đang có cùng chức năng", () => {
  setDemoFlow(true);
  render(<DemoContinueCt idLanKham={9} orders={[ct]} />);
  expect(button()).not.toBeNull();
  act(() => finishDemoStep("order", { idLanKham: 9, orders: [] }));
  expect(button()).toBeNull();
});
