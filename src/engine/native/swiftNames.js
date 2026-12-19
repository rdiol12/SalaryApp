/**
 * Swift names, the way the Swift runtime spells them ("mangled").
 * An app writes "String", "[Int]", "Foundation.URL?" or "CryptoKit.SHA256";
 * the phone is asked for each possible spelling until one exists. Pure.
 */
const SHORT = {
  String: "SS", Int: "Si", UInt: "Su", Double: "Sd", Float: "Sf", Bool: "Sb", Character: "SJ", Substring: "Ss",
  Int8: "s4Int8V", Int16: "s5Int16V", Int32: "s5Int32V", Int64: "s5Int64V",
  UInt8: "s5UInt8V", UInt16: "s6UInt16V", UInt32: "s6UInt32V", UInt64: "s6UInt64V",
  Any: "yp", AnyObject: "yXl", Void: "yt",
};
const FOUNDATION = ["Data", "Date", "URL", "UUID", "Locale", "TimeZone", "Calendar", "DateComponents", "IndexPath", "Decimal", "Measurement", "Notification", "URLRequest", "URLComponents", "CharacterSet", "AttributedString"];
const PROTOCOLS = {
  Hashable: "$sSHMp", Equatable: "$sSQMp", Comparable: "$sSLMp", Encodable: "$sSEMp", Decodable: "$sSeMp",
  Sequence: "$sSTMp", Collection: "$sSlMp", BidirectionalCollection: "$sSKMp", RandomAccessCollection: "$sSkMp",
  Error: "$ss5ErrorMp",
};
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MANGLED = /^[A-Za-z0-9_$]+$/;
const MAX = 24;

const ident = (s) => s.length + s;
const moduleName = (m) => (m === "Swift" ? "s" : ident(m));

/** Splits "K: V" at the top-level colon (not inside brackets). */
function splitPair(inner) {
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === ":" && depth === 0) return [inner.slice(0, i), inner.slice(i + 1)];
  }
  return null;
}

/** The possible mangled spellings of a type an app named, best guess first. */
export function swiftTypeNames(name) {
  const s = String(name == null ? "" : name).trim();
  if (!s || s.length > 300) return [];
  if (s.endsWith("?")) return swiftTypeNames(s.slice(0, -1)).map((x) => x + "Sg");
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1);
    const pair = splitPair(inner);
    if (!pair) return swiftTypeNames(inner).map((x) => "Say" + x + "G");
    const out = [];
    for (const k of swiftTypeNames(pair[0])) for (const v of swiftTypeNames(pair[1])) if (out.length < MAX) out.push("SDy" + k + v + "G");
    return out;
  }
  if (s.startsWith("$s") || s.startsWith("$S")) return MANGLED.test(s) ? [s.slice(2)] : [];
  // An Objective-C class, as Swift sees it: "objc:NSString".
  if (s.startsWith("objc:")) return IDENT.test(s.slice(5)) ? ["So" + ident(s.slice(5)) + "C"] : [];
  const parts = s.split(".");
  if (!parts.every((p) => IDENT.test(p))) return [];
  if (parts.length === 1) {
    if (SHORT[s]) return [SHORT[s]];
    if (FOUNDATION.includes(s)) return ["10Foundation" + ident(s) + "V"];
    // Already mangled ("10Foundation4DataV"), or a type of the Swift library.
    return [s, ...["V", "O", "C"].map((k) => "s" + ident(s) + k)];
  }
  if (parts[0] === "Swift" && parts.length === 2 && SHORT[parts[1]]) return [SHORT[parts[1]]];
  // Module.Type(.Nested): each level is a struct (V), a class (C) or an enum (O).
  let out = [moduleName(parts[0])];
  for (const p of parts.slice(1)) {
    const next = [];
    for (const base of out) for (const kind of ["V", "C", "O"]) if (next.length < MAX) next.push(base + ident(p) + kind);
    out = next;
  }
  return out;
}

/** The possible symbols of a protocol's descriptor: "Hashable", "Foundation.DataProtocol", or "$s...Mp". */
export function swiftProtocolSymbols(name) {
  const s = String(name == null ? "" : name).trim();
  if (s.startsWith("$s")) return /^\$s[A-Za-z0-9_$]+Mp$/.test(s) ? [s] : [];
  const parts = s.split(".");
  if (!s || parts.length > 2 || !parts.every((p) => IDENT.test(p))) return [];
  const [mod, last] = parts.length === 2 ? parts : ["Swift", parts[0]];
  if (mod === "Swift" && PROTOCOLS[last]) return [PROTOCOLS[last]];
  return ["$s" + moduleName(mod) + ident(last) + "Mp"];
}

const SIMPLE = { void: "void", int: "int", uint: "uint", bool: "bool", double: "double", float: "float", string: "string", object: "object" };
const PASS = ["direct", "indirect", "doubles"];

function typeOrThrow(name, fail) {
  const names = swiftTypeNames(name);
  if (!names.length) throw new Error(fail(String(name)));
  return names;
}

/** One argument of a call, checked. fail(name) makes the "unknown type" message. */
export function cleanSwiftArg(a, fail) {
  if (typeof a === "string") return { k: "string", v: a };
  if (typeof a === "boolean") return { k: "bool", v: a };
  if (typeof a === "number") return Number.isInteger(a) ? { k: "int", v: a } : { k: "double", v: a };
  if (!a || typeof a !== "object") throw new Error(fail(String(a)));
  if (typeof a.__ref === "string") return { k: "object", v: { __ref: a.__ref } };
  const k = String(a.k || "");
  if (k === "int") return { k, v: typeof a.v === "string" && /^-?(0x[0-9a-fA-F]+|\d+)$/.test(a.v) ? a.v : Math.trunc(Number(a.v) || 0) };
  if (k === "bool") return { k, v: !!a.v };
  if (k === "double" || k === "float") return { k, v: Number(a.v) || 0 };
  if (k === "string") return { k, v: String(a.v == null ? "" : a.v) };
  if (k === "object") return { k, v: a.v == null ? null : a.v };
  if (k === "type") return { k, type: typeOrThrow(a.type, fail) };
  if (k === "witness") {
    const protocol = swiftProtocolSymbols(a.protocol);
    if (!protocol.length) throw new Error(fail(String(a.protocol)));
    return { k, type: typeOrThrow(a.type, fail), protocol };
  }
  if (k === "value") {
    const out = { k, type: typeOrThrow(a.type, fail), v: a.v === undefined ? null : a.v };
    if (PASS.includes(a.pass)) out.pass = a.pass;
    return out;
  }
  throw new Error(fail(k));
}

/** What comes back: "Int", "String", "Void", a type name, or { type, pass }. */
export function cleanSwiftReturn(r, fail) {
  if (r == null) return { k: "void" };
  const spec = typeof r === "string" ? { type: r } : r;
  const name = String(spec.type || "");
  const simple = SIMPLE[name.toLowerCase()];
  if (simple && !spec.pass) return { k: simple };
  const out = { k: "value", type: typeOrThrow(name, fail) };
  if (PASS.includes(spec.pass)) out.pass = spec.pass;
  return out;
}
