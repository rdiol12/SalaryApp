/**
 * The sandbox parts the code editor uses: console output for the console
 * panel, and Prettier for the "format" button.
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

const run = (code, extra = {}) => runRequest({ id: 1, code, data: { month: { net: 5000 } }, storage: {}, ...extra });

describe("console", () => {
  test("console.log lines come back with the result", async () => {
    const r = await run('console.log("net", api.data.month.net, { a: 1 });\nconsole.warn("careful");\nreturn 1;');
    expect(r).toMatchObject({ ok: true, result: 1 });
    expect(r.logs).toEqual([
      { level: "log", text: 'net 5000 {"a":1}' },
      { level: "warn", text: "careful" },
    ]);
  });
  test("logs before an error are kept, and the error line is still right", async () => {
    const r = await run('console.log("before");\nnull.x;');
    expect(r).toMatchObject({ ok: false, line: 2 });
    expect(r.logs).toEqual([{ level: "log", text: "before" }]);
  });
  test("modules can log too", async () => {
    const modules = [{ name: "m", lang: "js", code: 'console.log("from module"); exports.x = 2;' }];
    const r = await run('return api.require("m").x;', { modules });
    expect(r).toMatchObject({ ok: true, result: 2, logs: [{ level: "log", text: "from module" }] });
  });
});

describe("format", () => {
  test("tidies a script with return at the top level", async () => {
    const r = await run('const a=api.data.month.net;if(a>1){api.alert("x")}\nreturn a', { format: true });
    expect(r).toEqual({ id: 1, ok: true, formatted: 'const a = api.data.month.net;\nif (a > 1) {\n  api.alert("x");\n}\nreturn a;\n' });
  });
  test("TypeScript and JSX", async () => {
    const ts = await run("const n:number=1", { format: true, lang: "ts" });
    expect(ts.formatted).toBe("const n: number = 1;\n");
    const jsx = await run("export default ()=><View><Text>hi</Text></View>", { format: true, lang: "jsx" });
    expect(jsx.formatted).toContain("<View>\n    <Text>hi</Text>\n  </View>");
  });
  test("code that doesn't parse gives the error and its line", async () => {
    const r = await run("const a = 1;\nconst = 2;", { format: true });
    expect(r).toMatchObject({ ok: false, line: 2 });
  });
});
