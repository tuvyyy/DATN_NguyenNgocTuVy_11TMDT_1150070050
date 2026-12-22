import Swal from "sweetalert2";
import { showPrescriptionErrors, showPrescriptionWarnings } from "./ModalKeDonThuoc";

jest.mock("sweetalert2", () => ({ __esModule: true, default: { fire: jest.fn(async () => ({ isConfirmed: true })) } }));
jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });
jest.mock("../../../api/DonThuocApi", () => ({}));
jest.mock("../../../components/DemoCaseMenu", () => () => null);

beforeEach(() => Swal.fire.mockClear());

test("safety errors open a large red dialog that only closes", async () => {
  await showPrescriptionErrors(["Dị ứng <Penicillin>"], ["Quá liều Ibuprofen"]);

  const options = Swal.fire.mock.calls[0][0];
  expect(options.icon).toBe("error");
  expect(options.confirmButtonText).toBe("Đồng ý");
  expect(options.showCancelButton).toBeUndefined();
  expect(options.width).toBe(640);
  expect(options.html).toContain("Dị ứng &lt;Penicillin&gt;");
  expect(options.html).toContain("Quá liều Ibuprofen");
  expect(options.html).toContain("Sửa đơn thuốc rồi lưu lại.");
});

test("warnings open a smaller amber dialog whose Đồng ý continues the save", async () => {
  await showPrescriptionWarnings(["Tương tác mức 2: Ciprofloxacin + Calcium D3"]);

  const options = Swal.fire.mock.calls[0][0];
  expect(options.icon).toBe("warning");
  expect(options.confirmButtonText).toBe("Đồng ý");
  expect(options.width).toBeLessThan(640);
  expect(options.html).toContain("Ciprofloxacin + Calcium D3");
  expect(options.html).toContain("vẫn lưu đơn thuốc");
});
