import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdminLayout from "../../layouts/AdminLayout";
import BaoCao from "../BaoCao";
import AdminReportsPage from "./AdminReportsPage";
import { usePermission } from "../../hooks/UsePermission";
import { getDoctorExaminations, getDoctorReport, getReportOptions, getReportSummary } from "../../api/BaoCaoApi";

let mockLocation = { pathname: "/admin/bao-cao", search: "" };

jest.mock("react-router-dom", () => {
  const React = require("react");
  return {
    useLocation: () => mockLocation,
    useNavigate: () => jest.fn(),
    Link: ({ to, children, ...props }) => React.createElement("a", { ...props, href: to }, children),
    Navigate: ({ to }) => React.createElement("div", { "data-testid": "redirect", "data-destination": to.pathname + to.search }),
    Outlet: () => React.createElement(require("./AdminReportsPage").default, { forecast: mockLocation.pathname === "/admin/du-bao" }),
  };
}, { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../../components/AdminFooter", () => () => null);
jest.mock("../../layouts/MainLayout", () => {
  const React = require("react");
  return ({ children }) => React.createElement("div", { "data-testid": "staff-layout" }, children);
});
jest.mock("../reports/VisitAnalytics", () => () => "analytics-content");
jest.mock("../../hooks/UsePermission", () => ({ usePermission: jest.fn() }));
jest.mock("../../api/BaoCaoApi", () => ({
  getDoctorReport: jest.fn(),
  getDoctorExaminations: jest.fn(),
  exportDoctorReport: jest.fn(),
  getReportOptions: jest.fn(),
  getReportSummary: jest.fn(),
  exportReportCsv: jest.fn(),
}));

const emptyDoctorReport = {
  from: "2026-01-01",
  to: "2026-12-04",
  totals: { completed: 0, patients: 0, lab: 0, labOrders: 0, prescriptions: 0, revenue: 0, demo: 0 },
  departmentCount: 0,
  doctorCount: 0,
  roomCount: 0,
  departmentOptions: [],
  doctorOptions: [],
  byDepartment: [],
  byDoctor: [],
  byMonth: [],
  byDisposition: [],
  byService: [],
  recentVisits: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockLocation = { pathname: "/admin/bao-cao", search: "" };
  usePermission.mockReturnValue({ canView: true, canExport: true, loading: false });
  getReportOptions.mockResolvedValue({
    reports: [
      { type: "doctor-department", label: "Báo cáo bác sĩ theo khoa" },
      { type: "visit-analytics", label: "Phân tích và dự báo lượt khám" },
    ],
    defaultFrom: "2026-01-01",
    defaultTo: "2026-12-04",
  });
  getDoctorReport.mockResolvedValue(emptyDoctorReport);
  getReportSummary.mockResolvedValue({ total: 3 });
});

test("admin report opens doctor-by-department report by default inside AdminLayout", async () => {
  render(<AdminLayout />);
  expect(screen.queryByTestId("staff-layout")).toBeNull();
  expect(screen.getByText("Quản trị phòng khám")).not.toBeNull();
  expect(screen.getByRole("link", { name: "Báo cáo bác sĩ" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Dự báo lượt khám" })).toHaveAttribute("href", "/admin/du-bao");
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });
  expect(screen.getByRole("heading", { name: "Báo cáo bác sĩ theo khoa" })).toBeVisible();
  expect(screen.queryByRole("combobox", { name: "Xem báo cáo" })).toBeNull();
  expect(screen.getByRole("button", { name: /Xuất Excel/i })).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Xuất file CSV" })).toBeNull();
  expect(getReportSummary).not.toHaveBeenCalled();

  const departmentTab = screen.getByRole("tab", { name: "Tổng hợp theo khoa" });
  const doctorTab = screen.getByRole("tab", { name: "Chi tiết theo bác sĩ" });
  departmentTab.focus();
  fireEvent.keyDown(departmentTab, { key: "ArrowRight" });
  expect(doctorTab.getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(doctorTab);
  expect(screen.getByRole("tabpanel", { name: "Chi tiết theo bác sĩ" })).not.toBeNull();
});

test("report dropdowns keep keyboard navigation and apply the selected filters", async () => {
  getDoctorReport.mockResolvedValue({
    ...emptyDoctorReport,
    departmentOptions: ["Khoa Nội"],
    doctorOptions: [{ id: 7, name: "Nguyễn Minh", code: "BS007" }],
  });
  render(<AdminReportsPage />);
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });
  const period = screen.getByRole("combobox", { name: "Kỳ báo cáo" });
  const filters = screen.getByRole("form", { name: "Bộ lọc báo cáo" });
  expect(filters.closest("header")).toContainElement(screen.getByRole("heading", { name: "Báo cáo bác sĩ theo khoa" }));
  expect(period).toHaveTextContent("Năm nay");
  expect(screen.queryByLabelText("Từ ngày")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Đến ngày")).not.toBeInTheDocument();

  fireEvent.click(period);
  const periods = screen.getByRole("listbox", { name: "Kỳ báo cáo" });
  expect(within(periods).getByRole("option", { name: "Năm nay" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(within(periods).getByRole("option", { name: "30 ngày qua" }));
  await waitFor(() => expect(getDoctorReport).toHaveBeenCalledTimes(2));
  const [{ fromDate, toDate }] = getDoctorReport.mock.calls[1];
  expect(Date.parse(toDate) - Date.parse(fromDate)).toBe(29 * 86400000);
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });

  fireEvent.keyDown(period, { key: "ArrowDown" });
  fireEvent.keyDown(period, { key: "End" });
  fireEvent.keyDown(period, { key: "Enter" });
  expect(period).toHaveTextContent("Tùy chỉnh");
  expect(period).toHaveFocus();
  fireEvent.click(screen.getByRole("combobox", { name: "Khoa" }));
  fireEvent.click(screen.getByRole("option", { name: "Khoa Nội" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Bác sĩ" }));
  fireEvent.click(screen.getByRole("option", { name: "Nguyễn Minh · BS007" }));
  expect(getDoctorReport).toHaveBeenCalledTimes(2);
  fireEvent.change(screen.getByLabelText("Từ ngày"), { target: { value: "2024-01-01" } });
  fireEvent.change(screen.getByLabelText("Đến ngày"), { target: { value: "2024-06-30" } });
  fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
  await waitFor(() => expect(getDoctorReport).toHaveBeenLastCalledWith(expect.objectContaining({
    fromDate: "2024-01-01", toDate: "2024-06-30",
    department: "Khoa Nội", doctorId: "7",
  }), expect.anything()));
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });
});

test("Google Sheets actions open together and Escape returns focus to their control", async () => {
  render(<AdminReportsPage />);
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });
  const trigger = screen.getByText("Google Sheets").closest("summary");
  const disclosure = trigger.closest("details");
  expect(disclosure).not.toHaveAttribute("open");
  fireEvent.click(trigger);
  expect(disclosure).toHaveAttribute("open");
  expect(within(disclosure).getByRole("button", { name: "Đồng bộ ngay" })).toBeEnabled();
  expect(within(disclosure).queryByRole("link")).toBeNull();
  const settings = within(disclosure).getByRole("button", { name: "Cài đặt đồng bộ Google Sheets" });
  settings.focus();
  fireEvent.keyDown(settings, { key: "Escape" });
  expect(disclosure).not.toHaveAttribute("open");
  expect(trigger).toHaveFocus();
});

test("combined examination tab keeps existing tabs and pages and searches detailed visits", async () => {
  const visit = {
    id: 41, department: "Khoa Nội", doctorId: 7, doctorName: "Nguyễn Minh", doctorCode: "BS007",
    patientName: "Lê An", patientCode: "BN001", recordCode: "HS001", room: "Phòng Nội 1",
    startedAt: "2026-12-04T08:25:00", completedAt: "2026-12-04T09:15:00", diagnosis: "Đau đầu",
    disposition: "Điều trị ngoại trú", labOrderCount: 1, hasPrescription: true, revenue: 100000,
  };
  getDoctorExaminations.mockImplementation(({ page, pageSize, keyword }) => Promise.resolve({
    total: keyword ? 0 : 26,
    page,
    pageSize,
    items: keyword ? [] : [{ ...visit, patientName: page === 1 ? visit.patientName : "Võ Bình" }],
  }));

  render(<AdminReportsPage />);
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });
  expect(screen.getAllByRole("tab")).toHaveLength(6);
  expect(getDoctorExaminations).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "BÁO CÁO KHÁM BỆNH" }));
  const table = await screen.findByRole("table", { name: "Chi tiết báo cáo khám bệnh" });
  expect(table.textContent).toContain("Khoa Nội");
  expect(table.textContent).toContain("Nguyễn Minh");
  expect(table.textContent).toContain("Lê An");
  expect(table.textContent).toContain("Phòng Nội 1");
  expect(table.textContent).toContain("04/12/2026 08:25");
  expect(table.textContent).toContain("04/12/2026 09:15");
  fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
  await screen.findByText("Võ Bình");
  expect(getDoctorExaminations).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 20 }), expect.anything());

  fireEvent.change(screen.getByRole("searchbox", { name: "Tìm lượt khám" }), { target: { value: "HS001" } });
  fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));
  await screen.findByText("Không có lượt khám hoàn thành phù hợp.");
  expect(getDoctorExaminations).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, keyword: "HS001" }), expect.anything());
  fireEvent.click(screen.getByRole("tab", { name: "Chi tiết lượt khám" }));
  expect(screen.getByRole("table", { name: "Chi tiết lượt khám hoàn thành" })).not.toBeNull();
});

