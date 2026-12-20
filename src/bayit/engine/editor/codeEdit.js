// Editing helpers for the code editor: smart typing (closing brackets and
// quotes, keeping the indent), the coding keys, comment toggling, moving
// the cursor, undo history and find/replace. Pure functions, easy to test.

export const INDENT = "  ";
const PAIRS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };
const CLOSERS = new Set([")", "]", "}"]);

/** Start offset of each line, and helpers between offsets and lines. */
export function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return starts;
}

export function lineOf(text, pos) {
  const starts = lineStarts(text);
  let line = 0;
  while (line + 1 < starts.length && starts[line + 1] <= pos) line += 1;
  return { line: line + 1, col: pos - starts[line], start: starts[line] };
}

/** Offset of the start of a line (1-based), clamped to the text. */
export function lineStart(text, line) {
  const starts = lineStarts(text);
  return starts[Math.max(0, Math.min(starts.length - 1, (line || 1) - 1))];
}

const indentOf = (line) => (line.match(/^[ \t]*/) || [""])[0];

/**
 * What one change in the text field was: the text before it, at `at`,
 * `removed` characters replaced by `inserted`. `hint` is where the cursor
 * was, used when the change could be in more than one place.
 */
export function diffEdit(prev, next, hint) {
  if (prev === next) return null;
  const grow = next.length - prev.length;
  if (typeof hint === "number" && hint >= 0 && hint <= prev.length && grow > 0) {
    // A plain insert at the cursor?
    if (next.slice(0, hint) === prev.slice(0, hint) && next.slice(hint + grow) === prev.slice(hint)) {
      return { at: hint, removed: 0, inserted: next.slice(hint, hint + grow) };
    }
  }
  if (typeof hint === "number" && grow === -1 && hint >= 1 && hint <= prev.length) {
    // A backspace at the cursor?
    if (prev.slice(0, hint - 1) + prev.slice(hint) === next) return { at: hint - 1, removed: 1, inserted: "" };
  }
  let p = 0;
  const max = Math.min(prev.length, next.length);
  while (p < max && prev[p] === next[p]) p += 1;
  let s = 0;
  while (s < max - p && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s += 1;
  return { at: p, removed: prev.length - p - s, inserted: next.slice(p, next.length - s) };
}

/**
 * Smart typing. Given the text before and after one keystroke (and where
 * the cursor was), returns { text, cursor } when it should change what was
 * typed, or null to keep it as is.
 */
export function smartType(prev, next, hint, lang = "js") {
  const e = diffEdit(prev, next, hint);
  if (!e) return null;
  const { at, removed, inserted } = e;
  // Backspace between an empty pair: remove both.
  if (removed === 1 && inserted === "") {
    const gone = prev[at];
    if (PAIRS[gone] && prev[at + 1] === PAIRS[gone]) {
      return { text: next.slice(0, at) + next.slice(at + 1), cursor: at };
    }
    return null;
  }
  if (removed !== 0 || inserted.length !== 1) return null;
  const ch = inserted;
  const before = prev[at - 1] || "";
  const after = prev[at] || "";
  // Typing a closer that is already there: step over it.
  if ((CLOSERS.has(ch) || ch === '"' || ch === "'" || ch === "`") && after === ch) {
    if (CLOSERS.has(ch) || before !== "\\") return { text: prev, cursor: at + 1 };
  }
  // Opening bracket or quote: add its closer when nothing is right after.
  if (PAIRS[ch] && (after === "" || /[\s)\]};,]/.test(after))) {
    const quote = ch === '"' || ch === "'" || ch === "`";
    if (quote && /[\w\\]/.test(before)) return null; // it's an apostrophe or an escape
    if (ch === "`" && lang !== "js" && lang !== "ts" && lang !== "jsx") return null;
    return { text: prev.slice(0, at) + ch + PAIRS[ch] + prev.slice(at), cursor: at + 1 };
  }
  // Enter: keep the line's indent, one more after an opening bracket.
  if (ch === "\n") {
    const lineText = prev.slice(prev.lastIndexOf("\n", at - 1) + 1, at);
    const base = indentOf(lineText);
    const trimmed = lineText.trimEnd();
    const last = trimmed[trimmed.length - 1];
    const opens =
      last === "{" || last === "(" || last === "[" ||
      (lang === "python" && last === ":") ||
      (lang === "lua" && /(\bthen|\bdo|\bfunction\b.*\)|\brepeat|\belse)$/.test(trimmed));
    const inner = opens ? base + INDENT : base;
    if (opens && PAIRS[last] && after === PAIRS[last]) {
      const text = `${prev.slice(0, at)}\n${inner}\n${base}${prev.slice(at)}`;
      return { text, cursor: at + 1 + inner.length };
    }
    if (!inner) return null;
    return { text: `${prev.slice(0, at)}\n${inner}${prev.slice(at)}`, cursor: at + 1 + inner.length };
  }
  return null;
}

/** Replaces the selection with `str`; the cursor goes `back` characters before its end. */
export function insertText(text, sel, str, back = 0) {
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  const out = text.slice(0, start) + str + text.slice(end);
  const cursor = start + str.length - back;
  return { text: out, sel: { start: cursor, end: cursor } };
}

/** A coding key: brackets and quotes come as a pair around the selection. */
export function typeKey(text, sel, key) {
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  if (PAIRS[key]) {
    if (end > start) {
      const out = text.slice(0, start) + key + text.slice(start, end) + PAIRS[key] + text.slice(end);
      return { text: out, sel: { start: start + 1, end: end + 1 } };
    }
    return insertText(text, sel, key + PAIRS[key], 1);
  }
  if (CLOSERS.has(key) && end === start && text[start] === key) {
    return { text, sel: { start: start + 1, end: start + 1 } };
  }
  return insertText(text, sel, key);
}

