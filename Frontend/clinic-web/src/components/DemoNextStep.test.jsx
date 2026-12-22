import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DemoNextStep from "./DemoNextStep";
import { runDemoMiddleSteps } from "../utils/demoAutoRun";
import { DEMO_STEPS, demoStepFromUrl, finishDemoStep, readDemoStep, readDemoVisit, setDemoFlow } from "../utils/demoFlow";

jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, key) => key === "__esModule" ? true : () => null,
}), { virtual: true });

jest.mock("../utils/demoAutoRun", () => ({
  ...jest.requireActual("../utils/demoAutoRun"),
  runDemoMiddleSteps: jest.fn(),
}));
jest.mock("axios", () => ({ __esModule: true, default: {} }));

afterEach(() => sessionStorage.clear());

test("Không hiện nút khi không đăng nhập qua menu trình diễn", () => {
  render(<DemoNextStep />);
  act(() => finishDemoStep("reception"));
  expect(screen.queryByRole("button")).toBeNull();
});

test("Xong tiếp đón thì hiện nút sang bác sĩ, thu nhỏ rồi mở lại được", () => {
  setDemoFlow(true);
  render(<DemoNextStep />);
  expect(screen.queryByRole("button")).toBeNull();
  act(() => finishDemoStep("reception"));
  expect(screen.getByRole("button", { name: /Đã xong tiếp đón.*Bác sĩ khám/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Thu nhỏ nút chuyển bước" }));
  expect(screen.queryByRole("button", { name: /Bác sĩ khám/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Mở lại nút chuyển bước" }));
  expect(screen.getByRole("button", { name: /Đã xong tiếp đón.*Bác sĩ khám/ })).toBeTruthy();

  // Xong bước mới thì nút tự bung ra.
  fireEvent.click(screen.getByRole("button", { name: "Thu nhỏ nút chuyển bước" }));
  act(() => finishDemoStep("concluded"));
  expect(screen.getByRole("button", { name: /Quản trị xem dự báo/ })).toBeTruthy();
});

test.each([
  ["reception", "bac-si"], ["examService", "thu-ngan"], ["order", "thu-ngan"], ["paidExam", "bac-si"],
  ["paidOrder", "ky-thuat-vien"], ["ctApproved", "doc-ct"], ["ctConfirmed", "gui-ket-qua"],
  ["resultSent", "doc-ket-qua"], ["concluded", "du-bao"],
])("Sau %s chuyển sang %s", (done, next) => {
  setDemoFlow(true);
  finishDemoStep(done);
  const { url } = readDemoStep();
  expect(url).toBe(`/login?buoc=${next}`);
  expect(demoStepFromUrl(url.split("?")[1])).toBe(DEMO_STEPS[next]);
});

test("Bỏ qua bước lạ trên đường dẫn", () => {
  expect(demoStepFromUrl("?buoc=constructor")).toBeNull();
  expect(demoStepFromUrl("")).toBeNull();
});

test("Nhớ bệnh nhân vừa tiếp đón đến khi kết luận xong", () => {
  setDemoFlow(true);
  finishDemoStep("reception", { idLanKham: 9, idPhong: 2 });
  setDemoFlow(true); // đăng nhập vai kế tiếp
  expect(readDemoVisit()).toEqual({ idLanKham: 9, idPhong: 2 });
  finishDemoStep("concluded");
  expect(readDemoVisit()).toBeNull();
});

test("Chỉ định CT xong thì chạy nhanh các vai giữa và mở kết quả", async () => {
  runDemoMiddleSteps.mockResolvedValueOnce();
  const onUpdated = jest.fn();
  window.addEventListener("dvkt-updated", onUpdated);
  setDemoFlow(true);
  render(<DemoNextStep />);
  act(() => finishDemoStep("order", { idLanKham: 9, orders: [{ id: 51, name: "CT Scan ngực" }] }));
  expect(screen.getByRole("button", { name: /Thu ngân thu tiền/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Chạy nhanh/ }));
  await waitFor(() => expect(onUpdated).toHaveBeenCalled());
  expect(runDemoMiddleSteps.mock.calls[0][0].idLanKham).toBe(9);
  expect(onUpdated.mock.calls[0][0].detail).toEqual({ showResults: true });
  expect(screen.queryByRole("button")).toBeNull();
  window.removeEventListener("dvkt-updated", onUpdated);
});
