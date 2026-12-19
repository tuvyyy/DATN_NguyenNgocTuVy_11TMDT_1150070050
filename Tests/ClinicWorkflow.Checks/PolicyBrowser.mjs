import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export async function checkPolicies({ login, contains, capture, click, button, fill, evaluate, trace, cdp, sleep }) {
  try {
    const viewport = async (width, height, mobile = false) => {
      await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      await sleep(300);
      assert.ok(await evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    };
    await viewport(1536, 1024);
    await login("reception_e2e", "/dashboard");
    await button("Chính sách nghiệp vụ");
    await contains("Khám lại trong ngày");
    assert.equal(await evaluate(() => document.querySelectorAll(".pol-row").length), 8);
    assert.ok(await evaluate(() => !document.body.innerText.includes("Chỉnh sửa")));
    await capture("01-nhan-vien");
    await fill("input[type=search]", "bao toan don gia");
    assert.equal(await evaluate(() => document.querySelectorAll(".pol-row").length), 1);
    await click("[data-policy=CS03]");
    await contains("Dùng đơn giá đã lưu");
    await capture("02-bao-toan-don-gia");
    assert.ok(await evaluate(() => !document.body.innerText.includes("Lịch sử thay đổi")));
    await evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await login("admin_e2e", "/admin", "/admin");
    await click("a", "Chính sách");
    await contains("Hiệu lực bảng giá dịch vụ");
    await sleep(250);
    assert.ok(await evaluate(() => Array.from(document.fonts).some(face => face.family.includes("Clinic Policy") && face.status === "loaded")));
    await capture("03-danh-sach");
    await viewport(1440, 900);
    await viewport(1280, 800);
    await viewport(1366, 768);
    assert.ok(await evaluate(() => {
      const list = document.querySelector(".pol-rows");
      const panel = document.querySelector(".pol-detail");
      return list.scrollWidth <= list.clientWidth && panel.scrollWidth <= panel.clientWidth;
    }));
    await capture("08-laptop");
    await viewport(1536, 1024);
    await button("Bộ lọc");
    await fill("select[aria-label='Nghiệp vụ']", "Thu ngân");
    assert.equal(await evaluate(() => document.querySelectorAll(".pol-row").length), 3);
    assert.ok(await evaluate(() => !document.body.innerText.includes("Chỉnh sửa")));
    await button("Xóa bộ lọc");
    await button("Bộ lọc");
    await click("[data-policy=CS01]");
    await button("Chỉnh sửa");
    await fill("form select", "false");
    await button("Lưu thay đổi");
    await contains("Vui lòng nhập lý do thay đổi.");
    assert.equal(trace.filter(r => r.method === "PUT" && r.path.endsWith("/CS01")).length, 0);
    const reason = "Tạm dừng khám lại trong ngày để đối soát hồ sơ mô phỏng.";
    await fill("textarea", reason);
    await capture("04-cau-hinh");
    await button("Lưu thay đổi");
    await contains("Đã áp dụng thay đổi CS01.");
    await contains("Đang tắt");
    await button("Lịch sử thay đổi");
    await contains(reason);
    await capture("05-lich-su");
    await button("Nội dung chính sách");
    await contains("Đang tắt");
    await viewport(390, 844, true);
    await button("Danh sách chính sách");
    await viewport(360, 780, true);
    await viewport(390, 844, true);
    await capture("06-di-dong");
    await click("[data-policy=CS01]");
    await contains("Đang tắt");
    assert.ok(await evaluate(() => {
      const panel = document.querySelector(".pol-detail");
      return panel.scrollWidth <= panel.clientWidth;
    }));
    await capture("07-chi-tiet-di-dong");
    await button("Danh sách chính sách");
    await fill("input[type=search]", "CS05");
    await click("[data-policy=CS05]");
    await contains("Quy định xử lý");
    await button("Danh sách chính sách");
    assert.equal(await evaluate(() => document.querySelector("input[type=search]").value), "CS05");
    await click("button[aria-label='Menu quản trị']");
    await contains("Vận hành");
    const requests = trace.filter(r => r.path.startsWith("/api/chinh-sach") && r.method !== "OPTIONS");
    assert.equal(requests.filter(r => r.method === "PUT" && r.status === 200).length, 1);
    writeFileSync(join(process.env.CLINIC_BROWSER_EVIDENCE_DIR, "browser.json"), JSON.stringify(requests, null, 2));
  } catch (error) {
    await capture("loi-trinh-duyet");
    throw error;
  }
}
