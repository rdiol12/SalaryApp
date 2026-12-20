// Syntax colors for the code editor: splits code into tokens (keyword,
// string, comment…) for each language, and lays extra marks over them
// (search matches, the error line, the matching bracket). Pure functions.

const JS_KEYWORDS = new Set(
  ("await break case catch class const continue debugger default delete do else export extends finally for from " +
    "function if import in instanceof let new of return static super switch this throw try typeof var void while yield async " +
    "type interface enum implements as readonly declare namespace keyof")
    .split(" "),
);
const JS_ATOMS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]);
const PY_KEYWORDS = new Set(
  ("and as assert async await break class continue def del elif else except finally for from global if import in is " +
    "lambda nonlocal not or pass raise return try while with yield")
    .split(" "),
);
const PY_ATOMS = new Set(["True", "False", "None"]);
const LUA_KEYWORDS = new Set("and break do else elseif end for function goto if in local not or repeat return then until while".split(" "));
const LUA_ATOMS = new Set(["true", "false", "nil"]);

const NUMBER = /^(0[xX][\da-fA-F_]+|0[bB][01_]+|(\d[\d_]*\.?\d*|\.\d+)([eE][+-]?\d+)?n?)/;
const IDENT = /^[A-Za-z_$][\w$]*/;

function push(out, text, type) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === type) last.text += text;
  else out.push({ text, type });
}

// The end of a string that starts at i with `quote` (escapes skipped).
function stringEnd(src, i, quote, multiline) {
  let j = i + quote.length;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") j += 2;
    else if (src.startsWith(quote, j)) return j + quote.length;
    else if (c === "\n" && !multiline) return j;
    else j += 1;
  }
  return src.length;
}

function tokenizeScript(src, lang) {
  const py = lang === "python";
  const lua = lang === "lua";
  const keywords = py ? PY_KEYWORDS : lua ? LUA_KEYWORDS : JS_KEYWORDS;
  const atoms = py ? PY_ATOMS : lua ? LUA_ATOMS : JS_ATOMS;
  const jsx = !py && !lua;
  const out = [];
  let i = 0;
  // What came before, to tell a regex or a JSX tag from a division / less-than.
  let prevSignificant = "";
  while (i < src.length) {
    const rest = src.slice(i, i + 3);
    const c = src[i];
    // Comments
    if ((jsx && rest.startsWith("//")) || (py && c === "#") || (lua && rest.startsWith("--") && !src.startsWith("--[[", i))) {
      const end = src.indexOf("\n", i);
      const j = end < 0 ? src.length : end;
      push(out, src.slice(i, j), "comment");
      i = j;
      continue;
    }
    if ((jsx && rest.startsWith("/*")) || (lua && src.startsWith("--[[", i))) {
      const close = jsx ? "*/" : "]]";
      const end = src.indexOf(close, i + 2);
      const j = end < 0 ? src.length : end + close.length;
      push(out, src.slice(i, j), "comment");
      i = j;
      continue;
    }
    // Strings
    if (py && (rest === '"""' || rest === "'''")) {
      const j = stringEnd(src, i, rest, true);
      push(out, src.slice(i, j), "string");
      i = j;
      prevSignificant = "a";
      continue;
    }
    if (c === '"' || c === "'" || (jsx && c === "`")) {
      const j = stringEnd(src, i, c, c === "`");
      push(out, src.slice(i, j), "string");
      i = j;
      prevSignificant = "a";
      continue;
    }
    // Numbers
    if (/\d/.test(c) || (c === "." && /\d/.test(src[i + 1] || ""))) {
      const m = src.slice(i).match(NUMBER);
      if (m) {
        push(out, m[0], "number");
        i += m[0].length;
        prevSignificant = "a";
        continue;
      }
    }
    // Words
    const word = src.slice(i).match(IDENT);
    if (word) {
      const w = word[0];
      const after = src.slice(i + w.length).match(/^\s*(.)/);
      let type = "plain";
      if (keywords.has(w)) type = "keyword";
      else if (atoms.has(w)) type = "atom";
      else if (after && after[1] === "(") type = "func";
      else if (src[i - 1] === "." || (lua && src[i - 1] === ":")) type = "prop";
      else if (/^[A-Z]/.test(w) && jsx) type = "type";
      push(out, w, type);
      i += w.length;
      prevSignificant = type === "keyword" ? "k" : "a";
      continue;
    }
    // JSX tags: <Name, </Name, and the closing > or />
    if (jsx && c === "<" && /^<\/?[A-Za-z]/.test(src.slice(i, i + 3)) && prevSignificant !== "a") {
      const m = src.slice(i).match(/^<\/?[A-Za-z][\w.]*/);
      push(out, "<", "punct");
      if (m[0][1] === "/") push(out, "/", "punct");
      push(out, m[0].replace(/^<\/?/, ""), "tag");
      i += m[0].length;
      prevSignificant = "<";
      continue;
    }
    if (/\s/.test(c)) {
      const m = src.slice(i).match(/^\s+/);
      push(out, m[0], "plain");
      i += m[0].length;
      continue;
    }
    push(out, c, /[{}()[\]]/.test(c) ? "bracket" : "punct");
    prevSignificant = c === ")" || c === "]" ? "a" : c;
    i += 1;
  }
  return out;
}

