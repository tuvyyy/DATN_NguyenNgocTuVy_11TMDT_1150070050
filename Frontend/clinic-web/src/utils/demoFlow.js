
// Presentation flow: when a step is finished, offer the next role's sign-in with the account already filled.
// Only active in a tab that signed in through the quick-login menu.
const ACTIVE_KEY = "tiuv_demo_flow";
const NEXT_KEY = "tiuv_demo_next";
// The patient just received: { idLanKham, idPhong }. Kept until the visit is concluded.
const VISIT_KEY = "tiuv_demo_visit";
// The orders just created: { idLanKham, orders: [{ id, name, ct }] }.
const ORDER_KEY = "tiuv_demo_order";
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
export const isDemoFlow = isActive;

function readJson(key) {
  try {
    return isActive() ? JSON.parse(sessionStorage.getItem(key)) : null;
  } catch {
    return null;
  }
}

export const readDemoVisit = () => readJson(VISIT_KEY);
export const readDemoOrder = () => readJson(ORDER_KEY);

export function setDemoFlow(active) {
  sessionStorage.removeItem(NEXT_KEY);
  if (active) sessionStorage.setItem(ACTIVE_KEY, "1");
  else [ACTIVE_KEY, VISIT_KEY, ORDER_KEY].forEach((key) => sessionStorage.removeItem(key));
  window.dispatchEvent(new Event(DEMO_STEP_EVENT));
}

// Opens this visit the next time the doctor's screen loads.
export function rememberDemoVisit(visit) {
  sessionStorage.setItem(ACTIVE_KEY, "1");
  sessionStorage.setItem(VISIT_KEY, JSON.stringify(visit));
}

export function finishDemoStep(name, detail) {
  if (!isActive() || !AFTER[name]) return;
  if (name === "reception") {
    sessionStorage.removeItem(ORDER_KEY);
    sessionStorage.setItem(VISIT_KEY, JSON.stringify(detail || null));
  }
  if (name === "order") sessionStorage.setItem(ORDER_KEY, JSON.stringify(detail || null));
  if (name === "concluded") sessionStorage.removeItem(VISIT_KEY);
  sessionStorage.setItem(NEXT_KEY, name);
  window.dispatchEvent(new Event(DEMO_STEP_EVENT));
}

export function clearDemoStep() {
  sessionStorage.removeItem(NEXT_KEY);
  window.dispatchEvent(new Event(DEMO_STEP_EVENT));
}

export function readDemoStep() {
  const step = isActive() ? AFTER[sessionStorage.getItem(NEXT_KEY)] : null;
  return step ? { ...step, id: sessionStorage.getItem(NEXT_KEY), label: DEMO_STEPS[step.next].label, url: `/login?buoc=${step.next}` } : null;
}

export function demoStepFromUrl(search) {
  const id = new URLSearchParams(search || "").get("buoc");
  return Object.prototype.hasOwnProperty.call(DEMO_STEPS, id) ? DEMO_STEPS[id] : null;
}
