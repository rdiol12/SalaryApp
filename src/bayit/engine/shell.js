/**
 * The commands of the code workspace's terminal that Bayit answers itself,
 * on the app's folder (see appFiles.js) and in the script sandbox. With the
 * real shell (nativeShell.js: ios_system on iPhone, the system shell on
 * Android), only run/js/node/python/lua/check/format/open/help come here
 * and everything else is a real command; without it, all of these do:
 *   ls, cd, pwd, cat, tree, touch, rm, open, clear, help, history
 *   run <file>, js <code>, node -e <code>, python -c <code>, lua -e <code>
 *   check [file], format <file>
 *   npm install <pkg>, npm uninstall <pkg>, npm ls   (online only for install)
 * runCommand(line, ctx) never throws: it returns { out: [{ text, kind }], cwd?, clear? }.
 */
import { listAppFiles, writeAppFile, addModuleFile, deleteModuleFile } from "./appFiles.js";

/** Splits a command line into words, keeping "quoted text" together. */
export function splitArgs(line) {
  const out = [];
  let cur = "";
  let quote = null;
  let any = false;
  const s = String(line || "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === "\\" && s[i + 1] === quote) {
        cur += quote;
        i += 1;
      } else if (c === quote) quote = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      any = true;
    } else if (/\s/.test(c)) {
      if (cur || any) out.push(cur);
      cur = "";
      any = false;
    } else cur += c;
  }
  if (cur || any) out.push(cur);
  return out;
}

