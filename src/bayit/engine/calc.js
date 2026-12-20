/**
 * "Simple calculation": a value, an operation, and a second value or a
 * number, picked from lists instead of typed. It is stored as an ordinary
 * formula ("=month.net - 3000"), so it works everywhere a formula does.
 */
export const CALC_OPS = [
  { op: "+", label: "ועוד" },
  { op: "-", label: "פחות" },
  { op: "*", label: "כפול" },
  { op: "/", label: "חלקי" },
  { op: "%", label: "אחוז מ" },
];

const PATH = /^[a-zA-Z_][\w]*(?:\.[a-zA-Z_][\w]*)*$/;
const NUM = /^-?\d+(?:\.\d+)?$/;

/** { a, op, b } (b is a path or a number) from a stored value, or null. */
export function parseCalc(value) {
  if (typeof value !== "string" || !value.startsWith("=") || value.startsWith("==")) return null;
  const text = value.slice(1).trim();
  // "A * B / 100" is the percent form.
  let m = text.match(/^([\w.]+)\s*\*\s*([\w.-]+)\s*\/\s*100$/);
  if (m && PATH.test(m[1]) && (PATH.test(m[2]) || NUM.test(m[2]))) {
    return { a: m[1], op: "%", b: NUM.test(m[2]) ? Number(m[2]) : m[2] };
  }
  m = text.match(/^([\w.]+)\s*([-+*/])\s*([\w.]+|-?\d+(?:\.\d+)?)$/);
  if (!m || !PATH.test(m[1])) return null;
  const b = NUM.test(m[3]) ? Number(m[3]) : PATH.test(m[3]) ? m[3] : null;
  if (b === null) return null;
  return { a: m[1], op: m[2], b };
}

export function buildCalc({ a, op, b }) {
  const right = typeof b === "number" ? String(b) : b || "0";
  if (op === "%") return `=${a} * ${right} / 100`;
  return `=${a} ${op} ${right}`;
}
