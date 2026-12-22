import axios from "axios";
import { preparePilot } from "./demoPilot";

jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const order = { idLanKham: 9, orders: [{ id: 51, name: "CT Scan sọ não" }] };
const serve = (row, bills = [{ idLanKham: 1, maHd: "HDCLS-1" }, { idLanKham: 9, maHd: "HDCLS-2" }]) => {
  axios.post.mockImplementation(async (_, body) => ({ data: { userId: 5, tenDangNhap: body.TenDangNhap, token: body.TenDangNhap } }));
  axios.get.mockImplementation(async (url) => {
    if (url.endsWith("/detail")) return { data: { benhNhan: { hoTen: "Nguyễn Văn A" } } };
    if (url.includes("/dvkt/lankham/")) return { data: [{ id: 51, ...row }] };
    return { data: { items: bills } };
  });
};

beforeEach(() => jest.resetAllMocks());

test("Chọn đúng hóa đơn của bệnh nhân và lên kế hoạch khoảng 30 giây", async () => {
  serve({ trangThai: "pending", daThanhToan: false });
  const plan = await preparePilot(order);
  expect(plan.bill.maHd).toBe("HDCLS-2");
  expect(plan.patient).toBe("Nguyễn Văn A");
  expect(plan.total).toBe(30000);
  expect(["nhan", "ketqua", "hoanthanh", "duyet", "review", "send"].every((call) => plan.todo(call, 51))).toBe(true);
});

test("Phần đã làm tay thì không làm lại, không thu tiền lần hai", async () => {
  serve({ trangThai: "done", trangThaiKetQua: "approved", trangThaiHienThi: "Chờ bác sĩ xác nhận CT", daThanhToan: true });
  const plan = await preparePilot(order);
  expect(plan.bill).toBeNull();
  expect(plan.todo("duyet", 51)).toBe(false);
  expect(plan.todo("review", 51)).toBe(true);
});

test("Dịch vụ không phải CT thì bỏ bước bác sĩ đọc CT và ngắn hơn", async () => {
  serve({ trangThai: "pending", daThanhToan: false });
  const plan = await preparePilot({ idLanKham: 9, orders: [{ id: 51, name: "Điện tâm đồ (ECG)", ct: false }] });
  expect(plan.steps.map((step) => step.id)).toEqual(["pay", "perform", "send", "return"]);
  expect(plan.todo("review", 51)).toBe(false);
  expect(plan.staysForSending).toBe(true);
  expect(plan.total).toBeLessThan(30000);
});

test("Không có hóa đơn của bệnh nhân thì dừng trước khi bấm gì", async () => {
  serve({ trangThai: "pending", daThanhToan: false }, [{ idLanKham: 1, maHd: "HDCLS-1" }]);
  await expect(preparePilot(order)).rejects.toThrow("Không tìm thấy hóa đơn");
});
