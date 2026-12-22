import axios from "axios";
import { API_ORIGIN } from "../api/apiBase";
import { finishedCalls, isCtOrder, needsCtReview, signInDemo } from "./demoAutoRun";
import { byDemoId } from "./demoStage";

const API = `${API_ORIGIN}/api`;
export const PILOT_EVENT = "tiuv:demo-pilot";
const EXTRA_ORDER_SECONDS = 8;
// Without the CT reviewer there are two role changes fewer.
export const pilotSeconds = (orders) => (needsCtReview(orders) ? 30 : 23) + EXTRA_ORDER_SECONDS * (orders.length - 1);

export const startDemoPilot = (order) => window.dispatchEvent(new CustomEvent(PILOT_EVENT, { detail: order }));

export const PILOT_STEPS = [
  { id: "pay", role: "Thu ngân", title: "Thu ngân thu tiền" },
  { id: "perform", role: "Kỹ thuật viên", title: "Kỹ thuật viên thực hiện và duyệt" },
  { id: "review", role: "Bác sĩ đọc CT", title: "Bác sĩ đọc CT xác nhận" },
  { id: "send", role: "Kỹ thuật viên", title: "Gửi kết quả về phòng khám" },
  { id: "return", role: "Bác sĩ khám", title: "Bác sĩ khám đọc kết quả" },
];

// How long each click stays on screen, relative to the others. Choosing the patient gets the most time.
const WEIGHT = {
  bill: 2.6, pay: 1, confirmPay: 1,
  receive: 1.3, openResult: 0.8, menu: 0.6, fill: 0.6, save: 1,
  complete: 0.8, doneTab: 0.6, approve: 0.8, confirmApprove: 0.6,
  read: 1.3, confirmRead: 2.4,
  send: 1, confirmSend: 0.6,
  results: 1.8, view: 1.2, readPdf: 3, closePdf: 0.8, markRead: 1.2,
};
export const pilotSteps = (withCt) => PILOT_STEPS.filter((step) => withCt || step.id !== "review");
const sum = (...names) => names.reduce((total, name) => total + WEIGHT[name], 0);

// Reads what has already been done, by hand or by an earlier run, so nothing is repeated.
export async function preparePilot({ idLanKham, orders }) {
  const [cashier, technician, reviewer] = await Promise.all(["cashier", "technician", "ctReviewer"].map(signInDemo));
  const as = (user) => ({ headers: { Authorization: `Bearer ${user.accessToken}` } });
  const [{ data }, patient] = await Promise.all([
    axios.get(`${API}/bacsi/dvkt/lankham/${idLanKham}`, as(technician)),
    axios.get(`${API}/LanKham/lan-kham/${idLanKham}/detail`, as(technician)).then((res) => res.data?.benhNhan?.hoTen || "", () => ""),
  ]);
  const rows = (Array.isArray(data) ? data : []).filter((row) => orders.some(({ id }) => Number(id) === Number(row.id)));
  const done = new Set(rows.flatMap(finishedCalls));
  orders.filter((order) => !isCtOrder(order)).forEach(({ id }) => done.add(`review-${id}`));
  let bill = null;
  if (rows.length !== orders.length || !rows.every((row) => row.daThanhToan)) {
    const { data: page } = await axios.get(`${API}/HoaDon/benh-nhan-cho-thanh-toan`, {
      params: { loai: "DVKT", status: "CHUA_THANH_TOAN", page: 1, pageSize: 100 }, ...as(cashier),
    });
    bill = (page.items || []).find((item) => Number(item.idLanKham) === Number(idLanKham));
    if (!bill) throw new Error("Không tìm thấy hóa đơn cận lâm sàng chưa thu của bệnh nhân này.");
  }
  const todo = (call, id) => !done.has(`${call}-${id}`);

  let weight = WEIGHT.results + orders.length * sum("view", "readPdf", "closePdf", "markRead") + (bill ? sum("bill", "pay", "confirmPay") : 0);
  orders.forEach(({ id }) => {
    if (todo("nhan", id)) weight += WEIGHT.receive;
    if (todo("ketqua", id)) weight += sum("openResult", "menu", "fill", "save");
    if (todo("hoanthanh", id)) weight += WEIGHT.complete;
    if (todo("duyet", id)) weight += sum("doneTab", "approve", "confirmApprove");
    if (todo("review", id)) weight += sum("read", "confirmRead");
    if (todo("send", id)) weight += sum("send", "confirmSend");
  });
  // The technician only leaves the list of finished orders when a CT has to be read in between.
  const staysForSending = !orders.some(({ id }) => todo("review", id)) && orders.some(({ id }) => todo("duyet", id));
  if (orders.some(({ id }) => todo("send", id)) && !staysForSending) weight += WEIGHT.doneTab;
  return { orders, bill, patient, todo, weight, staysForSending, steps: pilotSteps(needsCtReview(orders)), total: pilotSeconds(orders) * 1000, users: { cashier, technician, reviewer } };
}

