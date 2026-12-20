/**
 * Formulas for block settings, such as `month.net - 3000` or
 * `if(goal.progress >= 100, "הגעת ליעד!", "עוד " + round(goal.remaining))`.
 *
 * A small parser and evaluator of its own: no eval, no access to anything
 * but the data context and the functions below. Runs fully offline.
 *
 * Syntax:
 *   numbers 12, 3.5 · strings "..." or '...' · true, false
 *   names: data paths like month.net (see fields.js DATA_FIELDS)
 *   + - * / %  ·  == != < <= > >=  ·  && ||  !  ·  ( )
 *   cond ? a : b
 *   functions: if, round, floor, ceil, abs, min, max, sum, avg, text, number
 */
import { readPath } from "./paths.js";
import { t } from "../../shared/i18n";

export class FormulaError extends Error {}

const FUNCTIONS = {
  if: (c, a, b) => (c ? a : b),
  round: (x, digits = 0) => {
    const f = 10 ** (Number(digits) || 0);
    return Math.round(Number(x) * f) / f;
  },
  floor: (x) => Math.floor(Number(x)),
  ceil: (x) => Math.ceil(Number(x)),
  abs: (x) => Math.abs(Number(x)),
  min: (...xs) => Math.min(...xs.map(Number)),
  max: (...xs) => Math.max(...xs.map(Number)),
  sum: (...xs) => xs.reduce((s, x) => s + (Number(x) || 0), 0),
  avg: (...xs) => (xs.length ? xs.reduce((s, x) => s + (Number(x) || 0), 0) / xs.length : 0),
  text: (x) => (x === undefined || x === null ? "" : String(x)),
  number: (x) => Number(x) || 0,
};
export const FUNCTION_NAMES = Object.keys(FUNCTIONS);

const MAX_LENGTH = 500;

// ---------- Tokens ----------

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const text = src.slice(i, j);
      if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) throw new FormulaError(t("מספר לא תקין: {0}", text));
      tokens.push({ t: "num", v: Number(text) });
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      let out = "";
      while (j < src.length && src[j] !== ch) {
        if (src[j] === "\\" && j + 1 < src.length) j++;
        out += src[j++];
      }
      if (j >= src.length) throw new FormulaError(t("חסר מרכאות סוגרות"));
      tokens.push({ t: "str", v: out });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_\u0590-\u05FF]/.test(ch)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_.\u0590-\u05FF]/.test(src[j])) j++;
      tokens.push({ t: "name", v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["==", "!=", "<=", ">=", "&&", "||"].includes(two)) {
      tokens.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/%<>!?:(),".includes(ch)) {
      tokens.push({ t: "op", v: ch });
      i++;
      continue;
    }
    throw new FormulaError(t("תו לא מוכר: {0}", ch));
  }
  return tokens;
}

// ---------- Parser (precedence climbing) ----------

const BINARY = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  "<=": 4,
  ">": 4,
  ">=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
  "%": 6,
};

function parse(src) {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v) => peek()?.t === "op" && peek().v === v;
  const expect = (v) => {
    if (!isOp(v)) throw new FormulaError(t("חסר \"{0}\"", v));
    pos++;
  };

  function primary() {
    const tok = tokens[pos++];
    if (!tok) throw new FormulaError(t("הנוסחה נגמרה באמצע"));
    if (tok.t === "num" || tok.t === "str") return { k: "lit", v: tok.v };
    if (tok.t === "name") {
      if (tok.v === "true" || tok.v === "false") return { k: "lit", v: tok.v === "true" };
      if (isOp("(")) {
        pos++;
        if (!FUNCTIONS[tok.v]) throw new FormulaError(t("אין פונקציה בשם {0}", tok.v));
        const args = [];
        if (!isOp(")")) {
          args.push(expression());
          while (isOp(",")) {
            pos++;
            args.push(expression());
          }
        }
        expect(")");
        return { k: "call", name: tok.v, args };
      }
      return { k: "var", path: tok.v };
    }
    if (tok.v === "(") {
      const inner = expression();
      expect(")");
      return inner;
    }
    if (tok.v === "-" || tok.v === "!" || tok.v === "+") return { k: "unary", op: tok.v, arg: unary() };
    throw new FormulaError(t("לא צפוי: {0}", tok.v));
  }

  function unary() {
    return primary();
  }

  function binary(minPrec) {
    let left = unary();
    for (;;) {
      const tok = peek();
      const prec = tok?.t === "op" ? BINARY[tok.v] : undefined;
      if (prec === undefined || prec < minPrec) return left;
      pos++;
      const right = binary(prec + 1);
      left = { k: "bin", op: tok.v, left, right };
    }
  }

  function expression() {
    const cond = binary(1);
    if (isOp("?")) {
      pos++;
      const a = expression();
      expect(":");
      const b = expression();
      return { k: "cond", cond, a, b };
    }
    return cond;
  }

  const ast = expression();
  if (pos < tokens.length) throw new FormulaError(t("לא צפוי: {0}", tokens[pos].v));
  return ast;
}

