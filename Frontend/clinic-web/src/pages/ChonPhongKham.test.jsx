import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";
import { assignExamRoomV2, getExamRoomV2 } from "../api/TiepDonApi";

jest.mock("react-router-dom", () => ({
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>,
  useLocation: () => ({}),
  useSearchParams: () => [new URLSearchParams("encounterId=9")],
}), { virtual: true });
jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, key) => key === "__esModule" ? true : () => null,
}), { virtual: true });
jest.mock("../layouts/MainLayout", () => ({ children }) => <main>{children}</main>);
jest.mock("../api/TiepDonApi", () => ({
  assignExamRoomV2: jest.fn(),
  getExamRoomV2: jest.fn(),
}));

Object.assign(global, { TextDecoder, TextEncoder });
const ChonPhongKham = require("./ChonPhongKham").default;

const rooms = [
  {
    idPhong: 1, maPhong: "P01", tenPhong: "Phòng Da Liễu", khoaPhong: "Da liễu", soLuotCho: 3,
    dichVuKham: [
      { id: 101, ma: "DL01", ten: "Khám da liễu", donGia: 200000 },
      { id: 102, ma: "DL02", ten: "Khám da liễu theo yêu cầu", donGia: 250000 },
      { id: 103, ma: "DL03", ten: "Khám lại" },
    ],
  },
  ...Array.from({ length: 10 }, (_, index) => ({
    idPhong: index + 2, maPhong: `NOI-${index + 1}`, tenPhong: `Phòng Nội ${index + 1}`, khoaPhong: "Nội",
    dichVuKham: index === 0 ? [{ id: 201, ma: "NOI01", ten: "Khám nội", donGia: 150000 }] : [],
  })),
];

beforeEach(() => {
  jest.resetAllMocks();
  getExamRoomV2.mockResolvedValue({
    status: 200,
    data: {
      hoTen: "Bệnh nhân mẫu", maHs: "HS09", maBn: "BN09", tenKhu: "Khu A",
      canAssignRoom: true, trangThai: "CHO_DICH_VU", assignedRooms: [], rooms,
    },
  });
});

test("lọc bảng phòng và chỉ chuyển một phòng đã chọn", async () => {
  assignExamRoomV2
    .mockResolvedValueOnce({ status: 409, data: { message: "Vui lòng kiểm tra lại hồ sơ." } })
    .mockResolvedValueOnce({ status: 200, data: { idLanKham: 12, idPhong: 1 } });
  render(<ChonPhongKham />);

  expect(await screen.findByText("Bệnh nhân mẫu")).toBeTruthy();
  expect(getExamRoomV2).toHaveBeenCalledWith(9);
  expect(screen.getByRole("columnheader", { name: "Giá khám tham khảo" })).toBeTruthy();
  expect(within(screen.getByRole("row", { name: /P01/ })).getByText(/200\.000.*250\.000/)).toBeTruthy();
  expect(within(screen.getByRole("row", { name: /NOI-1 / })).getByText(/150\.000/)).toBeTruthy();
  expect(within(screen.getByRole("row", { name: /NOI-2 / })).getByText("Chưa có giá")).toBeTruthy();
  const submit = screen.getByRole("button", { name: /Chuyển vào hàng đợi/ });
  expect(submit.disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Sau" }));
  fireEvent.click(screen.getByRole("radio", { name: "Chọn Phòng Nội 10" }));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "da lieu" } });
  expect(screen.queryByRole("radio", { name: "Chọn Phòng Nội 10" })).toBeNull();

  const skinRoom = screen.getByRole("radio", { name: "Chọn Phòng Da Liễu" });
  fireEvent.click(skinRoom);
  const selection = screen.getByRole("complementary", { name: "Phòng khám đã chọn" });
  expect(within(selection).getByText("Phòng Da Liễu")).toBeTruthy();
  expect(within(selection).getByText("Khám da liễu theo yêu cầu")).toBeTruthy();
  expect(within(selection).getByText(/250\.000/)).toBeTruthy();
  expect(within(selection).getByText("Chưa có giá")).toBeTruthy();
  expect(within(selection).queryByText("Phòng Nội 10")).toBeNull();
  expect(assignExamRoomV2).not.toHaveBeenCalled();

  fireEvent.click(submit);
  expect((await screen.findByRole("alert")).textContent).toBe("Vui lòng kiểm tra lại hồ sơ.");
  expect(skinRoom.checked).toBe(true);
  fireEvent.click(submit);
  expect(await screen.findByText("Đã chuyển đến Phòng Da Liễu.")).toBeTruthy();
  expect(assignExamRoomV2.mock.calls).toEqual([[9, 1], [9, 1]]);
  expect(screen.queryByRole("button", { name: /Chuyển vào hàng đợi/ })).toBeNull();
});

test("phân biệt phòng trùng tên theo mã phòng và dịch vụ, kể cả khi đã lọc", async () => {
  getExamRoomV2.mockResolvedValueOnce({
    status: 200,
    data: {
      canAssignRoom: true,
      rooms: [
        { idPhong: 9, maPhong: "PK09", tenPhong: "Phòng khám Cơ Xương Khớp",
          dichVuKham: [{ id: 9, ma: "DV09", ten: "Khám tại Phòng khám Cơ Xương Khớp" }] },
        { idPhong: 27, maPhong: "PK012", tenPhong: "Phòng Khám Cơ Xương Khớp",
          dichVuKham: [{ id: 27, ma: "DV27", ten: "Khám tại Phòng khám Cơ Xương Khớp (BSCKII)", donGia: 250000 }] },
      ],
    },
  });
  render(<ChonPhongKham />);

  expect(await screen.findByRole("radio", { name: "Chọn Phòng khám Cơ Xương Khớp (PK09)" })).toBeTruthy();
  expect(within(screen.getByRole("row", { name: /PK09/ })).getByText("DV09")).toBeTruthy();
  expect(within(screen.getByRole("row", { name: /PK012/ })).getByText("DV27 · (BSCKII)")).toBeTruthy();

  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "DV27" } });
  expect(screen.queryByRole("row", { name: /PK09/ })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Chọn Phòng Khám Cơ Xương Khớp (PK012)" }));
  const selection = screen.getByRole("complementary", { name: "Phòng khám đã chọn" });
  expect(within(selection).getByText("Khám tại Phòng khám Cơ Xương Khớp (BSCKII)")).toBeTruthy();
});

test("phòng trình diễn PK02 luôn nằm đầu danh sách", async () => {
  getExamRoomV2.mockResolvedValue({
    status: 200,
    data: {
      hoTen: "Bệnh nhân mẫu", maHs: "HS09", maBn: "BN09", tenKhu: "Khu A",
      canAssignRoom: true, trangThai: "CHO_DICH_VU", assignedRooms: [],
      rooms: [...rooms, { idPhong: 99, maPhong: "PK02", tenPhong: "Phòng khám Ngoại thần kinh", khoaPhong: "Ngoại", dichVuKham: [] }],
    },
  });
  render(<ChonPhongKham />);

  const firstRow = (await screen.findAllByRole("row"))[1];
  expect(within(firstRow).getByText("PK02")).toBeTruthy();
  expect(within(firstRow).getByText("Trình diễn")).toBeTruthy();
});
