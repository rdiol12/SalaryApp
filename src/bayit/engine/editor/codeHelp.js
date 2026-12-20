// Autocomplete and help for the script editor. Pure functions, easy to test.

const API = [
  { label: "data", insert: "data." },
  { label: "shifts", insert: "shifts" },
  { label: "event", insert: "event" },
  { label: "saveShift(…)", insert: 'saveShift("2026-01-01", { startTime: "09:00", endTime: "17:00" })' },
  { label: "deleteShift(…)", insert: 'deleteShift("2026-01-01")' },
  { label: "setSetting(…)", insert: 'setSetting("monthlyGoal", 10000)' },
  { label: "goTo(…)", insert: 'goTo("stats")' },
  { label: "alert(…)", insert: 'alert("")' },
  { label: "storage.get(…)", insert: 'storage.get("key")' },
  { label: "storage.set(…)", insert: 'storage.set("key", 1)' },
  { label: "block(…)", insert: 'block("statCard", { label: "", value: 0, format: "currency" })' },
  { label: "require(…)", insert: 'require("")' },
  { label: "store.get(…)", insert: 'store.get("key")' },
  { label: "store.set(…)", insert: 'store.set("key", 1)' },
  { label: "haptic()", insert: "haptic()" },
  { label: "notify(…)", insert: 'notify("", "", 0)' },
  { label: "share(…)", insert: 'share("")' },
  { label: "openUrl(…)", insert: 'openUrl("https://")' },
];

const DATA = ["month.", "today.", "goal.", "job.", "user.", "year.", "shift.", "settings.", "jobs"]
  .map((k) => ({ label: k.replace(/\.$/, ""), insert: k }));

const MONTH = ["net", "gross", "hours", "shiftCount", "shifts", "byWeek", "byDay", "custom.", "key", "label"]
  .map((k) => ({ label: k, insert: k }));
const TODAY = ["date", "hours", "net", "shift"].map((k) => ({ label: k, insert: k }));
const GOAL = ["target", "remaining", "percent"].map((k) => ({ label: k, insert: k }));
const YEAR = ["net", "byMonth"].map((k) => ({ label: k, insert: k }));

const START = [
  { label: "api.", insert: "api." },
  { label: "return", insert: "return " },
  { label: "const", insert: "const " },
  {
    label: "api.block(statCard)",
    insert: 'return api.block("statCard", { label: "", value: api.data.month.net, format: "currency" });',
  },
];

const BY_PREFIX = [
  [/api\.data\.month\.(\w*)$/, MONTH],
  [/api\.data\.today\.(\w*)$/, TODAY],
  [/api\.data\.goal\.(\w*)$/, GOAL],
  [/api\.data\.year\.(\w*)$/, YEAR],
  [/api\.data\.(\w*)$/, DATA],
  [/api\.(\w*)$/, API],
];

const KEYWORDS = {
  js: "const let return if else for while function async await try catch throw new typeof true false null undefined".split(" "),
  python: "def return if elif else for while in import from try except raise True False None and or not lambda".split(" "),
  lua: "local function return if then elseif else end for while do in true false nil and or not".split(" "),
};
KEYWORDS.ts = [...KEYWORDS.js, "type", "interface"];
KEYWORDS.jsx = [...KEYWORDS.js, "export", "default", "import"];

/** Names the code itself declares: variables, functions, classes, parameters. */
export function localSymbols(text, lang = "js") {
  const src = String(text || "");
  const names = new Set();
  const add = (n) => n && /^[A-Za-z_$][\w$]*$/.test(n) && names.add(n);
  const res =
    lang === "python"
      ? [/\bdef\s+(\w+)/g, /\bclass\s+(\w+)/g, /^\s*(\w+)\s*=(?!=)/gm, /\bfor\s+(\w+)\s+in\b/g, /\bimport\s+(\w+)/g]
      : lang === "lua"
        ? [/\blocal\s+function\s+(\w+)/g, /\bfunction\s+(\w+)/g, /\blocal\s+(\w+)/g, /\bfor\s+(\w+)/g]
        : [/\b(?:const|let|var|function|class|type|interface)\s+([A-Za-z_$][\w$]*)/g, /\bimport\s+([A-Za-z_$][\w$]*)/g];
  for (const re of res) for (const m of src.matchAll(re)) add(m[1]);
  // Destructuring and parameters: const { a, b } = …, (x, y) => …, function f(a, b)
  if (lang !== "python" && lang !== "lua") {
    for (const m of src.matchAll(/\b(?:const|let|var)\s*[{[]([^}\]]*)[}\]]/g)) m[1].split(",").forEach((p) => add(p.split(":").pop().split("=")[0].trim()));
    for (const m of src.matchAll(/\(([^()]*)\)\s*(?:=>|\{)/g)) m[1].split(",").forEach((p) => add(p.split("=")[0].replace(/[:?].*$/, "").trim()));
  }
  return [...names];
}

