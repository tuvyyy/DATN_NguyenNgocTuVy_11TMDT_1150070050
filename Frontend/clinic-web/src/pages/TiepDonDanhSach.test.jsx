import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";
import { getEncounterListV2 } from "../api/TiepDonApi";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }) => <a href={typeof to === "string" ? to : "/"} {...props}>{children}</a>,
  useLocation: () => ({ pathname: "/tiep-don/danh-sach", search: "" }),
  useNavigate: () => jest.fn(),
}), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../layouts/MainLayout", () => ({ children }) => <main>{children}</main>);
jest.mock("../hooks/UsePermission", () => ({
  usePermission: () => ({ canView: true, canDelete: true, canExport: true, loading: false }),
}));
jest.mock("./ReceptionAppointments", () => () => null);
jest.mock("../api/TiepDonApi", () => ({
  cancelEncounterV2: jest.fn(),
  exportEncounterV2: jest.fn(),
  getEncounterListV2: jest.fn(),
  getExamTicketV2: jest.fn(),
  getEncounterTimelineV2: jest.fn(),
  getReceptionDictionariesV2: jest.fn(async () => ({})),
}));

Object.assign(global, { TextDecoder, TextEncoder });
const TiepDonDanhSach = require("./TiepDonDanhSach").default;

const row = (id, code) => ({
  id,
  maHs: code,
  trangThai: "CHO_KHAM",
  ngayTao: "2026-12-21T17:32:00",
  benhNhan: { idBenhNhan: id, maBn: code, hoTen: `Bệnh nhân ${code}` },
});
const page = (items) => ({ items, total: items.length, page: 1, pageSize: 2000, totalPages: 1, status: 200, error: "" });

test("a slow unfiltered load cannot overwrite the keyword search result", async () => {
  const allRows = [row(1, "DEMO-SHOW-A"), row(2, "DEMO-SHOW-B"), row(3, "DEMO-SHOW-C")];
  const pendingUnfiltered = [];
  getEncounterListV2.mockImplementation((query) => {
    if (query.keyword) return Promise.resolve(page(allRows.filter((x) => x.maHs.includes(query.keyword))));
    return new Promise((resolve) => pendingUnfiltered.push(() => resolve(page(allRows))));
  });

  render(<TiepDonDanhSach />);
  await waitFor(() => expect(pendingUnfiltered.length).toBeGreaterThan(0));

  fireEvent.change(screen.getByPlaceholderText(/Tìm họ tên, mã BN/), { target: { value: "DEMO-SHOW-A" } });
  await screen.findAllByText("Bệnh nhân DEMO-SHOW-A");

  await act(async () => { pendingUnfiltered.forEach((resolve) => resolve()); });

  expect(screen.queryAllByText("Bệnh nhân DEMO-SHOW-B")).toHaveLength(0);
  expect(screen.queryAllByText("Bệnh nhân DEMO-SHOW-C")).toHaveLength(0);
  expect(screen.getAllByText("Bệnh nhân DEMO-SHOW-A").length).toBeGreaterThan(0);
});
