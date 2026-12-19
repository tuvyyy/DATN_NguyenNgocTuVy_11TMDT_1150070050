import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const locationOfEvidence = process.env.CLINIC_BROWSER_EVIDENCE_DIR || scriptDirectory;
const build = resolve(scriptDirectory, "../../Frontend/clinic-web/build");
const chromePath = process.env.CLINIC_BROWSER_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";

const password = process.env.CLINIC_BROWSER_TEST_PASSWORD;
const apiOrigin = process.env.CLINIC_BROWSER_API_ORIGIN;
assert.ok(password && new URL(apiOrigin).hostname === "127.0.0.1", "Use --v74-ui on the isolated test server");
const profile = mkdtempSync(join(tmpdir(), "clinic-release-browser-"));
const mime = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".html": "text/html; charset=utf-8" };
const server = createServer((request, response) => {
  const candidate = resolve(build, "." + new URL(request.url, "http://127.0.0.1").pathname);
  if (candidate !== build && !candidate.startsWith(build + sep)) return response.writeHead(400).end();
  const path = extname(candidate) ? candidate : join(build, "index.html");
  try {
    const extension = extname(path);
    const content = extension === ".js"
      ? readFileSync(path, "utf8").replaceAll("https://localhost:7007", apiOrigin).replaceAll("http://localhost:5006", apiOrigin)
      : readFileSync(path);
    response.writeHead(200, { "content-type": mime[extension] || "application/octet-stream" }).end(content);
  }
  catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const chrome = spawn(chromePath, ["--headless=new", "--disable-gpu", "--disable-background-networking", "--ignore-certificate-errors",
  "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
  "--no-first-run", "--remote-debugging-port=0", "--window-size=1450,970", "--user-data-dir=" + profile, "about:blank"], { windowsHide: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const trace = [];
async function wait(read, label, attempts = 100) {
  for (let i = 0; i < attempts; i++) {
    try { const value = await read(); if (value) return value; } catch {}
    await sleep(150);
  }
  throw new Error("Chờ quá thời gian: " + label);
}
let socket;
let cdp;
let evaluate;
try {
  const port = await wait(() => readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(/\r?\n/)[0], "Chrome port");
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(x => x.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve); socket.addEventListener("error", reject); });
  let sequence = 0;
  const pending = new Map();
  cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const requests = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const handler = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) handler?.reject(new Error(message.error.message)); else handler?.resolve(message.result);
    }
    if (message.method === "Network.requestWillBeSent" && message.params.request.url.startsWith(`${apiOrigin}/api/`)) {
      const request = message.params.request;
      requests.set(message.params.requestId, { method: request.method, path: new URL(request.url).pathname });
    }
    if (message.method === "Network.responseReceived" && requests.has(message.params.requestId)) {
      const request = requests.get(message.params.requestId);
      request.status = message.params.response.status;
      trace.push(request);
    }
  });
  await cdp("Page.enable");
  await cdp("Network.enable");
  await cdp("Network.setBlockedURLs",{urls:["https://*"]});
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1450, height: 930, deviceScaleFactor: 1, mobile: false });
  evaluate = async (fn, ...args) => {
    const answer = await cdp("Runtime.evaluate", { expression: `(${fn.toString()})(...${JSON.stringify(args)})`, returnByValue: true });
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description || "DOM action failed");
    return answer.result.value;
  };
  const navigate = path => cdp("Page.navigate", { url: origin + path });
  const contains = text => wait(() => evaluate(value => document.body?.innerText.includes(value), text), text);
  const click = (selector, text = null) => wait(() => evaluate((css, value) => {
    const node = [...document.querySelectorAll(css)].find(x => x.getClientRects().length && !x.disabled &&
      (value === null || x.textContent.trim() === value));
    if (!node) return false;
    node.scrollIntoView({ block: "center" });
    node.click();
    return true;
  }, selector, text), text || selector);
  const button = text => click("button", text);
  const confirm = async (label = null) => {
    await cdp("Page.bringToFront");
    await sleep(450);
    await wait(() => evaluate(value => {
      const node = document.querySelector(".swal2-popup:not(.swal2-hide) .swal2-confirm");
      if (!node?.getClientRects().length || node.disabled || (value && node.innerText.trim() !== value)) return false;
      node.click();
      return true;
    }, label), label || "Nút xác nhận");
    await sleep(450);
  };
  const fill = (selector, value) => wait(() => evaluate((css, next) => {
    const field = document.querySelector(css);
    if (!field || field.disabled || field.readOnly || !field.getClientRects().length) return false;
    field.focus();
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(field, next);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.blur();
    return true;
  }, selector, value), selector);
  const capture = async name => {
    const shot = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(locationOfEvidence, `${name}.png`), Buffer.from(shot.data, "base64"));
  };
  const login = async (username, path, landing = "/dashboard") => {
    await navigate("/login");
    await fill("input[placeholder='VD: NV001']", username);
    await fill("input[type=password]", password);
    await click("form button[type=submit]", "Đăng nhập");
    await wait(() => evaluate(destination => location.pathname === destination, landing), "Đăng nhập giao diện");
    await navigate(path);
  };

  if (process.env.CLINIC_TEST_POLICIES === "1") {
    const { checkPolicies } = await import("./PolicyBrowser.mjs");
    await checkPolicies({ login, contains, capture, click, button, fill, evaluate, trace, cdp, sleep });
  } else {
  await login("cashier_e2e", "/thu-ngan/detail/" + process.env.CLINIC_CODE);
  await contains("Hủy phí khám");
  await contains("Phòng kiểm thử A");
  await sleep(550);
  await capture("01-cho-thu");
  await button("Hủy phí khám");
  await confirm("Xác nhận hủy phí khám");
  await contains("Cần nhập lý do hủy.");
  assert.ok(!trace.some(r => r.path.endsWith("/huy-phi-kham")));
  await fill(".swal2-textarea", "Đã đối chiếu với phòng khám, không thu phí khám mô phỏng.");
  await sleep(350);
  await capture("02-ly-do");
  await confirm("Xác nhận hủy phí khám");
  await contains("Đã hủy phí khám");
  await confirm();
  await contains("Hóa đơn đã hủy");
  await sleep(400);
  assert.ok(await evaluate(() => ![...document.querySelectorAll("button")].some(b =>
    /Hủy phí khám|Xác nhận thu|In phiếu thu/.test(b.textContent) && !b.disabled)));
  const requestsForFee = trace.filter(r => r.path.endsWith("/huy-phi-kham"));
  const calls = requestsForFee.filter(r => r.method !== "OPTIONS");
  assert.ok(requestsForFee.filter(r => r.method === "OPTIONS").every(r => r.status >= 200 && r.status < 300));
  assert.equal(calls[0]?.method, "PATCH");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].status, 200);
  await capture("03-da-huy");
  writeFileSync(join(locationOfEvidence, "browser.json"), JSON.stringify({requestsForFee, emptyReasonBlocked:true, paymentDisabled:true},null,2));
  }
} finally {
  socket?.close();
  chrome.kill();
  server.close();
  server.closeAllConnections();
}
