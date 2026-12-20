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

// Returns the suggestions for the word that ends at the cursor, each with a
// `from` telling how many typed characters it replaces.
export function suggestionsAt(text, cursor) {
  const before = String(text || "").slice(0, Math.max(0, cursor ?? 0));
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
  return START
    .filter((s) => word === "" || (s.insert.startsWith(word) && s.insert !== word))
    .map((s) => ({ ...s, from: word.length }));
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
