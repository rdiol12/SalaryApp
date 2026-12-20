/**
 * The extra languages in the script sandbox (TypeScript, Lua, Python),
 * run here in Node with the same runtimes the phone gets.
 * @jest-environment node
 */
import { SANDBOX_HTML, LANG_SOURCES } from "../scripts/sandboxHtml.js";

const src = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function runRequest(req)"), SANDBOX_HTML.indexOf("  var workerUrls"));
// eslint-disable-next-line no-new-func
const runRequest = new Function(`${src}; return runRequest;`)();

beforeAll(() => {
  globalThis.self = globalThis;
  globalThis.location = { href: "file:///sandbox" };
  globalThis.__sandboxLangs = {};
  globalThis.__installLang = (lang) => {
    if (globalThis.__sandboxLangs[lang]) return;
    (0, eval)(LANG_SOURCES[lang]);
  };
});

const run = (code, lang, extra = {}) =>
  runRequest({ id: 1, code, lang, data: { month: { net: 5000, hours: 100 } }, storage: {}, appStore: {}, ...extra });

describe("TypeScript", () => {
  test("types are removed and it runs, with return at the top", async () => {
    const r = await run("const perHour: number = api.data.month.net / api.data.month.hours;\nreturn api.block('text', { text: String(perHour) });", "ts");
    expect(r).toMatchObject({ ok: true, result: { type: "text", props: { text: "50" } } });
  });
  test("a syntax error gives its line", async () => {
    const r = await run("const a: number = 1;\nconst b: = 2;\nreturn a;", "ts");
    expect(r).toMatchObject({ ok: false, line: 2 });
  });
  test("a TypeScript module with export, from a JavaScript script", async () => {
    const modules = [{ name: "calc", lang: "ts", code: "export function double(n: number): number { return n * 2; }" }];
    const r = await run("return api.require('calc').double(21);", "js", { modules });
    expect(r).toMatchObject({ ok: true, result: 42 });
  });
});

describe("Lua", () => {
  test("reads data, calls the api and returns tables as blocks", async () => {
    const code = [
      'local perHour = api.data.month.net / api.data.month.hours',
      'api.alert("hi")',
      'api.store.set("last", { n = perHour })',
      'return api.block("statCard", { label = "per hour", value = perHour })',
    ].join("\n");
    const r = await run(code, "lua");
    expect(r.ok).toBe(true);
    expect(r.result).toEqual({ type: "statCard", props: { label: "per hour", value: 50 } });
    expect(r.alerts).toEqual(["hi"]);
    expect(r.appStore).toEqual({ last: { n: 50 } });
  });
  test("lists come back as arrays", async () => {
    const r = await run("return { 1, 2, 3 }", "lua");
    expect(r).toMatchObject({ ok: true, result: [1, 2, 3] });
  });
  test("a syntax error gives its line", async () => {
    const r = await run("local a = 1\nlocal b = = 2\nreturn a", "lua", { check: true });
    expect(r).toMatchObject({ ok: false, line: 2 });
  });
  test("a runtime error gives its line", async () => {
    const r = await run("local a = 1\nlocal b = nil\nreturn b.x", "lua");
    expect(r).toMatchObject({ ok: false, line: 3 });
  });
});

describe("Python (MicroPython)", () => {
  jest.setTimeout(20000);
  // MicroPython's loader takes the Node path when it sees `process`; hide
  // it, so it loads like in the phone's sandbox (fetching the data: URL).
  let saved;
  beforeEach(() => {
    saved = globalThis.process;
    globalThis.process = undefined;
  });
  afterEach(() => {
    globalThis.process = saved;
  });
  test("import api, plain dicts out, result is shown", async () => {
    const code = [
      "import api",
      "per_hour = api.data['month']['net'] / api.data['month']['hours']",
      "api.alert('hi')",
      "api.store.set('n', (api.store.get('n', 0)) + 1)",
      "result = api.block('statCard', {'label': 'per hour', 'value': per_hour})",
    ].join("\n");
    const r = await run(code, "python", { appStore: { n: 2 } });
    expect(r.ok).toBe(true);
    expect(r.result).toEqual({ type: "statCard", props: { label: "per hour", value: 50 } });
    expect(r.alerts).toEqual(["hi"]);
    expect(r.appStore).toEqual({ n: 3 });
  });
  test("print() shows as a message", async () => {
    const r = await run("print('hello', 1 + 1)", "python");
    expect(r).toMatchObject({ ok: true, alerts: ["hello 2"] });
  });
  test("Python modules are imported with import", async () => {
    const modules = [{ name: "helpers", lang: "python", code: "def double(x):\n    return x * 2\n" }];
    const r = await run("import helpers\nresult = helpers.double(21)", "python", { modules });
    expect(r).toMatchObject({ ok: true, result: 42 });
  });
  test("a syntax error is found by check, with its line", async () => {
    const r = await run("a = 1\nb = (\nc = 2 3", "python", { check: true });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/SyntaxError/);
    expect(r.line).toBeGreaterThanOrEqual(2);
  });
  test("an error in a module names the module", async () => {
    const modules = [{ name: "bad", lang: "python", code: "def boom():\n    raise ValueError('nope')\n" }];
    const r = await run("import bad\nbad.boom()", "python", { modules });
    expect(r).toMatchObject({ ok: false, module: "bad", line: 2 });
    expect(r.error).toMatch(/ValueError: nope/);
  });
  test("check finds a broken Python module", async () => {
    const modules = [{ name: "broken", lang: "python", code: "def f(:\n  pass" }];
    const r = await run("", "js", { modules, check: true });
    expect(r).toMatchObject({ ok: false, module: "broken" });
  });
});
