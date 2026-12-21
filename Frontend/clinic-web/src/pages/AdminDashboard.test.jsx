import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import AdminDashboard from "./AdminDashboard";
import { getVisitAnalytics } from "../api/BaoCaoApi";
import { OperationsApi } from "../api/OperationsApi";

jest.mock("react-router-dom", () => ({ Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a> }), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../api/OperationsApi", () => ({ OperationsApi: { supportRequests: jest.fn(), health: jest.fn() } }));
jest.mock("../api/BaoCaoApi", () => ({ getVisitAnalytics: jest.fn() }));

beforeEach(() => {
  getVisitAnalytics.mockReset();
  getVisitAnalytics.mockImplementation(async ({ toDate }) => ({
    validCount: 12, demoCount: 4, daily: [{ date: toDate, count: 12 }],
  }));
  OperationsApi.health.mockReset();
  OperationsApi.health.mockResolvedValue({ status: "online", database: "DACN" });
  OperationsApi.supportRequests.mockReset();
  OperationsApi.supportRequests.mockResolvedValue([
    ...Array.from({ length: 95 }, () => ({ status: "RESOLVED", priority: "URGENT" })),
    { status: "NEW", priority: "NORMAL" },
    { status: "NEW", priority: "NORMAL" },
    { status: "NEW", priority: "NORMAL" },
    { status: "IN_PROGRESS", priority: "URGENT" },
    { status: "IN_PROGRESS", priority: "NORMAL" },
  ]);
});

test("overview offers a direct report link and groups all remaining actions by purpose", async () => {
  render(<AdminDashboard />);

  expect(screen.getByRole("heading", { level: 1, name: "Tổng quan quản trị" })).not.toBeNull();
  expect(screen.getByRole("link", { name: "Xem báo cáo" }).getAttribute("href")).toBe("/admin/bao-cao");
  const overview = within(screen.getByRole("region", { name: "Lượt khám 30 ngày gần nhất" }));
  const chart = await overview.findByRole("img", { name: /Lượt khám theo ngày/ });
  expect(chart.querySelectorAll(".ao-chart-bar")).toHaveLength(30);
  expect(chart.querySelectorAll(".ao-chart-x-label")).toHaveLength(5);
  expect(chart.querySelectorAll(".ao-chart-y-label")).toHaveLength(5);
  expect(chart.querySelector("path")).toBeNull();
  expect(overview.getByText("Tổng lượt").nextElementSibling.querySelector(".sr-only").textContent).toBe("12");
  expect(overview.getByText("Trung bình / ngày").nextElementSibling.querySelector(".sr-only").textContent).toBe("0,4");
  expect(overview.getByText("Ngày cao nhất").nextElementSibling.querySelector(".sr-only").textContent).toBe("12");
  expect(overview.queryByText(/dữ liệu minh họa/i)).toBeNull();
  expect(overview.getByText("Ngày thường")).not.toBeNull();
  expect(overview.getByText("Cuối tuần")).not.toBeNull();
  const [{ fromDate, toDate }, { signal }] = getVisitAnalytics.mock.calls[0];
  expect(Date.parse(toDate) - Date.parse(fromDate)).toBe(29 * 86400000);
  expect(signal).toBeInstanceOf(AbortSignal);
  const system = within(screen.getByRole("region", { name: "Quản trị hệ thống" }));
  const catalogs = within(screen.getByRole("region", { name: "Danh mục phòng khám" }));
  expect(screen.getByRole("navigation", { name: "Truy cập nhanh" })).not.toBeNull();

  expect(system.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
    "/admin/users", "/admin/roles", "/admin/logs", "/admin/chinh-sach",
  ]);
  expect(catalogs.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
    "/admin/danh-muc-dv", "/admin/danh-muc-thuoc", "/admin/danh-muc-dvkt", "/admin/du-bao",
  ]);
  expect(overview.getByText("Hôm nay").nextElementSibling.querySelector(".sr-only").textContent).toBe("12");
  expect((await screen.findByText("Hệ thống hoạt động")).closest(".ao-status").textContent).toContain("CSDL DACN");
  const support = within(screen.getByRole("region", { name: "Yêu cầu hỗ trợ" }));
  expect((await support.findByText("Yêu cầu mới")).nextElementSibling.querySelector(".sr-only").textContent).toBe("3");
  expect(support.getByText("Đang xử lý").nextElementSibling.querySelector(".sr-only").textContent).toBe("2");
  expect(support.getByText("Khẩn cấp chưa xong").nextElementSibling.querySelector(".sr-only").textContent).toBe("1");
  expect(support.getByText("Số liệu trong 100 yêu cầu gần nhất.")).not.toBeNull();
  expect(support.getByRole("link", { name: "Xem tất cả yêu cầu" }).getAttribute("href")).toBe("/admin/logs");
  expect(support.getByRole("link", { name: "Yêu cầu mới 3" }).getAttribute("href")).toBe("/admin/logs");
});

