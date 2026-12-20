import { SANDBOX_HTML } from "../scripts/sandboxHtml.js";

// The sandbox's runRequest, run here in Node (V8 reports errors like Chrome).
const src = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function runRequest(req)"), SANDBOX_HTML.indexOf("  var workerUrl"));
// eslint-disable-next-line no-new-func
const runRequest = new Function(`${src}; return runRequest;`)();
const run = (code) => runRequest({ id: 1, code, data: {}, storage: {} });

describe("sandbox error lines", () => {
  test("a runtime error gives its line", async () => {
    const r = await run("const a = 1;\nconst b = 2;\nnull.x;\nreturn a;");
    expect(r.ok).toBe(false);
    expect(r.line).toBe(3);
  });
  test("a syntax error gives its line", async () => {
    const r = await run("const a = 1;\nconst b = ;\nreturn a;");
    expect(r.ok).toBe(false);
    expect(r.line).toBe(2);
  });
  test("an unfinished block points past the start", async () => {
    const r = await run("if (true) {\n  return 1;\n");
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });
  test("working code still works", async () => {
    const r = await run("return api.block('text', { text: 'hi' });");
    expect(r).toMatchObject({ ok: true, result: { type: "text", props: { text: "hi" } } });
  });
});

describe("code modules and syntax check", () => {
  const modules = [
    { name: "math", code: "module.exports.double = (n) => n * 2;" },
    { name: "uses", code: "const m = require('math');\nexports.quad = (n) => m.double(m.double(n));" },
  ];
  test("api.require gives a module's exports, and modules can require each other", async () => {
    const r = await runRequest({ id: 1, code: "return api.require('uses').quad(3);", data: {}, storage: {}, modules });
    expect(r).toMatchObject({ ok: true, result: 12 });
  });
  test("a missing module is an error", async () => {
    const r = await runRequest({ id: 1, code: "return api.require('nope');", data: {}, storage: {}, modules });
    expect(r.ok).toBe(false);
  });
  test("an error inside a module names the module and its line", async () => {
    const bad = [{ name: "broken", code: "const a = 1;\nnull.x;\n" }];
    const r = await runRequest({ id: 1, code: "api.require('broken');", data: {}, storage: {}, modules: bad });
    expect(r).toMatchObject({ ok: false, module: "broken", line: 2 });
  });
  test("check finds a syntax error in a module without running anything", async () => {
    const bad = [...modules, { name: "typo", code: "const a = 1;\nconst b = ;" }];
    const r = await runRequest({ id: 1, code: "api.alert('ran');", data: {}, storage: {}, modules: bad, check: true });
    expect(r).toMatchObject({ ok: false, module: "typo", line: 2 });
  });
  test("check passes good code and does not run it", async () => {
    const r = await runRequest({ id: 1, code: "api.alert('ran'); return 1;", data: {}, storage: {}, modules, check: true });
    expect(r).toEqual({ id: 1, ok: true, checked: true });
  });
  test("api.store reads and writes the mini app's store", async () => {
    const r = await runRequest({ id: 1, code: "api.store.set('n', (api.store.get('n') || 0) + 1); return api.store.get('n');", data: {}, storage: {}, appStore: { n: 4 } });
    expect(r).toMatchObject({ ok: true, result: 5, appStore: { n: 5 } });
  });
  test("an unknown language is a clear error", async () => {
    const r = await runRequest({ id: 1, code: "print(1)", lang: "cobol", data: {}, storage: {} });
    expect(r.ok).toBe(false);
  });
});

describe("the stuck-app check", () => {
  // The check lives in the sandbox page; it is taken out of the page's source to run here.
  const { SANDBOX_HTML, WORKER_TIMEOUT_MS } = require("../scripts/sandboxHtml.js");
  const src = /function stuck\(s, now\) \{[\s\S]*?\n  \}/.exec(SANDBOX_HTML)[0];
  const stuck = new Function("TIMEOUT_MS", src + "; return stuck;")(WORKER_TIMEOUT_MS);
  const LIMIT = WORKER_TIMEOUT_MS + 1000;

  test("an app that stops answering is stopped", () => {
    const s = { lastPong: 0, lastTick: 0 };
    let now = 0;
    let stopped = false;
    while (!stopped && now < 20000) {
      now += 1000;
      stopped = stuck(s, now);
    }
    expect(stopped).toBe(true);
    expect(now).toBeGreaterThan(LIMIT);
    expect(now).toBeLessThanOrEqual(LIMIT + 1000);
  });

  test("coming back from the background is not being stuck", () => {
    const s = { lastPong: 5000, lastTick: 5000 };
    // SalaryApp was in the background for 10 minutes: the page's timer didn't run.
    expect(stuck(s, 605000)).toBe(false);
    // The app answers again, and stays fine.
    s.lastPong = 605100;
    expect(stuck(s, 606000)).toBe(false);
    // And if it really hangs after coming back, it is still stopped.
    let now = 606000;
    let stopped = false;
    while (!stopped && now < 640000) {
      now += 1000;
      stopped = stuck(s, now);
    }
    expect(stopped).toBe(true);
  });
});
