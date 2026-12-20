jest.mock("react-native", () => ({ Platform: { OS: "web" } }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));

import { appendText, routeCommand, virtualCwd, shortPath, shellKind, runNative, BAYIT_COMMANDS } from "../nativeShell.js";
import { runCommand, splitArgs, resolvePath, completeLine } from "../shell.js";

const app = {
  id: "m1",
  name: "Demo",
  modules: [{ name: "util", lang: "js", code: "module.exports = { twice: (x) => x * 2 };" }],
  pages: [],
};

describe("terminal routing", () => {
  test("without the real shell everything stays in Bayit", () => {
    expect(routeCommand("ls -la", false)).toBe("bayit");
    expect(routeCommand("grep x modules/*", false)).toBe("bayit");
  });
  test("with the real shell only Bayit's own commands stay", () => {
    expect(routeCommand("ls -la | grep js", true)).toBe("native");
    expect(routeCommand("cd modules", true)).toBe("native");
    expect(routeCommand("  run modules/util.js", true)).toBe("bayit");
    expect(routeCommand('js "1 + 1"', true)).toBe("bayit");
    expect(routeCommand('python -c "print(1)"', true)).toBe("bayit");
    expect(routeCommand("help", true)).toBe("bayit");
    expect(BAYIT_COMMANDS.has("sed")).toBe(false);
  });
  test("real folders map to the app's virtual folders", () => {
    const dir = "file:///var/mobile/Docs/apps/m1/";
    expect(virtualCwd(dir, "/var/mobile/Docs/apps/m1")).toBe("");
    expect(virtualCwd(dir, "/var/mobile/Docs/apps/m1/modules")).toBe("modules");
    expect(virtualCwd(dir, "/var/mobile/Docs")).toBe("");
    expect(shortPath("file:///var/mobile/Docs/", "/var/mobile/Docs/apps/m1")).toBe("~/apps/m1");
    expect(shortPath("file:///var/mobile/Docs/", "/var/mobile/Docs")).toBe("~");
    expect(shortPath("file:///var/mobile/Docs/", "/tmp")).toBe("/tmp");
  });
  test("no real shell on the web: runNative answers at once", async () => {
    expect(shellKind()).toBe(null);
    const r = runNative("ls");
    expect(r.id).toBe(null);
    await expect(r.done).resolves.toMatchObject({ status: 127 });
  });
});

describe("Bayit's own commands", () => {
  test("splitArgs keeps quoted text together", () => {
    expect(splitArgs(`js "a b" 'c d' e`)).toEqual(["js", "a b", "c d", "e"]);
    expect(splitArgs(`x ""`)).toEqual(["x", ""]);
  });
  test("resolvePath walks .. and /", () => {
    expect(resolvePath("modules", "../app.json")).toBe("app.json");
    expect(resolvePath("modules", "/screens")).toBe("screens");
  });
  test("ls, cd and cat on the virtual folder", async () => {
    const ctx = { app, cwd: "" };
    const ls = await runCommand("ls", ctx);
    expect(ls.out.map((l) => l.text)).toEqual(expect.arrayContaining(["modules/", "app.json"]));
    const cd = await runCommand("cd modules", ctx);
    expect(cd.cwd).toBe("modules");
    const cat = await runCommand("cat util.js", { app, cwd: "modules" });
    expect(cat.out[0].text).toContain("twice");
    const bad = await runCommand("cd nowhere", ctx);
    expect(bad.out[0].kind).toBe("err");
  });
  test("touch and rm change the app's modules", async () => {
    let current = app;
    const ctx = { app, cwd: "modules", setApp: (a) => (current = a) };
    await runCommand("touch extra.py", ctx);
    expect(current.modules.map((m) => m.name)).toContain("extra");
    await runCommand("rm util.js", { ...ctx, app: current });
    expect(current.modules.map((m) => m.name)).not.toContain("util");
  });
  test("js runs in the sandbox host and shows the value", async () => {
    const host = { run: jest.fn(async () => ({ ok: true, result: 2, logs: [{ level: "log", text: "hi" }] })) };
    const r = await runCommand("js 1 + 1", { app, cwd: "", host });
    expect(host.run).toHaveBeenCalledWith("return (1 + 1);", expect.objectContaining({ lang: "js" }));
    expect(r.out.map((l) => l.text)).toEqual(["hi", "2"]);
  });
  test("unknown commands say so", async () => {
    const r = await runCommand("frobnicate", { app, cwd: "" });
    expect(r.out[0].text).toMatch(/command not found/);
  });
  test("tab completes commands and files", () => {
    expect(completeLine("tou", { app, cwd: "" }).text).toBe("touch ");
    expect(completeLine("cat modules/ut", { app, cwd: "" }).text).toBe("cat modules/util.js ");
  });
});

describe("streamed terminal output", () => {
  test("a chunk that ends mid-line continues on the next chunk", () => {
    let lines = [];
    lines = appendText(lines, "hel", "out");
    lines = appendText(lines, "lo\nwor", "out");
    lines = appendText(lines, "ld\n", "out");
    expect(lines.map((l) => l.text)).toEqual(["hello", "world", ""]);
    expect(lines[1].open).toBe(false);
  });
  test("errors don't join output lines", () => {
    let lines = appendText([], "a", "out");
    lines = appendText(lines, "oops\n", "err");
    expect(lines.map((l) => [l.text, l.kind])).toEqual([["a", "out"], ["oops", "err"], ["", "err"]]);
  });
  test("old lines drop off the top", () => {
    const lines = appendText([], "1\n2\n3\n4\n", "out", 3);
    expect(lines.map((l) => l.text)).toEqual(["3", "4", ""]);
  });
});
