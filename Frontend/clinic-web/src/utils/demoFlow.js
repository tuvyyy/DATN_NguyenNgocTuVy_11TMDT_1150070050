// Presentation flow: when a step is finished, offer the next role's sign-in with the account already filled.
// Only active in a tab that signed in through the quick-login menu.
const ACTIVE_KEY = "tiuv_demo_flow";
const NEXT_KEY = "tiuv_demo_next";
export const DEMO_STEP_EVENT = "tiuv:demo-step";

// `account` is the id of an entry in QUICK_LOGIN_ACCOUNTS (AuthPage).
export const DEMO_STEPS = {
  "bac-si": { account: "doctor", label: "Bác sĩ khám" },
  "thu-ngan": { account: "cashier", label: "Thu ngân thu tiền" },
  "ky-thuat-vien": { account: "technician", label: "Kỹ thuật viên thực hiện" },
  "gui-ket-qua": { account: "technician", label: "Kỹ thuật viên gửi kết quả" },
  "doc-ct": { account: "ct-reviewer", label: "Bác sĩ đọc CT" },
  "doc-ket-qua": { account: "doctor", label: "Bác sĩ đọc kết quả, kết luận" },
  "du-bao": { account: "admin", label: "Quản trị xem dự báo", redirectTo: "/admin/du-bao?kich-ban=ket-qua" },
};

const AFTER = {
  reception: { done: "Đã xong tiếp đón", next: "bac-si" },
  examService: { done: "Đã chọn dịch vụ khám", next: "thu-ngan" },
  order: { done: "Đã chỉ định cận lâm sàng", next: "thu-ngan" },
  paidExam: { done: "Đã thu tiền khám", next: "bac-si" },
  paidOrder: { done: "Đã thu tiền cận lâm sàng", next: "ky-thuat-vien" },
  ctApproved: { done: "Đã duyệt kết quả CT", next: "doc-ct" },
  ctConfirmed: { done: "Đã xác nhận kết quả CT", next: "gui-ket-qua" },
  resultSent: { done: "Đã gửi kết quả", next: "doc-ket-qua" },
  concluded: { done: "Đã kết luận lượt khám", next: "du-bao" },
};

const isActive = () => sessionStorage.getItem(ACTIVE_KEY) === "1";

export function setDemoFlow(active) {
  sessionStorage.removeItem(NEXT_KEY);
  if (active) sessionStorage.setItem(ACTIVE_KEY, "1");
  else sessionStorage.removeItem(ACTIVE_KEY);
  window.dispatchEvent(new Event(DEMO_STEP_EVENT));
}

export function finishDemoStep(name) {
  if (!isActive() || !AFTER[name]) return;
  sessionStorage.setItem(NEXT_KEY, name);
  window.dispatchEvent(new Event(DEMO_STEP_EVENT));
}

export function clearDemoStep() {
  sessionStorage.removeItem(NEXT_KEY);
  window.dispatchEvent(new Event(DEMO_STEP_EVENT));
}

export function readDemoStep() {
  const step = isActive() ? AFTER[sessionStorage.getItem(NEXT_KEY)] : null;
  return step ? { ...step, label: DEMO_STEPS[step.next].label, url: `/login?buoc=${step.next}` } : null;
}

export function demoStepFromUrl(search) {
  const id = new URLSearchParams(search || "").get("buoc");
  return Object.prototype.hasOwnProperty.call(DEMO_STEPS, id) ? DEMO_STEPS[id] : null;
}