// The lines a selection touches, as [first start offset, last end offset].
function selectedLines(text, sel) {
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  const from = text.lastIndexOf("\n", start - 1) + 1;
  let to = text.indexOf("\n", end > start && text[end - 1] === "\n" ? end - 1 : end);
  if (to < 0) to = text.length;
  return [from, to];
}

function mapLines(text, sel, fn) {
  const [from, to] = selectedLines(text, sel);
  const lines = text.slice(from, to).split("\n");
  const changed = lines.map(fn);
  const block = changed.join("\n");
  const out = text.slice(0, from) + block + text.slice(to);
  const start = Math.min(sel.start, sel.end);
  const end = Math.max(sel.start, sel.end);
  if (start === end) {
    // Keep the cursor where it was in its line.
    const delta = changed[0].length - lines[0].length;
    const c = Math.max(from, start + delta);
    return { text: out, sel: { start: c, end: c } };
  }
  return { text: out, sel: { start: from, end: from + block.length } };
}

/** Tab: indent (or with a selection, indent every selected line). */
export function indent(text, sel) {
  if (sel.start === sel.end) return insertText(text, sel, INDENT);
  return mapLines(text, sel, (l) => (l ? INDENT + l : l));
}

export function outdent(text, sel) {
  return mapLines(text, sel, (l) => l.replace(new RegExp(`^( {1,${INDENT.length}}|\\t)`), ""));
}

const COMMENT = { js: "//", ts: "//", jsx: "//", python: "#", lua: "--" };

/** Comments the selected lines out, or back in when all of them are comments. */
export function toggleComment(text, sel, lang = "js") {
  if (lang === "html") {
    const [from, to] = selectedLines(text, sel);
    const block = text.slice(from, to);
    const m = block.match(/^(\s*)<!--\s?([\s\S]*?)\s?-->\s*$/);
    const next = m ? m[1] + m[2] : `<!-- ${block} -->`;
    return { text: text.slice(0, from) + next + text.slice(to), sel: { start: from, end: from + next.length } };
  }
  const mark = COMMENT[lang] || "//";
  const [from, to] = selectedLines(text, sel);
  const lines = text.slice(from, to).split("\n");
  const filled = lines.filter((l) => l.trim());
  const all = filled.length > 0 && filled.every((l) => l.trimStart().startsWith(mark));
  if (all) {
    return mapLines(text, sel, (l) => l.replace(new RegExp(`^(\\s*)${mark.replace(/\//g, "\\/")} ?`), "$1"));
  }
  const pad = Math.min(...filled.map((l) => indentOf(l).length), Infinity);
  const cut = Number.isFinite(pad) ? pad : 0;
  return mapLines(text, sel, (l) => (l.trim() ? `${l.slice(0, cut)}${mark} ${l.slice(cut)}` : l));
}

/** The cursor moved by an arrow key: left/right by a character, up/down by a line keeping the column. */
export function moveCursor(text, pos, dir) {
  if (dir === "left") return Math.max(0, pos - 1);
  if (dir === "right") return Math.min(text.length, pos + 1);
  const starts = lineStarts(text);
  const { line, col } = lineOf(text, pos);
  const target = dir === "up" ? line - 2 : line;
  if (target < 0) return 0;
  if (target >= starts.length) return text.length;
  const lineEnd = target + 1 < starts.length ? starts[target + 1] - 1 : text.length;
  return Math.min(starts[target] + col, lineEnd);
}

// ---------- undo history ----------

export const emptyHistory = (text = "", sel = { start: 0, end: 0 }) => ({ past: [], now: { text, sel }, future: [], at: 0 });

/**
 * Records a new state. Typing within `mergeMs` of the last change joins
 * the same undo step, like a desktop editor.
 */
export function record(h, text, sel, { now = Date.now(), merge = true, mergeMs = 800 } = {}) {
  if (text === h.now.text) return { ...h, now: { text, sel } };
  const joins = merge && now - h.at < mergeMs && h.past.length > 0;
  const past = joins ? h.past : [...h.past, h.now].slice(-200);
  return { past, now: { text, sel }, future: [], at: merge ? now : 0 };
}

export function undo(h) {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future], at: 0 };
}

export function redo(h) {
  if (!h.future.length) return h;
  return { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1), at: 0 };
}

// ---------- find and replace ----------

/** Every match of `query`, as [{ start, end }]. */
export function findAll(text, query, { caseSensitive = false } = {}) {
  if (!query) return [];
  const hay = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const out = [];
  let i = hay.indexOf(needle);
  while (i >= 0 && out.length < 1000) {
    out.push({ start: i, end: i + needle.length });
    i = hay.indexOf(needle, i + needle.length);
  }
  return out;
}

/** The match at or after `pos` (wrapping), or before it going back. */
export function nextMatch(matches, pos, back = false) {
  if (!matches.length) return -1;
  if (back) {
    for (let k = matches.length - 1; k >= 0; k--) if (matches[k].start < pos) return k;
    return matches.length - 1;
  }
  const k = matches.findIndex((m) => m.start >= pos);
  return k < 0 ? 0 : k;
}

export function replaceOne(text, match, replacement) {
  return text.slice(0, match.start) + replacement + text.slice(match.end);
}

export function replaceAll(text, query, replacement, opts) {
  const matches = findAll(text, query, opts);
  let out = "";
  let pos = 0;
  for (const m of matches) {
    out += text.slice(pos, m.start) + replacement;
    pos = m.end;
  }
  return { text: out + text.slice(pos), count: matches.length };
}

/** The longest line's length, for sizing a field that doesn't wrap. */
export const longestLine = (text) => String(text).split("\n").reduce((a, l) => Math.max(a, l.length), 0);
