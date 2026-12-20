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
