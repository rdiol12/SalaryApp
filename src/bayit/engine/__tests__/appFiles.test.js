jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
import { listAppFiles, writeAppFile, addModuleFile, deleteModuleFile } from "../appFiles.js";
import { buildPrompt, parseAnswer, promptForCopy, lineChanges } from "../editor/aiClient.js";

const app = {
  id: "mabc",
  name: "Tips",
  modules: [{ name: "calc", lang: "js", code: "exports.x = 1;" }],
  layout: {
    tabs: ["p1"],
    pages: {
      p1: {
        title: "Home",
        root: {
          id: "r",
          type: "scroll",
          children: [
            { id: "b1", type: "script", props: { code: "return 1;", lang: "js", buttonLabel: "Run" } },
            { id: "b2", type: "react", props: { code: "export default () => null;" } },
            { id: "b3", type: "html", props: { html: "<b>hi</b>" } },
            { id: "b4", type: "text", props: { text: "x" } },
          ],
        },
      },
    },
  },
};

test("lists the app as a folder", () => {
  expect(listAppFiles(app).map((f) => f.path)).toEqual([
    "app.json",
    "modules/calc.js",
    "screens/Home/Run.js",
    "screens/Home/react-1.jsx",
    "screens/Home/html-1.html",
  ]);
  expect(listAppFiles(app)[0].readOnly).toBe(true);
});

test("writes a file back into the app", () => {
  const a = writeAppFile(app, "screens/Home/Run.js", "return 2;");
  expect(a.layout.pages.p1.root.children[0].props.code).toBe("return 2;");
  expect(app.layout.pages.p1.root.children[0].props.code).toBe("return 1;");
  const b = writeAppFile(app, "modules/calc.js", "exports.x = 3;");
  expect(b.modules[0].code).toBe("exports.x = 3;");
  expect(writeAppFile(app, "app.json", "{}")).toBe(app);
  const c = writeAppFile(app, "modules/new.py", "def f(): pass");
  expect(c.modules.find((m) => m.name === "new")).toEqual({ name: "new", lang: "python", code: "def f(): pass" });
});

test("adds and deletes module files", () => {
  const r = addModuleFile(app, "utils.ts");
  expect(r.path).toBe("modules/utils.ts");
  expect(addModuleFile(r.app, "utils.ts")).toBeNull();
  expect(deleteModuleFile(r.app, "modules/utils.ts").modules.map((m) => m.name)).toEqual(["calc"]);
});

describe("AI helper", () => {
  test("prompt holds the request and the files", () => {
    const p = buildPrompt({ request: "add a total", active: { path: "a.js", lang: "js", code: "x" }, files: [{ path: "modules/m.js", lang: "js", code: "y" }] });
    expect(p.user).toContain("Request: add a total");
    expect(p.user).toContain("--- modules/m.js");
    expect(promptForCopy(p)).toContain("JSON only");
  });
  test("reads answers with or without a code block", () => {
    const json = '{"summary":"done","files":[{"path":"./a.js","content":"z"}]}';
    expect(parseAnswer(json)).toEqual({ summary: "done", changes: [{ path: "a.js", content: "z" }] });
    expect(parseAnswer("Here you go:\n```json\n" + json + "\n```\nEnjoy")).toEqual({ summary: "done", changes: [{ path: "a.js", content: "z" }] });
    expect(() => parseAnswer("no json here")).toThrow();
  });
  test("counts changed lines", () => {
    expect(lineChanges("a\nb\nc", "a\nB\nc\nd")).toEqual({ added: 2, removed: 1 });
  });
});