/** A path from the current folder ("" is the app's folder). */
export function resolvePath(cwd, p) {
  const parts = p && p.startsWith("/") ? [] : String(cwd || "").split("/").filter(Boolean);
  for (const seg of String(p || "").split("/")) {
    if (!seg || seg === "." || seg === "~") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

/** Folders of the app (each file's folder and their parents). */
export function foldersOf(files) {
  const dirs = new Set([""]);
  files.forEach((f) => {
    const parts = f.folder ? f.folder.split("/") : [];
    for (let k = 1; k <= parts.length; k++) dirs.add(parts.slice(0, k).join("/"));
  });
  dirs.add("modules");
  return dirs;
}

const HELP = [
  "Bayit commands:",
  "ls [folder]        list files            cd <folder>      change folder",
  "cat <file>         show a file           tree             the whole folder",
  "touch <file>       new module file       rm <file>        delete a module",
  "open <file>        open in the editor    clear            clear the screen",
  "run <file>         run a script and show its console and result",
  "js <code>          run JavaScript        node -e <code>   same",
  "python -c <code>   run Python            lua -e <code>    run Lua",
  "check [file]       syntax check          format <file>    tidy with Prettier",
  "npm install <pkg>  download a package (goes online)",
  "npm uninstall <pkg>, npm ls",
  "history            earlier commands      Up/down arrows bring them back",
];

const line = (text, kind = "out") => ({ text: String(text), kind });

function describe(answer) {
  const out = [];
  (answer.logs || []).forEach((l) => out.push(line(l.text, l.level === "error" ? "err" : l.level === "warn" ? "warn" : "out")));
  (answer.alerts || []).forEach((a) => out.push(line(a)));
  if (!answer.ok) {
    const where = answer.module ? ` (${answer.module}${answer.line ? `:${answer.line}` : ""})` : answer.line ? ` (line ${answer.line})` : "";
    out.push(line(`${answer.error}${where}`, "err"));
    return out;
  }
  (answer.actions || []).forEach((a) => out.push(line(`→ ${a.action} ${JSON.stringify(a.args || {})}`, "dim")));
  if (answer.result !== null && answer.result !== undefined) out.push(line(typeof answer.result === "string" ? answer.result : JSON.stringify(answer.result, null, 2), "result"));
  return out;
}

const FORMATTABLE = new Set(["js", "ts", "jsx"]);

/**
 * ctx: { app, setApp(nextApp), cwd, host ({ run }), data, open(path),
 *        history: [lines], npm: { install(spec) → message, uninstall(name) → message, list() → [{ name, version, user }] } }
 */
export async function runCommand(input, ctx) {
  const words = splitArgs(input);
  if (!words.length) return { out: [] };
  const [cmd, ...args] = words;
  const files = listAppFiles(ctx.app);
  const dirs = foldersOf(files);
  const cwd = ctx.cwd || "";
  const fileAt = (p) => files.find((f) => f.path === resolvePath(cwd, p));
  const need = (p) => {
    const f = p ? fileAt(p) : null;
    if (!f) throw new Error(p ? `${p}: no such file` : "missing file name");
    return f;
  };
  const modules = ctx.app.modules || [];
  const run = (code, lang, extra = {}) => ctx.host.run(code, { data: ctx.data || {}, lang, modules, appStore: {}, ...extra });

  try {
    switch (cmd) {
      case "help":
        return { out: HELP.map((h) => line(h, "dim")) };
      case "clear":
        return { out: [], clear: true };
      case "pwd":
        return { out: [line(`~/apps/${ctx.app.name || ctx.app.id}${cwd ? `/${cwd}` : ""}`)] };
      case "uname":
        return { out: [line("Bayit sandbox (JavaScript, TypeScript, Python, Lua)")] };
      case "history":
        return { out: (ctx.history || []).map((h, i) => line(`${String(i + 1).padStart(4)}  ${h}`, "dim")) };
      case "cd": {
        const to = resolvePath(cwd, args[0] || "/");
        if (!dirs.has(to)) return { out: [line(`cd: ${args[0]}: no such folder`, "err")] };
        return { out: [], cwd: to };
      }
      case "ls": {
        const at = resolvePath(cwd, args[0] || ".");
        if (!dirs.has(at)) {
          const f = fileAt(args[0]);
          return { out: [f ? line(f.name) : line(`ls: ${args[0]}: no such file or folder`, "err")] };
        }
        const subdirs = [...dirs].filter((d) => d && d.split("/").slice(0, -1).join("/") === at).map((d) => `${d.split("/").pop()}/`);
        const here = files.filter((f) => f.folder === at).map((f) => f.name);
        return { out: [...subdirs.map((d) => line(d, "dir")), ...here.map((n) => line(n))] };
      }
      case "tree": {
        const out = [line(".", "dir")];
        const walk = (dir, depth) => {
          [...dirs]
            .filter((d) => d && d.split("/").slice(0, -1).join("/") === dir)
            .sort()
            .forEach((d) => {
              out.push(line(`${"  ".repeat(depth)}${d.split("/").pop()}/`, "dir"));
              walk(d, depth + 1);
            });
          files.filter((f) => f.folder === dir).forEach((f) => out.push(line(`${"  ".repeat(depth)}${f.name}`)));
        };
        walk(cwd, 1);
        return { out };
      }
      case "cat":
        return { out: [line(need(args[0]).code)] };
      case "open":
        ctx.open?.(need(args[0]).path);
        return { out: [] };
      case "touch": {
        const p = resolvePath(cwd, args[0] || "");
        if (fileAt(args[0] || "")) return { out: [] };
        if (!/^modules\/[^/]+$/.test(p)) return { out: [line("touch: new files go in modules/", "err")] };
        const r = addModuleFile(ctx.app, p.slice("modules/".length));
        if (!r) return { out: [line(`touch: ${args[0]}: can't make this file (use .js .ts .jsx .py .lua)`, "err")] };
        ctx.setApp(r.app);
        return { out: [line(`created ${r.path}`, "dim")] };
      }
      case "rm": {
        const f = need(args[0]);
        if (f.kind !== "module") return { out: [line(`rm: ${f.path}: only module files can be deleted here`, "err")] };
        ctx.setApp(deleteModuleFile(ctx.app, f.path));
        return { out: [line(`removed ${f.path}`, "dim")] };
      }
      case "run": {
        const f = need(args[0]);
        if (f.lang === "html" || f.lang === "jsx" || f.lang === "json") return { out: [line(`run: ${f.path}: open this screen to see it`, "err")] };
        if (f.kind === "module") {
          const name = f.module;
          return { out: describe(await run(`return api.require(${JSON.stringify(name)});`, "js")) };
        }
        return { out: describe(await run(f.code, f.lang)) };
      }
      case "js":
      case "node": {
        let code = args.join(" ");
        if (cmd === "node") {
          if (args[0] !== "-e" && args[0] !== "-p") return { out: [line("node: use node -e \"code\" (or run <file>)", "err")] };
          code = args.slice(1).join(" ");
        }
        if (!code.trim()) return { out: [line(`${cmd}: nothing to run`, "err")] };
        // A bare expression shows its value, like a console.
        const expr = !/^\s*(const|let|var|if|for|while|return|function|class|try|throw)\b/.test(code) && !code.includes(";");
        return { out: describe(await run(expr ? `return (${code});` : code, "js")) };
      }
      case "python":
      case "python3":
      case "lua": {
        const flag = cmd === "lua" ? "-e" : "-c";
        if (args[0] !== flag) return { out: [line(`${cmd}: use ${cmd} ${flag} "code" (or run <file>)`, "err")] };
        return { out: describe(await run(args.slice(1).join(" "), cmd === "lua" ? "lua" : "python")) };
      }
      case "check": {
        const list = args.length ? args.map(need) : files.filter((f) => !f.readOnly && f.lang !== "html" && f.lang !== "json");
        const out = [];
        for (const f of list) {
          const others = modules.filter((m) => m.name !== f.module);
          const answer =
            f.kind === "module"
              ? await ctx.host.run("", { check: true, modules: [...others, { name: f.module, lang: f.lang, code: f.code }] })
              : await ctx.host.run(f.code, { check: true, lang: f.lang, modules });
          out.push(answer.ok ? line(`✓ ${f.path}`, "ok") : line(`✗ ${f.path}${answer.line ? `:${answer.line}` : ""}  ${answer.error}`, "err"));
        }
        return { out: out.length ? out : [line("nothing to check", "dim")] };
      }
      case "format": {
        const f = need(args[0]);
        if (!FORMATTABLE.has(f.lang)) return { out: [line(`format: only .js .ts .jsx files`, "err")] };
        const answer = await ctx.host.run(f.code, { format: true, lang: f.lang });
        if (!answer.ok) return { out: [line(`format: ${answer.error}`, "err")] };
        if (answer.formatted !== f.code) ctx.setApp(writeAppFile(ctx.app, f.path, answer.formatted));
        return { out: [line(`formatted ${f.path}`, "dim")] };
      }
      case "npm": {
        const [sub, ...rest] = args;
        if (!ctx.npm) return { out: [line("npm: add packages on the app's page (Packages)", "err")] };
        if (sub === "install" || sub === "i" || sub === "add") {
          if (!rest.length) return { out: [line("npm install <package>[@version]", "err")] };
          const out = [];
          for (const spec of rest) out.push(line(await ctx.npm.install(spec), "ok"));
          return { out };
        }
        if (sub === "uninstall" || sub === "remove" || sub === "rm") {
          const out = [];
          for (const name of rest) out.push(line(await ctx.npm.uninstall(name), "dim"));
          return { out };
        }
        if (sub === "ls" || sub === "list") {
          const list = await ctx.npm.list();
          return { out: list.length ? list.map((p) => line(`${p.user ? "" : "  └ "}${p.name}@${p.version}`, p.user ? "out" : "dim")) : [line("(no packages)", "dim")] };
        }
        return { out: [line("npm install <pkg> · npm uninstall <pkg> · npm ls", "err")] };
      }
      default:
        return { out: [line(`${cmd}: command not found. Type help`, "err")] };
    }
  } catch (e) {
    return { out: [line(`${cmd}: ${e?.message || e}`, "err")] };
  }
}

/** Completes the last word: a command, or a file/folder from the current folder. */
export function completeLine(input, ctx) {
  const words = splitArgs(input);
  const ends = /\s$/.test(input);
  const last = ends ? "" : words[words.length - 1] || "";
  const first = words.length <= 1 && !ends;
  const files = listAppFiles(ctx.app);
  const cwd = ctx.cwd || "";
  let options;
  if (first) {
    options = ["help", "clear", "pwd", "ls", "cd", "cat", "tree", "touch", "rm", "open", "run", "js", "node", "python", "lua", "check", "format", "npm", "history"];
  } else {
    const base = last.includes("/") ? last.slice(0, last.lastIndexOf("/") + 1) : "";
    const dir = resolvePath(cwd, base);
    const dirs = [...foldersOf(files)].filter((d) => d && d.split("/").slice(0, -1).join("/") === dir).map((d) => `${base}${d.split("/").pop()}/`);
    const names = files.filter((f) => f.folder === dir).map((f) => `${base}${f.name}`);
    options = [...dirs, ...names];
  }
  const hits = options.filter((o) => o.startsWith(last));
  if (!hits.length) return { text: input, options: [] };
  let common = hits[0];
  hits.forEach((h) => {
    while (!h.startsWith(common)) common = common.slice(0, -1);
  });
  const done = hits.length === 1 && !common.endsWith("/") ? `${common} ` : common;
  return { text: input.slice(0, input.length - last.length) + done, options: hits.length > 1 ? hits : [] };
}
