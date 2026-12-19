import { hasSentResult, isBlockingClsStatus } from "./clinicalOrderStatus";

const sent = { maDvkt: "XN-E2E", trangThai: "sent", trangThaiKetQua: "sent" };
test.each(["paid", "DA_THANH_TOAN", "done", "completed", "processing", "pending", "unknown"])(
  "BR05 blocks %s even when a result draft exists", trangThai => {
    const order = { ...sent, trangThai, trangThaiKetQua: "approved", hasResult: true };
    expect(isBlockingClsStatus(order)).toBe(true);
    expect(hasSentResult(order)).toBe(false);
  }
);
test("BR05 distinguishes canceled, sent, missing result and pending CT review", () => {
  expect(isBlockingClsStatus({ trangThai: "DA_HUY" })).toBe(false);
  expect(isBlockingClsStatus(sent)).toBe(false);
  expect(isBlockingClsStatus({ trangThai: "sent" })).toBe(true);
  const ct = { ...sent, maDvkt: "CDHA-CT-NGUC" };
  expect(isBlockingClsStatus(ct)).toBe(true);
  expect(isBlockingClsStatus({ ...ct, ctConfirmed: true })).toBe(false);
});
