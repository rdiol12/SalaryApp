/**
 * The real shell under the code editor's terminal (modules/bayit-shell):
 *   iPhone:  ios_system, the engine behind a-Shell: ls, cp, mv, rm, mkdir,
 *            grep, sed, awk, find, tar, gzip, diff, … with pipes (|),
 *            redirects (>, >>, <), ; and &&. Commands run inside Bayit,
 *            limited to Bayit's own folder. No network commands.
 *   Android: the phone's own shell (/system/bin/sh with toybox).
 * Commands that need Bayit itself (run a script, js/python/lua, check,
 * format, npm, open) stay in shell.js and run in the script sandbox: see
 * routeCommand. Older builds without the module, and the web, use shell.js
 * for everything.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { splitArgs } from "./shell.js";

const native = Platform.OS === "ios" || Platform.OS === "android";
const Native = native ? requireOptionalNativeModule("BayitShell") : null;

/** "ios_system", "android", or null when this build has no real shell. */
export const shellKind = () => (Native ? Native.kind || "native" : null);

/** Commands that Bayit answers itself, even when the real shell is there. */
export const BAYIT_COMMANDS = new Set(["help", "clear", "history", "run", "js", "node", "python", "python3", "lua", "check", "format", "npm", "open"]);

/** "bayit" (shell.js) or "native" (the real shell) for one command line. */
export function routeCommand(line, hasNative) {
  if (!hasNative) return "bayit";
  const first = splitArgs(String(line || "").trim())[0] || "";
  return BAYIT_COMMANDS.has(first) ? "bayit" : "native";
}

const plain = (p) => String(p || "").replace(/^file:\/\//, "").replace(/\/+$/, "");

/** The app's folder in shell.js terms ("", "modules", …) for a real folder, or "" outside it. */
export function virtualCwd(appDir, realCwd) {
  const base = plain(appDir);
  const here = plain(realCwd);
  if (!base || !here.startsWith(base)) return "";
  return here.slice(base.length).replace(/^\/+/, "");
}

/** The prompt's folder: "~" is Bayit's documents folder. */
export function shortPath(root, realCwd) {
  const base = plain(root);
  const here = plain(realCwd);
  if (base && here.startsWith(base)) return `~${here.slice(base.length)}` || "~";
  return here || "/";
}

/** Adds streamed text to the screen lines: a chunk may end in the middle of a line. */
export function appendText(lines, text, kind, maxLines = 1500) {
  const out = lines.slice();
  const parts = String(text).split("\n");
  parts.forEach((part, i) => {
    const last = out[out.length - 1];
    if (i === 0 && last && last.open && last.kind === kind) out[out.length - 1] = { ...last, text: last.text + part };
    else out.push({ text: part, kind, open: true });
    if (i < parts.length - 1) out[out.length - 1] = { ...out[out.length - 1], open: false };
  });
  // A final empty open line only waits for more text.
  return out.length > maxLines ? out.slice(out.length - maxLines) : out;
}

let seq = 0;
const listeners = new Map(); // id -> { onOutput, resolve }
let subscribed = false;

function listen() {
  if (subscribed || !Native?.addListener) return;
  subscribed = true;
  Native.addListener("shellOutput", (e) => {
    const l = e && listeners.get(e.id);
    if (!l) return;
    if (e.done) {
      listeners.delete(e.id);
      l.resolve({ status: typeof e.status === "number" ? e.status : 0, cwd: e.cwd || null });
    } else if (e.text) l.onOutput?.(e.text, e.stream === "err" ? "err" : "out");
  });
}

/**
 * Runs one command line in the real shell.
 * Returns { id, done: Promise<{ status, cwd }> }; output arrives through
 * onOutput(text, "out" | "err") as it is written.
 */
export function runNative(command, { cwd, root, onOutput } = {}) {
  if (!Native) return { id: null, done: Promise.resolve({ status: 127, cwd: null, error: "no shell" }) };
  listen();
  const id = `t${Date.now().toString(36)}${(seq++).toString(36)}`;
  let resolve;
  const done = new Promise((r) => (resolve = r));
  listeners.set(id, { onOutput, resolve });
  let started;
  try {
    started = Native.start(id, command, cwd || "", root || "");
  } catch (e) {
    started = { ok: false, error: e?.message || String(e) };
  }
  if (!started?.ok) {
    listeners.delete(id);
    return { id: null, done: Promise.resolve({ status: 1, cwd: null, error: started?.error || "could not start" }) };
  }
  return { id, done };
}

/** Types into the running command; close sends end of input (Ctrl-D). */
export function sendInput(id, text, close = false) {
  if (Native && id) Native.input(id, text || "", !!close);
}

/** Stops the running command (Ctrl-C). */
export function stopNative(id) {
  if (Native && id) Native.stop(id);
}

/** Every command of the real shell, for help and completion. */
export async function nativeCommands() {
  if (!Native?.commands) return [];
  try {
    return await Native.commands();
  } catch {
    return [];
  }
}