/** What a code module offers to api.require("name").… */
export function moduleExports(code, lang = "js") {
  const src = String(code || "");
  const names = new Set();
  const add = (n) => n && /^[A-Za-z_$][\w$]*$/.test(n) && names.add(n);
  if (lang === "python") {
    for (const m of src.matchAll(/^(?:def|class)\s+(\w+)/gm)) if (!m[1].startsWith("_")) add(m[1]);
    for (const m of src.matchAll(/^(\w+)\s*=(?!=)/gm)) if (!m[1].startsWith("_")) add(m[1]);
  } else if (lang === "lua") {
    for (const m of src.matchAll(/\bfunction\s+\w+[.:](\w+)/g)) add(m[1]);
    for (const m of src.matchAll(/^\s*\w+\.(\w+)\s*=/gm)) add(m[1]);
    const ret = src.match(/\breturn\s*\{([^}]*)\}\s*$/);
    if (ret) ret[1].split(",").forEach((p) => add(p.split("=")[0].trim()));
  } else {
    for (const m of src.matchAll(/\b(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=/g)) add(m[1]);
    for (const m of src.matchAll(/\bexport\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) add(m[1]);
    const obj = src.match(/module\.exports\s*=\s*\{([\s\S]*?)\}\s*;?\s*$/);
    if (obj) {
      // Top-level keys only: skip anything inside nested brackets.
      let depth = 0;
      let part = "";
      const parts = [];
      for (const c of obj[1]) {
        if ("{([".includes(c)) depth += 1;
        if ("})]".includes(c)) depth -= 1;
        if (c === "," && depth === 0) {
          parts.push(part);
          part = "";
        } else part += c;
      }
      parts.push(part);
      parts.forEach((p) => add(p.trim().replace(/^async\s+/, "").split(/[:(\s]/)[0]));
    }
  }
  return [...names];
}

const asList = (names) => names.map((n) => ({ label: n, insert: n }));

// Returns the suggestions for the word that ends at the cursor, each with a
// `from` telling how many typed characters it replaces.
// opts: { lang, modules: [{ name, lang, code }] } for the code's own names
// and what its modules export.
export function suggestionsAt(text, cursor, opts = {}) {
  const lang = opts.lang || "js";
  const all = String(text || "");
  const before = all.slice(0, Math.max(0, cursor ?? 0));
  const modules = opts.modules || [];
  // api.require("name").… or a variable that holds a module.
  const req = before.match(/(?:api\.)?require\(\s*["']([\w.-]+)["']\s*\)\.(\w*)$/);
  let modName = req && req[1];
  let typedMember = req && req[2];
  if (!req) {
    const v = before.match(/\b([A-Za-z_$][\w$]*)\.(\w*)$/);
    if (v) {
      const held = all.match(new RegExp(`\\b${v[1].replace(/\$/g, "\\$")}\\s*=\\s*(?:api\\.)?require\\(\\s*["']([\\w.-]+)["']`));
      if (held) {
        modName = held[1];
        typedMember = v[2];
      }
    }
  }
  if (modName) {
    const mod = modules.find((m) => m.name === modName);
    if (mod) {
      return asList(moduleExports(mod.code, mod.lang || "js"))
        .filter((s) => s.label.startsWith(typedMember) && s.label !== typedMember)
        .map((s) => ({ ...s, from: typedMember.length }));
    }
  }
  // Inside require("…"): the module names.
  const reqName = before.match(/require\(\s*["']([\w.-]*)$/);
  if (reqName && modules.length) {
    return asList(modules.map((m) => m.name))
      .filter((s) => s.label.startsWith(reqName[1]) && s.label !== reqName[1])
      .map((s) => ({ ...s, from: reqName[1].length }));
  }
  for (const [re, list] of BY_PREFIX) {
    const m = before.match(re);
    if (m) {
      const typed = m[1];
      return list
        .filter((s) => s.label.toLowerCase().startsWith(typed.toLowerCase()) && s.insert !== typed)
        .map((s) => ({ ...s, from: typed.length }));
    }
  }
  const word = (before.match(/[\w.]*$/) || [""])[0];
  const starts = START
    .filter((s) => word === "" || (s.insert.startsWith(word) && s.insert !== word))
    .map((s) => ({ ...s, from: word.length }));
  // A word being typed (not after a dot): the code's own names and keywords.
  if (!word || word.includes(".")) return starts;
  const own = localSymbols(all.slice(0, before.length - word.length) + all.slice(before.length), lang);
  const seen = new Set(starts.map((s) => s.insert.trim()));
  const extra = [...own, ...(KEYWORDS[lang] || KEYWORDS.js)]
    .filter((n) => n.startsWith(word) && n !== word && !seen.has(n) && (seen.add(n), true))
    .slice(0, 12)
    .map((n) => ({ label: n, insert: n, from: word.length }));
  return [...extra, ...starts];
}

export function insertSuggestion(text, cursor, s) {
  const src = String(text || "");
  const at = Math.max(0, Math.min(cursor ?? src.length, src.length));
  const start = at - (s.from || 0);
  const out = src.slice(0, start) + s.insert + src.slice(at);
  return { text: out, cursor: start + s.insert.length };
}

// Short reference shown on the help page. Text is Hebrew, translated with t().
export const API_HELP = [
  { code: "api.data.month.net", text: "נטו של החודש המוצג" },
  { code: "api.data.month.hours", text: "שעות שעבדת החודש" },
  { code: "api.data.month.shifts", text: "רשימת המשמרות של החודש" },
  { code: "api.data.month.custom.tips", text: "סכום שדה משלך החודש (למשל טיפים)" },
  { code: "api.data.goal.remaining", text: "כמה נשאר עד היעד" },
  { code: "api.data.year.byMonth", text: "נטו לכל חודש בשנה" },
  { code: "api.event", text: "מה הפעיל את הסקריפט (סוג אירוע ופרטי המשמרת)" },
  { code: 'api.saveShift(date, shift)', text: "שמירת משמרת בתאריך (YYYY-MM-DD)" },
  { code: "api.deleteShift(date)", text: "מחיקת משמרת" },
  { code: 'api.setSetting(key, value)', text: "שינוי הגדרה" },
  { code: 'api.goTo("stats")', text: "מעבר למסך אחר" },
  { code: 'api.alert("…")', text: "הצגת הודעה" },
  { code: 'api.storage.get(key) / set(key, v)', text: "שמירת ערכים של הסקריפט בין הרצות" },
  { code: 'return api.block("statCard", {…})', text: "החזרת כרטיס שיוצג במסך" },
];
