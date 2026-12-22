import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import DemoAutoPilot from "./DemoAutoPilot";
import DemoAutoRun from "./DemoAutoRun";
import { playPilot, preparePilot } from "../utils/demoPilot";
import { readDemoVisit } from "../utils/demoFlow";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("axios", () => ({ __esModule: true, default: {} }));
jest.mock("../utils/demoPilot", () => ({ ...jest.requireActual("../utils/demoPilot"), playPilot: jest.fn(), preparePilot: jest.fn() }));

const doctor = { userId: 5, tenDangNhap: "doctor1", accessToken: "tok-doctor" };
const cashier = { userId: 8, tenDangNhap: "cashier1", accessToken: "tok-cashier" };
const order = { idLanKham: 9, orders: [{ id: 51, name: "CT" }] };
// The overlay is attached outside <body>.
const overlay = () => within(document.documentElement);
const token = () => localStorage.getItem("access_token");

beforeEach(() => {
  localStorage.setItem("userInfo", JSON.stringify(doctor));
  localStorage.setItem("access_token", doctor.accessToken);
  preparePilot.mockResolvedValue({ total: 20000, weight: 1 });
});
afterEach(() => { localStorage.clear(); sessionStorage.clear(); jest.clearAllMocks(); });

function start() {
  const onUserChange = jest.fn();
  render(<><DemoAutoPilot onUserChange={onUserChange} /><DemoAutoRun order={order} onRunning={() => {}} onDone={() => {}} /></>);
  fireEvent.click(screen.getByRole("button", { name: /Xem chạy tự động/ }));
  return onUserChange;
}

test("Bấm Esc giữa chừng thì trả lại tài khoản và bệnh nhân của bác sĩ", async () => {
  playPilot.mockImplementation(async (_, { stage, enter }) => {
    await enter({ id: "pay", role: "Thu ngân", title: "Thu ngân thu tiền" }, cashier, "/thu-ngan");
    await stage.sleep(60000);
  });
  const onUserChange = start();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/thu-ngan"));
  expect(token()).toBe("tok-cashier");
  expect(overlay().getByText(/Bước 1\/5/)).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() => expect(overlay().queryByText(/Bước 1\/5/)).toBeNull());
  expect(token()).toBe("tok-doctor");
  expect(onUserChange).toHaveBeenLastCalledWith(doctor);
  expect(mockNavigate).toHaveBeenLastCalledWith("/bac-si");
  expect(readDemoVisit().idLanKham).toBe(9);
  expect(document.documentElement.className).toBe("");
});

test("Lỗi trước khi bắt đầu thì đứng yên ở màn bác sĩ", async () => {
  preparePilot.mockRejectedValue(new Error("Không tìm thấy hóa đơn"));
  start();
  await waitFor(() => expect(document.documentElement.className).toBe(""));
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(token()).toBe("tok-doctor");
});
