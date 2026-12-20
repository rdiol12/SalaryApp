import { suggestionsAt, insertSuggestion } from "../editor/codeHelp.js";

test("suggests api members after api.", () => {
  const s = suggestionsAt("return api.", 11);
  expect(s.map((x) => x.label)).toContain("data");
  expect(s.map((x) => x.label)).toContain("saveShift(…)");
});

test("filters by typed text and replaces it", () => {
  const text = "return api.data.mo";
  const s = suggestionsAt(text, text.length);
  expect(s.map((x) => x.label)).toEqual(["month"]);
  const r = insertSuggestion(text, text.length, s[0]);
  expect(r.text).toBe("return api.data.month.");
  expect(r.cursor).toBe(r.text.length);
  expect(suggestionsAt(r.text, r.cursor).map((x) => x.label)).toContain("net");
});

test("start suggestions on an empty editor", () => {
  expect(suggestionsAt("", 0).map((x) => x.label)).toContain("api.");
});

import { localSymbols, moduleExports } from "../editor/codeHelp.js";

test("suggests the code's own names and keywords while typing a word", () => {
  const text = "const total = 1;\nfunction tidy(rows) {}\nret";
  const labels = suggestionsAt(text, text.length).map((x) => x.label);
  expect(labels).toContain("return");
  const t2 = "const total = 1;\nto";
  expect(suggestionsAt(t2, t2.length).map((x) => x.label)).toContain("total");
  expect(localSymbols("const { a, b: c } = x; const f = (p, q = 1) => p; function g(r) {}")).toEqual(
    expect.arrayContaining(["a", "c", "f", "p", "q", "g", "r"]),
  );
});

test("suggests what a module exports after api.require(…). and through a variable", () => {
  const modules = [
    { name: "calc", lang: "js", code: "exports.double = (n) => n * 2;\nmodule.exports.half = (n) => n / 2;" },
    { name: "fmt", lang: "js", code: "module.exports = { money(n) { return n; }, pct: (x) => ({ x }) };" },
    { name: "py", lang: "python", code: "def area(r):\n  return r\n_hidden = 1\nPI = 3.14" },
  ];
  expect(moduleExports(modules[1].code)).toEqual(["money", "pct"]);
  expect(moduleExports(modules[2].code, "python")).toEqual(["area", "PI"]);
  const a = 'return api.require("calc").';
  expect(suggestionsAt(a, a.length, { modules }).map((x) => x.label)).toEqual(["double", "half"]);
  const b = 'const f = api.require("fmt");\nf.mo';
  expect(suggestionsAt(b, b.length, { modules }).map((x) => x.label)).toEqual(["money"]);
  const c = 'api.require("c';
  expect(suggestionsAt(c, c.length, { modules }).map((x) => x.label)).toEqual(["calc"]);
});

test("python keywords for python code", () => {
  const text = "x = 1\nel";
  expect(suggestionsAt(text, text.length, { lang: "python" }).map((x) => x.label)).toContain("elif");
});