test("admin opening an old staff report link is redirected while preserving the requested report", () => {
  mockLocation = { pathname: "/bao-cao", search: "?type=doctor-department" };
  render(<BaoCao isAdmin />);
  expect(screen.getByTestId("redirect").getAttribute("data-destination")).toBe("/admin/bao-cao?type=doctor-department");
  expect(screen.queryByTestId("staff-layout")).toBeNull();
  expect(getReportOptions).not.toHaveBeenCalled();
});

test("staff doctor reports keep their layout and cannot select admin-only analytics from URL", async () => {
  mockLocation = { pathname: "/bao-cao", search: "?type=visit-analytics" };
  getReportOptions.mockResolvedValue({
    reports: [{ type: "doctor-department", label: "Báo cáo bác sĩ theo khoa" }],
    defaultFrom: "2026-01-01",
    defaultTo: "2026-12-04",
  });
  render(<BaoCao />);
  await screen.findByRole("heading", { name: "Báo cáo & Thống kê nghiệp vụ" });
  expect(screen.getByTestId("staff-layout")).not.toBeNull();
  expect(screen.getByRole("combobox", { name: "Xem báo cáo" }).textContent).toBe("Báo cáo bác sĩ theo khoa");
  expect(screen.queryByText("analytics-content")).toBeNull();
  await waitFor(() => expect(getDoctorReport).toHaveBeenCalled());
});

