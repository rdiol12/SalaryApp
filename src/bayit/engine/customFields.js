/**
 * Custom shift fields: numbers the user tracks on each shift, such as tips
 * or kilometers. The list lives in fullConfig.customFields (person level,
 * so every job shares it, and it travels with backups):
 *   [{ key: "tips", label: "טיפים", kind: "currency" | "number" }]
 * A shift stores its values as shift.custom = { tips: "50" }.
 * Formulas read them as month.custom.tips (the month's total), and
 * today.custom.tips.
 */

const KINDS = ["number", "currency"];

export function getCustomFields(config) {
  const list = Array.isArray(config?.customFields) ? config.customFields : [];
  return list
    .filter((f) => f && typeof f.key === "string" && /^[a-z][a-z0-9_]*$/i.test(f.key))
    .map((f) => ({ key: f.key, label: String(f.label || f.key), kind: KINDS.includes(f.kind) ? f.kind : "number" }));
}

// Common Hebrew names get a readable English key; anything else gets f1, f2…
const KNOWN = { "טיפים": "tips", "טיפ": "tips", "קילומטרים": "km", 'ק"מ': "km", "קמ": "km", "נסיעות": "travel", "הוצאות": "expenses", "משלוחים": "deliveries" };

export function makeFieldKey(label, fields = []) {
  const taken = new Set(fields.map((f) => f.key));
  const text = String(label || "").trim();
  let base = KNOWN[text] || text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!/^[a-z]/.test(base)) base = "";
  if (base && !taken.has(base)) return base;
  let i = 1;
  const stem = base || "f";
  while (taken.has(`${stem}${i}`)) i++;
  return `${stem}${i}`;
}

export function addCustomField(fields, label, kind = "number") {
  const text = String(label || "").trim();
  if (!text) return fields;
  return [...fields, { key: makeFieldKey(text, fields), label: text, kind: KINDS.includes(kind) ? kind : "number" }];
}

export function removeCustomField(fields, key) {
  return fields.filter((f) => f.key !== key);
}

export const customValue = (shift, key) => {
  const n = Number(shift?.custom?.[key]);
  return Number.isFinite(n) ? n : 0;
};

/** { key: total } over a list of shifts, for every defined field. */
export function sumCustom(shifts, fields) {
  const out = {};
  for (const f of fields) {
    const total = (shifts || []).reduce((sum, s) => sum + customValue(s, f.key), 0);
    out[f.key] = Math.round(total * 100) / 100;
  }
  return out;
}

/** { key: value } for one shift (0 when empty). */
export function valuesOf(shift, fields) {
  const out = {};
  for (const f of fields) out[f.key] = customValue(shift, f.key);
  return out;
}
