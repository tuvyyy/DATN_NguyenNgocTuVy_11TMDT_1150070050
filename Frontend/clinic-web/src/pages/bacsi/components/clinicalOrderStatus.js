export function hasSentResult(dv) {
  return String(dv.trangThai).trim().toLowerCase() === "sent"
    && String(dv.trangThaiKetQua).trim().toLowerCase() === "sent"
    && (!/^CDHA-CT-/i.test(String(dv.maDvkt).trim()) || dv.ctConfirmed);
}

export function isBlockingClsStatus(dv) {
  return !/^(canceled|cancelled|da_huy|huy)$/i.test(String(dv.trangThai).trim()) && !hasSentResult(dv);
}