// React keeps its own copy of an input's value, so it has to be set through the native setter.
function typeInto(input, value) {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

// `enter(step, user, path)` changes the signed-in role and opens its screen; `mark(step)` only updates the progress.
export async function playPilot({ orders, bill, patient, todo, users, staysForSending }, { stage, enter, mark, doctor }) {
  const { cue, answer, acknowledge, until, sleep } = stage;
  const [PAY, PERFORM, REVIEW, SEND, RETURN] = PILOT_STEPS;

  // The lists show ten rows per page. When the order is on another page, filter by the patient's name.
  const showOrder = async (demoId, searchBox) => {
    await until(() => !document.querySelector(".app-skeleton-line") && document.querySelector("tbody tr"), { what: "danh sách chỉ định" });
    if (byDemoId(demoId)() || !patient) return;
    await sleep(150);
    const input = searchBox();
    if (!byDemoId(demoId)() && input) typeInto(input, patient);
  };
  const searchBoxes = (placeholder) => () => [...document.querySelectorAll(`input[placeholder^="${placeholder}"]`)];
  const pendingSearch = () => searchBoxes("Tìm người bệnh hoặc dịch vụ")()[0];
  const processingSearch = () => searchBoxes("Tìm người bệnh hoặc dịch vụ")()[1];
  const doneSearch = () => searchBoxes("Tìm người bệnh, DVKT")()[0];

  if (bill) {
    const code = bill.maHoaDon || bill.maHd;
    const row = byDemoId(`bill-${code}`);
    await enter(PAY, users.cashier, "/thu-ngan");
    const loaded = () => document.querySelector('tr[data-demo^="bill-"]') || document.querySelector("td[colspan='8']");
    await until(loaded, { what: "danh sách hóa đơn" });
    if (!row()) typeInto(document.querySelector('input[placeholder^="Tìm mã hóa đơn"]'), code);
    await cue(row, { text: patient ? `Chọn: ${patient}` : "Chọn bệnh nhân", weight: WEIGHT.bill, focus: (tr) => tr.querySelectorAll("td")[1], what: "hóa đơn của bệnh nhân" });
    await cue(byDemoId("bill-pay"), { text: "Kiểm tra số tiền, thu tiền mặt", weight: WEIGHT.pay, what: "nút thu tiền" });
    await answer({ text: "Xác nhận đã thu", weight: WEIGHT.confirmPay });
    await acknowledge();
  }

  const perform = orders.filter(({ id }) => ["nhan", "ketqua", "hoanthanh", "duyet"].some((call) => todo(call, id)));
  if (perform.length) await enter(PERFORM, users.technician, "/can-lam-sang");
  for (const { id, name } of perform) {
    if (["nhan", "ketqua", "hoanthanh"].some((call) => todo(call, id))) (await until(byDemoId("ct-tab-processing"))).click();
    if (todo("nhan", id)) {
      await showOrder(`ct-receive-${id}`, pendingSearch);
      await cue(byDemoId(`ct-receive-${id}`), { text: `Tiếp nhận ${name}`, weight: WEIGHT.receive, what: "phiếu chờ tiếp nhận" });
      await acknowledge();
    }
    if (todo("ketqua", id)) {
      await showOrder(`ct-result-${id}`, processingSearch);
      await cue(byDemoId(`ct-result-${id}`), { text: "Mở phiếu nhập kết quả", weight: WEIGHT.openResult, what: "nút nhập kết quả" });
      await cue(() => document.querySelector('[aria-labelledby="result-modal-title"] [aria-haspopup="menu"]'), { text: "Nhập kết quả (mẫu)", weight: WEIGHT.menu, what: "nút điền kết quả" });
      await cue(() => document.querySelector('[role="menu"] [role="menuitem"]'), { weight: WEIGHT.fill, what: "kết quả mẫu" });
      await until(() => document.getElementById("result-summary")?.value.trim(), { what: "nội dung kết quả" });
      await cue(byDemoId("result-save"), { text: "Lưu kết quả", weight: WEIGHT.save, what: "nút lưu kết quả" });
      await acknowledge();
      byDemoId("result-close")()?.click();
    }
    if (todo("hoanthanh", id)) {
      await showOrder(`ct-complete-${id}`, processingSearch);
      await cue(byDemoId(`ct-complete-${id}`), { text: "Hoàn thành thực hiện", weight: WEIGHT.complete, what: "nút hoàn thành" });
      await acknowledge();
    }
    if (todo("duyet", id)) {
      await cue(byDemoId("ct-tab-done"), { text: "Mở danh sách đã hoàn thành", weight: WEIGHT.doneTab, what: "thẻ đã hoàn thành" });
      await showOrder(`ct-approve-${id}`, doneSearch);
      await cue(byDemoId(`ct-approve-${id}`), { text: "Duyệt kết quả", weight: WEIGHT.approve, what: "nút duyệt" });
      await answer({ text: "Xác nhận duyệt", weight: WEIGHT.confirmApprove });
      await acknowledge();
    }
  }

  const review = orders.filter(({ id }) => todo("review", id));
  if (review.length) await enter(REVIEW, users.reviewer, "/bac-si");
  for (const { id } of review) {
    await cue(byDemoId(`ct-read-${id}`), { text: patient ? `Mở phiếu của ${patient}` : "Mở phiếu CT chờ đọc", weight: WEIGHT.read, what: "phiếu CT chờ đọc" });
    await cue(byDemoId("ct-confirm"), { text: "Bác sĩ đọc CT xác nhận kết quả", weight: WEIGHT.confirmRead, what: "nút xác nhận kết quả" });
    await until(() => !byDemoId("ct-confirm")(), { what: "xác nhận kết quả CT" });
    await sleep(500);
  }

  const send = orders.filter(({ id }) => todo("send", id));
  if (send.length && staysForSending) mark(SEND);
  else if (send.length) {
    await enter(SEND, users.technician, "/can-lam-sang");
    await cue(byDemoId("ct-tab-done"), { text: "Mở danh sách đã hoàn thành", weight: WEIGHT.doneTab, what: "thẻ đã hoàn thành" });
  }
  for (const { id } of send) {
    await showOrder(`ct-send-${id}`, doneSearch);
    await cue(byDemoId(`ct-send-${id}`), { text: "Gửi kết quả về phòng khám", weight: WEIGHT.send, what: "nút gửi kết quả" });
    await answer({ text: "Xác nhận gửi", weight: WEIGHT.confirmSend });
    await acknowledge();
  }

  await enter(RETURN, doctor, "/bac-si");
  const results = () => { const tab = byDemoId("exam-tab-dvkt")(); return Number(tab?.dataset.count) > 0 ? tab : null; };
  await cue(results, { text: "Kết quả đã về hồ sơ bệnh nhân", weight: WEIGHT.results, what: "hồ sơ của bệnh nhân" });
  for (const { id, name } of orders) {
    await cue(byDemoId(`result-view-${id}`), { text: `Xem kết quả ${name}`, weight: WEIGHT.view, what: "nút xem kết quả" });
    await cue(byDemoId("result-view-pdf"), { text: "Bác sĩ khám đọc phiếu kết quả", weight: WEIGHT.readPdf, look: true, what: "phiếu kết quả" });
    await cue(byDemoId("result-view-close"), { text: "Đọc xong, đóng phiếu", weight: WEIGHT.closePdf, what: "nút đóng phiếu" });
    await cue(byDemoId(`result-read-${id}`), { text: "Xác nhận đã đọc kết quả", weight: WEIGHT.markRead, what: "nút xác nhận đã đọc" });
    await until(() => !byDemoId(`result-read-${id}`)(), { what: "xác nhận đã đọc" });
  }
  await sleep(320);
}
