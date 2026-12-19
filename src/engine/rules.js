/**
 * Simple rules: "when <event>, do <thing>", picked from lists instead of
 * written as code. A rule block becomes a small script (ruleToCode) and
 * runs through the same event triggers and safeguards as event scripts.
 *
 * A message may include live values in braces: "הרווחת {month.net}".
 */
export const RULE_ACTIONS = [
  { value: "alert", label: "להציג הודעה" },
  { value: "goTo", label: "לפתוח מסך" },
  { value: "setGoal", label: "לקבוע יעד חודשי" },
  { value: "count", label: "לספור (מונה)" },
];

const str = (v) => JSON.stringify(String(v ?? ""));

// Replaces {path} in a message with the live value, rounded.
const FILL = `const fill = (s) => s.replace(/\\{([\\w.]+)\\}/g, (_, p) => {
  const v = p.split(".").reduce((o, k) => (o == null ? o : o[k]), api.data);
  if (v == null) return "";
  return typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v);
});`;

export function ruleToCode(props = {}) {
  switch (props.do) {
    case "goTo":
      return props.page ? `api.goTo(${str(props.page)});\nreturn "";` : `return "";`;
    case "setGoal": {
      const n = Number(props.amount);
      return Number.isFinite(n) && n > 0 ? `api.setSetting("monthlyGoal", ${n});\nreturn "";` : `return "";`;
    }
    case "count":
      return `const n = (api.storage.get("count") || 0) + 1;\napi.storage.set("count", n);\nreturn String(n);`;
    case "alert":
    default:
      return `${FILL}\napi.alert(fill(${str(props.message || "")}));\nreturn "";`;
  }
}