test("permission denial inside the admin report does not mount a staff layout or request report data", async () => {
  usePermission.mockReturnValue({ canView: false, canExport: false, loading: false });
  render(<AdminReportsPage />);
  await screen.findByRole("heading", { name: "Không có quyền truy cập" });
  expect(screen.queryByTestId("staff-layout")).toBeNull();
  expect(getReportOptions).not.toHaveBeenCalled();
});

test("forecast opens directly from the admin navigation and returns to doctor reports", async () => {
  mockLocation = { pathname: "/admin/du-bao", search: "" };
  const { rerender } = render(<AdminLayout />);
  await screen.findByText("analytics-content");
  expect(screen.getByRole("link", { name: "Dự báo lượt khám" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: "Lượt khám và dự báo" })).toBeVisible();
  expect(screen.queryByRole("combobox", { name: "Xem báo cáo" })).toBeNull();
  expect(getDoctorReport).not.toHaveBeenCalled();

  mockLocation = { pathname: screen.getByRole("link", { name: "Báo cáo bác sĩ" }).getAttribute("href"), search: "" };
  rerender(<AdminLayout />);
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });
  expect(screen.queryByText("analytics-content")).toBeNull();
});

test("legacy forecast link redirects before fetching doctor data", () => {
  mockLocation.search = "?type=visit-analytics";
  render(<AdminReportsPage />);
  expect(screen.getByTestId("redirect")).toHaveAttribute("data-destination", "/admin/du-bao");
  expect(getReportOptions).not.toHaveBeenCalled();
});

test("forecast requires access to visit analytics even when doctor reports are allowed", async () => {
  getReportOptions.mockResolvedValue({ reports: [{ type: "doctor-department" }] });
  render(<AdminReportsPage forecast />);
  await screen.findByRole("heading", { name: "Không có quyền truy cập" });
  expect(screen.queryByText("analytics-content")).toBeNull();
  expect(getDoctorReport).not.toHaveBeenCalled();
});

test("paginates long report tables at 10 rows per page and resets on tab switch", async () => {
  const services = Array.from({ length: 15 }, (_, idx) => ({
    department: "Khoa Nội",
    serviceCode: `DV${String(idx + 1).padStart(3, "0")}`,
    serviceName: `Dịch vụ kỹ thuật ${idx + 1}`,
    orderCount: 10 + idx,
    completedOrderCount: 10 + idx,
    completionRate: 100,
    revenue: 150000,
  }));
  getDoctorReport.mockResolvedValue({ ...emptyDoctorReport, byService: services });

  render(<AdminReportsPage />);
  await screen.findByRole("heading", { name: "Tổng hợp theo khoa" });

  fireEvent.click(screen.getByRole("tab", { name: "Nghiệp vụ & CLS" }));
  expect(screen.getByText("Dịch vụ kỹ thuật 1")).toBeInTheDocument();
  expect(screen.getByText("Dịch vụ kỹ thuật 10")).toBeInTheDocument();
  expect(screen.queryByText("Dịch vụ kỹ thuật 11")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
  expect(screen.queryByText("Dịch vụ kỹ thuật 1")).toBeNull();
  expect(screen.getByText("Dịch vụ kỹ thuật 11")).toBeInTheDocument();
  expect(screen.getByText("Dịch vụ kỹ thuật 15")).toBeInTheDocument();
});