// ---------- Evaluation ----------

function evaluate(node, data) {
  switch (node.k) {
    case "lit":
      return node.v;
    case "var": {
      const v = readPath(data, node.path);
      if (v === undefined) throw new FormulaError(t("אין ערך בשם {0}", node.path));
      return v;
    }
    case "unary": {
      const v = evaluate(node.arg, data);
      if (node.op === "-") return -Number(v);
      if (node.op === "+") return Number(v);
      return !v;
    }
    case "cond":
      return evaluate(node.cond, data) ? evaluate(node.a, data) : evaluate(node.b, data);
    case "call": {
      // if() only works out the branch it needs.
      if (node.name === "if") {
        const [c, a, b] = node.args;
        if (!c) throw new FormulaError(t("if צריך תנאי"));
        return evaluate(c, data) ? (a ? evaluate(a, data) : undefined) : b ? evaluate(b, data) : undefined;
      }
      return FUNCTIONS[node.name](...node.args.map((a) => evaluate(a, data)));
    }
    case "bin": {
      if (node.op === "&&") return evaluate(node.left, data) && evaluate(node.right, data);
      if (node.op === "||") return evaluate(node.left, data) || evaluate(node.right, data);
      const l = evaluate(node.left, data);
      const r = evaluate(node.right, data);
      switch (node.op) {
        case "+":
          return typeof l === "string" || typeof r === "string" ? `${l}${r}` : Number(l) + Number(r);
        case "-":
          return Number(l) - Number(r);
        case "*":
          return Number(l) * Number(r);
        case "/":
          return Number(r) === 0 ? 0 : Number(l) / Number(r);
        case "%":
          return Number(r) === 0 ? 0 : Number(l) % Number(r);
        case "==":
          return l == r; // eslint-disable-line eqeqeq
        case "!=":
          return l != r; // eslint-disable-line eqeqeq
        case "<":
          return l < r;
        case "<=":
          return l <= r;
        case ">":
          return l > r;
        case ">=":
          return l >= r;
        default:
          throw new FormulaError(t("פעולה לא מוכרת {0}", node.op));
      }
    }
    default:
      throw new FormulaError(t("נוסחה לא תקינה"));
  }
}

const cache = new Map();

/** Parses (cached) and checks a formula. Returns { ok, error }. */
export function checkFormula(src) {
  try {
    compile(src);
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function compile(src) {
  const text = String(src ?? "").trim();
  if (!text) throw new FormulaError(t("הנוסחה ריקה"));
  if (text.length > MAX_LENGTH) throw new FormulaError(t("הנוסחה ארוכה מדי"));
  if (!cache.has(text)) {
    if (cache.size > 500) cache.clear();
    cache.set(text, parse(text));
  }
  return cache.get(text);
}

/** Works out a formula. Returns { value, error }; never throws. */
export function runFormula(src, data) {
  try {
    const value = evaluate(compile(src), data);
    if (typeof value === "number" && !Number.isFinite(value)) return { value: undefined, error: t("התוצאה אינה מספר") };
    return { value, error: null };
  } catch (e) {
    return { value: undefined, error: e instanceof FormulaError ? e.message : t("שגיאה בנוסחה") };
  }
}