function tokenizeHtml(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i);
      const j = end < 0 ? src.length : end + 3;
      push(out, src.slice(i, j), "comment");
      i = j;
      continue;
    }
    const tag = src.slice(i).match(/^<\/?[A-Za-z][\w-]*/);
    if (tag) {
      push(out, src[i + 1] === "/" ? "</" : "<", "punct");
      push(out, tag[0].replace(/^<\/?/, ""), "tag");
      i += tag[0].length;
      // Attributes up to the end of the tag
      while (i < src.length && src[i] !== ">") {
        const attr = src.slice(i).match(/^[^\s=>"'/]+/);
        if (attr) {
          push(out, attr[0], "attr");
          i += attr[0].length;
        } else if (src[i] === '"' || src[i] === "'") {
          const j = stringEnd(src, i, src[i], true);
          push(out, src.slice(i, j), "string");
          i = j;
        } else {
          push(out, src[i], /\s/.test(src[i]) ? "plain" : "punct");
          i += 1;
        }
      }
      if (src[i] === ">") {
        push(out, ">", "punct");
        i += 1;
      }
      continue;
    }
    const next = src.indexOf("<", i + 1);
    const j = next < 0 ? src.length : next;
    push(out, src.slice(i, j), "plain");
    i = j;
  }
  return out;
}

/** The code as [{ text, type }], joined back it is the same text. */
export function tokenize(code, lang = "js") {
  const src = String(code ?? "");
  return lang === "html" ? tokenizeHtml(src) : tokenizeScript(src, lang);
}

/**
 * Lays marks over tokens: ranges [{ start, end, mark }] split the tokens
 * they cover, and each piece gets `marks` (the marks covering it).
 */
export function decorate(tokens, ranges) {
  const list = (ranges || []).filter((r) => r && r.end > r.start).sort((a, b) => a.start - b.start);
  if (!list.length) return tokens;
  const cuts = new Set();
  list.forEach((r) => {
    cuts.add(r.start);
    cuts.add(r.end);
  });
  const out = [];
  let pos = 0;
  for (const tok of tokens) {
    const end = pos + tok.text.length;
    const inside = [...cuts].filter((c) => c > pos && c < end).sort((a, b) => a - b);
    let from = pos;
    for (const cut of [...inside, end]) {
      const marks = list.filter((r) => r.start <= from && r.end >= cut).map((r) => r.mark);
      out.push({ text: tok.text.slice(from - pos, cut - pos), type: tok.type, marks: marks.length ? marks : undefined });
      from = cut;
    }
    pos = end;
  }
  return out;
}

const OPEN = { "(": ")", "[": "]", "{": "}" };
const CLOSE = { ")": "(", "]": "[", "}": "{" };

/**
 * The bracket next to the cursor and the one that matches it, as two
 * positions, or null. Brackets inside strings and comments are skipped.
 */
export function matchBracket(code, cursor, lang = "js") {
  const src = String(code ?? "");
  if (lang === "html") return null;
  // Positions of brackets that are real code.
  const real = [];
  let pos = 0;
  for (const tok of tokenize(src, lang)) {
    if (tok.type === "bracket") for (let k = 0; k < tok.text.length; k++) real.push(pos + k);
    pos += tok.text.length;
  }
  const isReal = new Set(real);
  const at = [cursor - 1, cursor].find((p) => isReal.has(p) && (OPEN[src[p]] || CLOSE[src[p]]));
  if (at === undefined) return null;
  const ch = src[at];
  const forward = !!OPEN[ch];
  const want = forward ? OPEN[ch] : CLOSE[ch];
  let depth = 0;
  const idx = real.indexOf(at);
  for (let k = idx + (forward ? 1 : -1); k >= 0 && k < real.length; k += forward ? 1 : -1) {
    const c = src[real[k]];
    if (c === ch) depth += 1;
    else if (c === want) {
      if (depth === 0) return [at, real[k]];
      depth -= 1;
    }
  }
  return null;
}

// Colors per token type, for a dark and a light code surface.
export const CODE_COLORS = {
  dark: {
    bg: "#1E2127",
    gutterBg: "#1A1D22",
    gutterText: "#5C6370",
    text: "#ABB2BF",
    caret: "#61AFEF",
    keyword: "#C678DD",
    atom: "#D19A66",
    number: "#D19A66",
    string: "#98C379",
    comment: "#7F848E",
    func: "#61AFEF",
    prop: "#E06C75",
    type: "#E5C07B",
    tag: "#E06C75",
    attr: "#D19A66",
    bracket: "#ABB2BF",
    punct: "#ABB2BF",
    plain: "#ABB2BF",
    find: "rgba(229,192,123,0.30)",
    findNow: "rgba(229,192,123,0.75)",
    errorLine: "rgba(224,108,117,0.22)",
    bracketMatch: "rgba(97,175,239,0.35)",
  },
  light: {
    bg: "#FAFAFA",
    gutterBg: "#F0F0F0",
    gutterText: "#9DA0A6",
    text: "#383A42",
    caret: "#4078F2",
    keyword: "#A626A4",
    atom: "#986801",
    number: "#986801",
    string: "#50A14F",
    comment: "#A0A1A7",
    func: "#4078F2",
    prop: "#E45649",
    type: "#C18401",
    tag: "#E45649",
    attr: "#986801",
    bracket: "#383A42",
    punct: "#383A42",
    plain: "#383A42",
    find: "rgba(193,132,1,0.20)",
    findNow: "rgba(193,132,1,0.55)",
    errorLine: "rgba(228,86,73,0.16)",
    bracketMatch: "rgba(64,120,242,0.25)",
  },
};