test("a failed support request can be retried and recovered counts can be zero", async () => {
  OperationsApi.supportRequests.mockRejectedValueOnce(new Error("offline"));
  OperationsApi.supportRequests.mockResolvedValueOnce([]);
  OperationsApi.health.mockRejectedValueOnce(new Error("offline"));
  render(<AdminDashboard />);

  const support = within(screen.getByRole("region", { name: "Yêu cầu hỗ trợ" }));
  await support.findByText(/Chưa tải được số yêu cầu hỗ trợ/);
  expect(await screen.findByText("Mất kết nối máy chủ")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Làm mới" }));
  expect(await screen.findByText("Hệ thống hoạt động")).not.toBeNull();
  expect(getVisitAnalytics).toHaveBeenCalledTimes(2);
  expect(await support.findAllByText("0", { selector: ".sr-only" })).toHaveLength(3);
  expect(support.getByRole("link", { name: "Khẩn cấp chưa xong 0" }).classList.contains("ao-support-urgent")).toBe(false);
});

test("an empty visit period shows an empty state, while an unavailable report shows an error", async () => {
  getVisitAnalytics.mockResolvedValueOnce({ validCount: 0, demoCount: 0, daily: [] });
  getVisitAnalytics.mockRejectedValueOnce(new Error("offline"));
  const { unmount } = render(<AdminDashboard />);

  expect(await screen.findByText("Chưa có lượt khám được ghi nhận trong 30 ngày gần nhất.")).not.toBeNull();
  expect(screen.queryByRole("img", { name: /Lượt khám theo ngày/ })).toBeNull();
  expect(screen.queryByText("Dữ liệu minh họa")).toBeNull();
  unmount();

  render(<AdminDashboard />);
  await screen.findByText(/Chưa tải được lượt khám/);
  expect(screen.queryByText("Dữ liệu minh họa")).toBeNull();
});

test("injected daily values fill missing dates with zero and can be read with the keyboard", async () => {
  const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  render(<AdminDashboard visits={[{ date: today, count: 9 }]} />);
  await screen.findByText("Yêu cầu mới");

  expect(getVisitAnalytics).not.toHaveBeenCalled();
  const chart = screen.getByRole("group", { name: /Biểu đồ lượt khám/ });
  fireEvent.focus(chart);
  expect(within(chart).getByRole("status").textContent).toMatch(/· 9 lượt khám$/);
  fireEvent.keyDown(chart, { key: "ArrowLeft" });
  expect(within(chart).getByRole("status").textContent).toMatch(/· 0 lượt khám$/);
  expect(screen.queryByText("Dữ liệu minh họa")).toBeNull();
});

test("an injected all-zero visit period shows the same empty state", async () => {
  const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  render(<AdminDashboard visits={[{ date: today, count: 0 }]} />);
  expect(screen.getByText(/Chưa có lượt khám được ghi nhận/)).not.toBeNull();
  expect(screen.queryByRole("img", { name: /Lượt khám theo ngày/ })).toBeNull();
  await screen.findByText("Yêu cầu mới");
});

test("legacy database rows marked entirely as demo are replaced in the overview", async () => {
  getVisitAnalytics.mockImplementationOnce(async ({ toDate }) => ({
    validCount: 37, demoCount: 37, daily: [{ date: toDate, count: 37 }],
  }));
  expect(getVisitAnalytics).not.toHaveBeenCalled();
  render(<AdminDashboard />);
  expect(await screen.findByText("Dữ liệu minh họa")).not.toBeNull();
  expect(screen.getByText("Tổng lượt").nextElementSibling.querySelector(".sr-only").textContent).not.toBe("37");
});
