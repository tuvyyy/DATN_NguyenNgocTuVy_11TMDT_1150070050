// Plays a scripted demo on the real screens: a drawn cursor, a frame around the target, and real clicks.
// It knows nothing about roles or patients; the script in demoPilot.js decides what to click.

export class DemoStopped extends Error {}

const POLL = 40;
const FIND_TIMEOUT = 9000;
const COVER_TIME = 1500;
const MIN_PACE = 260;
const MAX_PACE = 1200;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const byDemoId = (id) => () => document.querySelector(`[data-demo="${id}"]`);

// Brings the target into view: first inside its own lists, then on the page.
function reveal(element) {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
    const style = window.getComputedStyle(box);
    const target = element.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (/(auto|scroll)/.test(style.overflowY) && box.scrollHeight > box.clientHeight
      && (target.top < area.top + 40 || target.bottom > area.bottom)) {
      box.scrollTop += target.top + target.height / 2 - (area.top + area.height / 2);
    }
    if (/(auto|scroll)/.test(style.overflowX) && box.scrollWidth > box.clientWidth
      && (target.left < area.left || target.right > area.right) && target.width < area.width) {
      box.scrollLeft += target.left + target.width / 2 - (area.left + area.width / 2);
    }
  }
  const { top, bottom, height } = element.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) {
    window.scrollBy({ top: top + height / 2 - window.innerHeight / 2, behavior: "instant" });
  }
}

// `total` is the planned length; `weight` is the sum of the weights of every cue the script will play.
export function createDemoStage({ signal, paint, total, weight }) {
  const startedAt = Date.now();
  let left = weight;
  let played = 0;
  let cueTime = 0;
  let coveredAt = 0;
  let lastPopup = null;
  let rings = 0;

  const check = () => { if (signal.aborted) throw new DemoStopped(); };
  const sleep = async (ms) => {
    const end = Date.now() + ms;
    check();
    while (Date.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(POLL, Math.max(0, end - Date.now()))));
      check();
    }
  };

  const openPopup = () => {
    const box = document.querySelector(".swal2-popup:not(.swal2-hide)");
    return box && box !== lastPopup ? box : null;
  };
  const isShown = (element) => Boolean(element) && window.getComputedStyle(element).display !== "none";
  const asksQuestion = (box) => isShown(box.querySelector(".swal2-cancel"));
  // A message the app shows when a step is refused ends the run with that same message.
  const checkPopup = () => {
    const box = openPopup();
    if (!box || asksQuestion(box)) return;
    if (!["error", "warning"].some((kind) => box.classList.contains(`swal2-icon-${kind}`) || isShown(box.querySelector(`.swal2-icon.swal2-${kind}`)))) return;
    const text = [".swal2-title", ".swal2-html-container"].map((part) => box.querySelector(part)?.textContent?.trim()).filter(Boolean).join(". ");
    throw new Error(text || "Có bước chưa chạy được.");
  };

  const until = async (find, { timeout = FIND_TIMEOUT, what = "nút cần bấm" } = {}) => {
    const end = Date.now() + timeout;
    for (;;) {
      check();
      checkPopup();
      const found = find();
      if (found && !found.disabled) return found;
      if (Date.now() > end) throw new Error(`Không thấy ${what} trên màn hình.`);
      await sleep(POLL);
    }
  };

  // Spreads the remaining time over the remaining cues, so slow requests shorten the moves instead of the show.
  const pace = () => {
    const elapsed = Date.now() - startedAt;
    const waiting = played ? (elapsed - cueTime) / played : 300;
    return clamp((total - elapsed) / Math.max(left, 0.1) - waiting, MIN_PACE, MAX_PACE);
  };

  const uncover = async () => {
    if (!coveredAt) return;
    await sleep(Math.max(0, COVER_TIME - (Date.now() - coveredAt)));
    coveredAt = 0;
    paint({ cover: null });
  };

  const aim = (element, { focus, ms }) => {
    const box = element.getBoundingClientRect();
    // On a wide row the cursor goes to the patient's name, not the middle of the row.
    const spot = focus && element.contains(focus) ? focus.getBoundingClientRect() : box;
    paint({
      ring: { left: box.left, top: box.top, width: box.width, height: box.height, ms, id: (rings += 1) },
      cursor: { x: spot.left + Math.min(spot.width / 2, 90), y: spot.top + spot.height / 2, ms },
      captionBelow: box.top < 130,
    });
    return `${Math.round(box.left)},${Math.round(box.top)}`;
  };

  const cue = async (find, { text, focus, weight: share = 1, what, look = false } = {}) => {
    let element = await until(find, { what });
    await uncover();
    const begin = Date.now();
    const slot = pace() * share;
    if (text) paint({ text });
    reveal(element);
    const at = aim(element, { focus: focus?.(element), ms: slot * 0.6 });
    await sleep(slot * 0.65);
    // The list may have refreshed while the cursor was moving.
    element = await until(find, { what });
    const rect = element.getBoundingClientRect();
    if (`${Math.round(rect.left)},${Math.round(rect.top)}` !== at) {
      reveal(element);
      aim(element, { focus: focus?.(element), ms: 80 });
      await sleep(90);
    }
    // `look` only points at something worth reading.
    paint({ pressed: !look });
    await sleep(slot * 0.2);
    if (!look) element.click();
    paint({ pressed: false, ring: null });
    await sleep(slot * 0.15);
    left -= share;
    played += share;
    cueTime += Date.now() - begin;
  };

  // "Bạn có chắc…?" boxes are part of the show; success boxes only flash and close by themselves.
  const answer = async (options) => {
    const box = await until(() => { const popup = openPopup(); return popup && asksQuestion(popup) ? popup : null; }, { what: "hộp xác nhận" });
    await cue(() => box.querySelector(".swal2-confirm"), options);
    lastPopup = box;
  };
  const acknowledge = async () => {
    const box = await until(() => { const popup = openPopup(); return popup && !asksQuestion(popup) ? popup : null; }, { what: "thông báo hoàn tất" });
    paint({ ring: null });
    await sleep(400);
    lastPopup = box;
    box.querySelector(".swal2-confirm")?.click();
  };

  const cover = (value) => {
    coveredAt = Date.now();
    paint({ cover: value, ring: null, captionBelow: false });
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  };

  return { cue, answer, acknowledge, until, sleep, cover, uncover };
}
