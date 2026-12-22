import axios from "axios";
import { runDemoMiddleSteps } from "./demoAutoRun";

jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn() } }));

const order = { idLanKham: 84302, orders: [{ id: 51, name: "CT Scan ngực" }] };
const token = (config) => config.headers.Authorization;

beforeEach(() => {
  jest.resetAllMocks();
  axios.post.mockImplementation(async (url, body) => (url.endsWith("/login")
    ? { data: { userId: body.TenDangNhap === "doctor2" ? 6 : 5, token: body.TenDangNhap } } : { data: {} }));
  axios.get.mockImplementation(async (url) => (url.endsWith("/ct-review")
    ? { data: [{ id: 51, nhapLuc: "2026-12-22T14:00:00" }] }
    : { data: { items: [{ idLanKham: 1, maHd: "HDCLS-1" }, { idLanKham: 84302, maHd: "HDCLS-2" }] } }));
  axios.put.mockResolvedValue({ data: {} });
  axios.patch.mockResolvedValue({ data: {} });
});

test("Thu đúng hóa đơn của bệnh nhân rồi chạy đủ các vai theo thứ tự", async () => {
  await runDemoMiddleSteps(order, { pause: 0 });
  expect(axios.put).toHaveBeenCalledTimes(1);
  expect(axios.put.mock.calls[0][0]).toMatch(/HDCLS-2$/);
  expect(token(axios.put.mock.calls[0][2])).toBe("Bearer cashier1");
  const result = axios.post.mock.calls.find(([url]) => url.endsWith("/ketqua"))[1];
  expect(result).toMatchObject({ idChiDinhDVKT: 51, bacSiDocId: 6 });
  [result.ketQuaText, result.ketLuanCt, result.danDoCt].forEach((text) => expect(text).toBeTruthy());
  expect(axios.patch.mock.calls.map(([url, , config]) => [url.split("/api/")[1], token(config)])).toEqual([
    ["ktv/dvkt/nhan/51", "Bearer doctor1"], ["ktv/dvkt/hoanthanh/51", "Bearer doctor1"], ["ktv/dvkt/duyet/51", "Bearer doctor1"],
    ["ct-review/51", "Bearer doctor2"], ["ktv/dvkt/send/51", "Bearer doctor1"],
  ]);
});

test("Lỗi giữa chừng thì chạy tiếp, không thu tiền hay nhận chỉ định lần hai", async () => {
  const done = new Set();
  axios.patch.mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error("mất mạng"));
  await expect(runDemoMiddleSteps(order, { done, pause: 0 })).rejects.toThrow("mất mạng");
  await runDemoMiddleSteps(order, { done, pause: 0 });
  expect(axios.put).toHaveBeenCalledTimes(1);
  expect(axios.patch.mock.calls.filter(([url]) => url.includes("/nhan/"))).toHaveLength(1);
  expect(axios.patch.mock.calls.filter(([url]) => url.includes("/send/"))).toHaveLength(1);
});

test("Xét nghiệm: nhập đủ chỉ số rồi gửi, không qua bác sĩ đọc CT", async () => {
  const other = axios.get.getMockImplementation();
  axios.get.mockImplementation(async (url) => (url.includes("/ketqua/full/52")
    ? { data: { chiTieus: [{ chiTieuId: 7, tenChiTieu: "Hồng cầu", donVi: "T/L", gioiHanThap: 4, gioiHanCao: 6 }] } } : other(url)));
  axios.post.mockImplementation(async (url, body) => ({ data: url.endsWith("/login") ? { userId: 5, token: body.TenDangNhap } : { id: 900 } }));
  const steps = [];
  await runDemoMiddleSteps({ idLanKham: 84302, orders: [{ id: 52, name: "Xét nghiệm máu", ct: false }] }, { pause: 0, onStep: (id) => steps.push(id) });
  expect(steps).toEqual(["pay", "perform", "send"]);
  const saved = axios.post.mock.calls.filter(([url]) => url.includes("/ketqua"));
  expect(saved[0][1].ketQuaText).toMatch(/^Hồng cầu: .* T\/L \(Bình thường\)$/);
  expect(saved[1][1]).toMatchObject({ idKetQua: 900, idChiTieu: 7, danhGia: "Bình thường" });
  expect(axios.patch.mock.calls.map(([url]) => url.split("/dvkt/")[1])).toEqual(["nhan/52", "hoanthanh/52", "duyet/52", "send/52"]);
});

test("Không có hóa đơn của bệnh nhân thì dừng, không thu nhầm người khác", async () => {
  axios.get.mockResolvedValue({ data: { items: [{ idLanKham: 1, maHd: "HDCLS-1" }] } });
  await expect(runDemoMiddleSteps(order, { pause: 0 })).rejects.toThrow("Không tìm thấy hóa đơn");
  expect(axios.put).not.toHaveBeenCalled();
});

test.each([
  ["chờ bác sĩ đọc CT", { trangThai: "done", trangThaiKetQua: "approved", trangThaiHienThi: "Chờ bác sĩ xác nhận CT" }, ["ct-review/51", "ktv/dvkt/send/51"]],
  ["đang thực hiện, chưa có kết quả", { trangThai: "processing", trangThaiKetQua: null, trangThaiHienThi: "Đang thực hiện" },
    ["ktv/dvkt/hoanthanh/51", "ktv/dvkt/duyet/51", "ct-review/51", "ktv/dvkt/send/51"]],
  ["đã gửi", { trangThai: "sent", trangThaiKetQua: "sent", trangThaiHienThi: "Đã gửi" }, []],
])("Đã làm tay đến lúc %s thì chỉ chạy phần còn lại, không thu tiền lại", async (_, row, expected) => {
  const other = axios.get.getMockImplementation();
  axios.get.mockImplementation(async (url) => (url.endsWith("/lankham/84302") ? { data: [{ id: 51, daThanhToan: true, ...row }] } : other(url)));
  await runDemoMiddleSteps(order, { pause: 0 });
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.patch.mock.calls.map(([url]) => url.split("/api/")[1])).toEqual(expected);
});
