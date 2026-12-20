import { tokenize, decorate, matchBracket } from "../editor/codeTokens.js";
import {
  smartType, typeKey, indent, outdent, toggleComment, moveCursor, lineStart, lineOf,
  emptyHistory, record, undo, redo, findAll, nextMatch, replaceAll, diffEdit,
} from "../editor/codeEdit.js";

const types = (code, lang) => tokenize(code, lang).filter((t) => t.text.trim()).map((t) => [t.text.trim(), t.type]);

describe("tokenize", () => {
  test("joins back to the same text", () => {
    const code = 'const a = "x\\"y"; // hi\n/* c */ return api.data.month.net * 1.5e3;';
    expect(tokenize(code).map((t) => t.text).join("")).toBe(code);
  });
  test("JavaScript kinds", () => {
    expect(types('const n = api.block("x", 2); // note')).toEqual([
      ["const", "keyword"], ["n", "plain"], ["=", "punct"], ["api", "plain"], [".", "punct"], ["block", "func"],
      ["(", "bracket"], ['"x"', "string"], [",", "punct"], ["2", "number"], [")", "bracket"], [";", "punct"], ["// note", "comment"],
    ]);
    expect(types("a.b")).toEqual([["a", "plain"], [".", "punct"], ["b", "prop"]]);
  });
  test("JSX tags, not less-than", () => {
    expect(types("return <View style={s}></View>")).toEqual(expect.arrayContaining([["View", "tag"]]));
    expect(types("a < b").find((t) => t[0] === "b")[1]).toBe("plain");
  });
  test("Python and Lua comments and keywords", () => {
    expect(types("def f(x):  # hi\n  return None", "python")).toEqual(expect.arrayContaining([["def", "keyword"], ["# hi", "comment"], ["None", "atom"]]));
    expect(types("local x = nil -- c", "lua")).toEqual(expect.arrayContaining([["local", "keyword"], ["-- c", "comment"], ["nil", "atom"]]));
  });
  test("HTML", () => {
    expect(types('<div class="a">hi</div>', "html")).toEqual(expect.arrayContaining([["div", "tag"], ["class", "attr"], ['"a"', "string"]]));
  });
});

test("decorate splits tokens under marks", () => {
  const out = decorate(tokenize("const total"), [{ start: 2, end: 8, mark: "find" }]);
  expect(out.map((t) => t.text).join("")).toBe("const total");
  expect(out.filter((t) => t.marks).map((t) => t.text).join("")).toBe("nst to");
});

test("matching bracket, skipping strings", () => {
  const code = 'f(a, "(", [1]) ';
  expect(matchBracket(code, 2)).toEqual([1, 13]);
  expect(matchBracket(code, 14)).toEqual([13, 1]);
  expect(matchBracket(code, 4)).toBeNull();
});

describe("smart typing", () => {
  test("closes brackets and quotes", () => {
    expect(smartType("f", "f(", 1)).toEqual({ text: "f()", cursor: 2 });
    expect(smartType("x = ", 'x = "', 4)).toEqual({ text: 'x = ""', cursor: 5 });
    expect(smartType("don", "don'", 3)).toBeNull();
  });
  test("steps over a closer that is there", () => {
    expect(smartType("f()", "f())", 2)).toEqual({ text: "f()", cursor: 3 });
  });
  test("backspace removes an empty pair", () => {
    expect(smartType("f()", "f)", 2)).toEqual({ text: "f", cursor: 1 });
  });
  test("enter keeps the indent and opens blocks", () => {
    expect(smartType("  a", "  a\n", 3)).toEqual({ text: "  a\n  ", cursor: 6 });
    expect(smartType("if (x) {}", "if (x) {\n}", 8)).toEqual({ text: "if (x) {\n  \n}", cursor: 11 });
    expect(smartType("def f():", "def f():\n", 8, "python")).toEqual({ text: "def f():\n  ", cursor: 11 });
    expect(smartType("a", "a\n", 1)).toBeNull();
  });
  test("a paste is left alone", () => {
    expect(smartType("a", "a(b)", 1)).toBeNull();
  });
  test("diffEdit finds the change with repeated letters", () => {
    expect(diffEdit("aa", "aaa", 1)).toEqual({ at: 1, removed: 0, inserted: "a" });
  });
});

describe("keys and lines", () => {
  test("coding keys", () => {
    expect(typeKey("ab", { start: 1, end: 1 }, "(")).toEqual({ text: "a()b", sel: { start: 2, end: 2 } });
    expect(typeKey("ab", { start: 0, end: 2 }, '"')).toEqual({ text: '"ab"', sel: { start: 1, end: 3 } });
    expect(typeKey("a;", { start: 1, end: 1 }, ";").text).toBe("a;;");
  });
  test("indent and outdent lines", () => {
    expect(indent("a\nb", { start: 0, end: 3 }).text).toBe("  a\n  b");
    expect(outdent("  a\n  b", { start: 0, end: 7 }).text).toBe("a\nb");
    expect(indent("a", { start: 1, end: 1 })).toEqual({ text: "a  ", sel: { start: 3, end: 3 } });
  });
  test("toggle comment", () => {
    const on = toggleComment("  a\n  b", { start: 0, end: 7 });
    expect(on.text).toBe("  // a\n  // b");
    expect(toggleComment(on.text, { start: 0, end: on.text.length }).text).toBe("  a\n  b");
    expect(toggleComment("x = 1", { start: 0, end: 0 }, "python").text).toBe("# x = 1");
  });
  test("cursor moves and lines", () => {
    const text = "abc\nd\nefgh";
    expect(moveCursor(text, 2, "down")).toBe(5);
    expect(moveCursor(text, 5, "down")).toBe(7);
    expect(moveCursor(text, 8, "up")).toBe(5);
    expect(lineStart(text, 3)).toBe(6);
    expect(lineOf(text, 7)).toEqual({ line: 3, col: 1, start: 6 });
  });
});

test("undo history joins quick typing into one step", () => {
  let h = emptyHistory("");
  h = record(h, "a", { start: 1, end: 1 }, { now: 1000 });
  h = record(h, "ab", { start: 2, end: 2 }, { now: 1200 });
  h = record(h, "ab;", { start: 3, end: 3 }, { now: 5000 });
  h = undo(h);
  expect(h.now.text).toBe("ab");
  h = undo(h);
  expect(h.now.text).toBe("");
  h = redo(redo(h));
  expect(h.now.text).toBe("ab;");
  expect(undo(emptyHistory("x")).now.text).toBe("x");
});

test("find and replace", () => {
  const m = findAll("Net net NET", "net");
  expect(m).toHaveLength(3);
  expect(findAll("Net net", "net", { caseSensitive: true })).toEqual([{ start: 4, end: 7 }]);
  expect(nextMatch(m, 1)).toBe(1);
  expect(nextMatch(m, 9)).toBe(0);
  expect(nextMatch(m, 4, true)).toBe(0);
  expect(replaceAll("a.b.c", ".", "-")).toEqual({ text: "a-b-c", count: 2 });
});
