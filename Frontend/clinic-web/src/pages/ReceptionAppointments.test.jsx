import React from "react";
import { webcrypto } from "crypto";
import { fireEvent, render, screen } from "@testing-library/react";
import { createAppointmentV2, listAppointmentsV2, lookupPatientV2 } from "../api/TiepDonApi";
import ReceptionAppointments from "./ReceptionAppointments";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children }) => <a href={to}>{children}</a>,
  useSearchParams: () => [new URLSearchParams("date=2026-11-28")],
}), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../layouts/MainLayout", () => ({ children }) => <main>{children}</main>);
jest.mock("../hooks/UsePermission", () => ({ usePermission: () => ({ canAdd: true, canView: true, loading: false }) }));
jest.mock("../api/TiepDonApi", () => ({
  createAppointmentV2: jest.fn(),
  listAppointmentsV2: jest.fn(),
  lookupPatientV2: jest.fn(),
}));

const date = "2026-11-28";
const patient = { id: 4, hoTen: "Bệnh nhân kiểm thử", maBn: "BN04" };
const appointment = { id: 9, maDatLich: "LH-TEST", ngay: date, gioBatDau: "09:00:00", benhNhan: patient };
const page = (items) => ({ status: 200, data: { items, today: date, total: items.length, page: 1, totalPages: 1 } });

beforeAll(() => {
  Object.defineProperty(window, "crypto", { configurable: true, value: webcrypto });
});

beforeEach(() => {
  jest.resetAllMocks();
});

test("tạo lịch cho bệnh nhân đã tra cứu và mở đúng màn check-in", async () => {
  listAppointmentsV2
    .mockResolvedValueOnce(page([]))
    .mockResolvedValue(page([{ ...appointment, trangThai: "DA_DAT", canCheckIn: true }]));
  lookupPatientV2.mockResolvedValue({ status: 200, data: { exists: true, patient } });
  createAppointmentV2.mockResolvedValue({ status: 201, data: appointment });
  render(<ReceptionAppointments />);

  expect(await screen.findByText(/Chưa có lịch hẹn/)).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tạo lịch hẹn" }));
  expect(screen.getByRole("button", { name: "Lưu lịch hẹn" }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Mã hoặc số tra cứu"), { target: { value: "BN04" } });
  fireEvent.click(screen.getByRole("button", { name: "Tìm bệnh nhân" }));
  expect(await screen.findByText(patient.hoTen)).not.toBeNull();
  fireEvent.change(screen.getByLabelText("Giờ hẹn"), { target: { value: "09:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu lịch hẹn" }));

  expect((await screen.findByRole("link", { name: "Check-in" })).getAttribute("href")).toBe("/tiep-don/nhap?appointmentId=9");
  expect(createAppointmentV2).toHaveBeenCalledWith({
    idBenhNhan: 4,
    ngay: date,
    gioBatDau: "09:00:00",
    gioKetThuc: null,
    requestId: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
  });
});

test("lịch đã check-in mở đúng lượt khám với mã hồ sơ đã lưu", async () => {
  listAppointmentsV2.mockResolvedValue(page([{ ...appointment, trangThai: "DA_CHECKIN", canCheckIn: false, idHoSo: 17, maHs: "HS17" }]));
  render(<ReceptionAppointments />);

  expect((await screen.findByRole("link", { name: "Mở lượt khám" })).getAttribute("href")).toBe("/tiep-don/nhap?encounterId=17");
  expect(screen.queryByRole("link", { name: "Check-in" })).toBeNull();
});
