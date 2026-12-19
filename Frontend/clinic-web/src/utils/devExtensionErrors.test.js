import { readFileSync } from "fs";
import { runInNewContext } from "vm";

const html = readFileSync("public/index.html", "utf8");
const guard = html.match(/<script id="dev-extension-error-guard">([\s\S]*?)<\/script>/)[1];

function install(mode = "development") {
  const addEventListener = jest.fn();
  runInNewContext(guard.replace("%NODE_ENV%", mode), { window: { addEventListener } });
  return addEventListener;
}

test.each([
  { filename: "chrome-extension://example/executors/200.js" },
  { error: { stack: "TypeError: M_ID\n    at h (chrome-extension://example/executors/200.js:1:761)" } },
])("keeps an extension error out of the page overlay", (source) => {
  const stopImmediatePropagation = jest.fn();
  const [[event, listener, capture]] = install().mock.calls;
  expect(event).toBe("error");
  expect(capture).toBe(true);
  listener({ ...source, stopImmediatePropagation });
  expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
});

test("lets an application error reach the overlay", () => {
  const stopImmediatePropagation = jest.fn();
  const [[, listener]] = install().mock.calls;
  listener({
    filename: "http://localhost:3000/static/js/bundle.js",
    error: { stack: "TypeError: Example\n    at ReportWorkspace (http://localhost:3000/static/js/bundle.js:20:1)" },
    stopImmediatePropagation,
  });
  expect(stopImmediatePropagation).not.toHaveBeenCalled();
});

test("installs no error guard in a production build", () => {
  expect(install("production")).not.toHaveBeenCalled();
});
