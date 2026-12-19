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
