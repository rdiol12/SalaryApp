/**
 * npm packages for user-built React apps.
 *
 * A package comes as a .tgz (from npm, or a file the user opens). Only its
 * JavaScript is kept, and only the files its entry point can reach, so
 * a big package stays small. Its dependencies come along the same way.
 * Inside the sandbox the files are compiled (sucrase: import/export and
 * JSX) the first time they are required, and `import x from "name"` finds
 * them. Packages with native code (Swift, Kotlin, Java, Objective-C)
 * can't run without a new build of SalaryApp, so they are refused.
 *
 * Stored shape, per app: { [name]: { version, main, files: { path: code }, deps: [names], user } }
 * (user: the user added it; the others came along as dependencies).
 * This file is pure (no React Native), so it is easy to test.
 */
import { gunzipSync, strFromU8 } from "fflate";
import { t } from "../../shared/i18n/index.js";

// Packages SalaryApp already gives every app: never downloaded.
export const PROVIDED = [
  "react", "react-native", "salaryapp", "react-native-svg", "expo-linear-gradient", "@expo/vector-icons",
  "react-native-reanimated", "react-native-maps", "lodash", "dayjs", "zustand",
];
// Node's own modules: not on a phone.
export const NODE_BUILTINS = [
  "fs", "path", "os", "child_process", "http", "https", "net", "tls", "crypto", "stream", "zlib", "dns",
  "cluster", "worker_threads", "readline", "vm", "module", "url", "util", "events", "buffer", "assert",
];
export const MAX_PACKAGE_BYTES = 6 * 1024 * 1024; // per app, all packages together
const KEEP = /\.(js|cjs|mjs|jsx|json)$/i;

export class PackageError extends Error {}
/** A package with Swift / Kotlin: it can only come with a new build. */
export class NeedsBuildError extends PackageError {
  constructor(name, range = "latest") {
    super(t("ב-{0} יש קוד של iPhone או Android (Swift/Kotlin). חבילה כזו צריכה גרסה חדשה של בית.", name || "החבילה"));
    this.pkg = name;
    this.range = range;
  }
}

/** "name", "name@1.2", "@scope/name@^2" -> { name, range }. */
export function parseSpec(spec) {
  const s = String(spec || "").trim();
  const at = s.indexOf("@", s.startsWith("@") ? 1 : 0);
  const name = (at > 0 ? s.slice(0, at) : s).trim().toLowerCase();
  const range = (at > 0 ? s.slice(at + 1) : "").trim() || "latest";
  if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/.test(name)) throw new PackageError(t('"{0}" הוא לא שם של חבילה', s));
  return { name, range };
}

/** The package a specifier points at: "lodash/fp" -> "lodash", "@a/b/c" -> "@a/b". */
export const packageNameOf = (spec) => {
  const parts = String(spec).split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
};

// ---- versions (the parts of semver package.json files use) ----
const parseV = (v) => {
  const m = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:-([\w.-]+))?/.exec(String(v).trim());
  if (!m) return null;
  const n = (x) => (x === undefined || x === "x" || x === "*" ? null : Number(x));
  return { major: Number(m[1]), minor: n(m[2]), patch: n(m[3]), pre: m[4] || "" };
};
const cmp = (a, b) => a.major - b.major || (a.minor || 0) - (b.minor || 0) || (a.patch || 0) - (b.patch || 0) || (a.pre ? (b.pre ? (a.pre < b.pre ? -1 : a.pre > b.pre ? 1 : 0) : -1) : b.pre ? 1 : 0);
const full = (p) => ({ major: p.major, minor: p.minor || 0, patch: p.patch || 0, pre: p.pre });

function satisfiesOne(v, comp) {
  comp = comp.trim();
  if (!comp || comp === "*" || comp === "x" || comp === "latest") return true;
  const m = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(comp);
  const op = m[1] || "";
  const p = parseV(m[2]);
  if (!p) return false;
  const lo = full(p);
  if (op === ">=") return cmp(v, lo) >= 0;
  if (op === ">") return cmp(v, lo) > 0;
  if (op === "<=") return cmp(v, lo) <= 0;
  if (op === "<") return cmp(v, lo) < 0;
  let hi;
  if (op === "^") {
    hi = p.major > 0 || p.minor === null ? { major: p.major + 1, minor: 0, patch: 0, pre: "" }
      : p.minor > 0 || p.patch === null ? { major: 0, minor: p.minor + 1, patch: 0, pre: "" }
      : { major: 0, minor: 0, patch: p.patch + 1, pre: "" };
  } else if (op === "~" || p.patch === null) {
    hi = p.minor === null ? { major: p.major + 1, minor: 0, patch: 0, pre: "" } : { major: p.major, minor: p.minor + 1, patch: 0, pre: "" };
  } else return cmp(v, lo) === 0;
  return cmp(v, lo) >= 0 && cmp(v, hi) < 0;
}

/** Does version v match the range ("^1.2", "1.x", ">=2 <3", "1 || 2", "1.2.3 - 1.4")? */
export function satisfies(version, range) {
  const v = parseV(version);
  if (!v) return false;
  return String(range || "*").split("||").some((part) => {
    const hy = /^\s*(\S+)\s+-\s+(\S+)\s*$/.exec(part);
    const comps = hy ? [">=" + hy[1], "<=" + hy[2]] : part.trim().replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1").split(/\s+/);
    // A pre-release only matches a range that names one.
    if (v.pre && !/-/.test(part)) return false;
    return comps.every((c) => satisfiesOne(v, c));
  });
}

/** The newest of the versions that matches (npm's dist-tags first for "latest" and other tags). */
export function pickVersion(meta, range) {
  const tags = meta?.["dist-tags"] || {};
  if (tags[range]) return tags[range];
  const versions = Object.keys(meta?.versions || {});
  if (versions.includes(range)) return range;
  const ok = versions.filter((v) => satisfies(v, range)).sort((a, b) => cmp(parseV(b), parseV(a)));
  if (tags.latest && ok.includes(tags.latest) && range !== "*") {
    // Like npm: prefer "latest" when it fits.
    return tags.latest;
  }
  return ok[0] || null;
}

// ---- the .tgz ----
/** { path: Uint8Array } of the files in a .tgz, without the top folder ("package/"). */
export function untgz(bytes) {
  let tar;
  try {
    tar = gunzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  } catch (e) {
    throw new PackageError(t("זה לא קובץ חבילה (.tgz)"));
  }
  const out = {};
  let longName = null;
  for (let off = 0; off + 512 <= tar.length; ) {
    const head = tar.subarray(off, off + 512);
    if (head.every((b) => b === 0)) break;
    const str = (a, b) => strFromU8(head.subarray(a, b)).replace(/\0.*$/s, "");
    let name = str(0, 100);
    const prefix = str(345, 500);
    if (prefix) name = `${prefix}/${name}`;
    const size = parseInt(str(124, 136).trim() || "0", 8) || 0;
    const type = String.fromCharCode(head[156] || 48);
    const body = tar.subarray(off + 512, off + 512 + size);
    if (type === "L") longName = strFromU8(body).replace(/\0.*$/s, "");
    else {
      if (longName) name = longName;
      longName = null;
      if (type === "0" || type === "\0" || type === "7") out[name.replace(/^[^/]+\//, "")] = body;
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** Does the package bring native code? It would need a new build. */
export const hasNativeCode = (paths) =>
  paths.some((p) => /\.(podspec|swift|m|mm|kt|java|gradle)$/i.test(p) || /^(ios|android|cpp)\//.test(p));

// ---- resolving inside a package (the same rules run in the sandbox) ----
const CONDITIONS = ["react-native", "browser", "require", "default", "import"];
const pickExport = (target) => {
  if (typeof target === "string") return target;
  if (Array.isArray(target)) return target.map(pickExport).find(Boolean) || null;
  if (target && typeof target === "object") {
    for (const c of CONDITIONS) if (target[c] !== undefined) {
      const r = pickExport(target[c]);
      if (r) return r;
    }
  }
  return null;
};
const norm = (p) => {
  const out = [];
  for (const part of p.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
};

/** The file a path means: itself, with .js/.json, or a folder's index. */
export function fileOf(files, p) {
  p = norm(p);
  for (const c of [p, `${p}.js`, `${p}.cjs`, `${p}.mjs`, `${p}.jsx`, `${p}.json`, `${p}/index.js`, `${p}/index.cjs`, `${p}/index.mjs`, `${p}/index.json`]) {
    if (files[c] !== undefined) return c;
  }
  if (files[`${p}/package.json`] !== undefined) {
    try {
      const main = JSON.parse(files[`${p}/package.json`]).main;
      if (main) return fileOf(files, `${p}/${main}`);
    } catch (e) {}
  }
  return null;
}

/** The file of "name" or "name/sub" inside the package with this package.json. */
export function entryOf(pkgJson, files, sub = "") {
  const pj = pkgJson || {};
  if (pj.exports && typeof pj.exports === "object" && !Array.isArray(pj.exports) && Object.keys(pj.exports).some((k) => k.startsWith("."))) {
    const key = sub ? `./${sub}` : ".";
    let target = pj.exports[key];
    if (target === undefined) {
      const star = Object.keys(pj.exports).find((k) => k.includes("*") && key.startsWith(k.split("*")[0]));
      if (star) {
        const t = pickExport(pj.exports[star]);
        if (t) target = t.replace("*", key.slice(star.split("*")[0].length));
      }
    }
    const t = pickExport(target);
    if (t) {
      const f = fileOf(files, t);
      if (f) return f;
    }
  } else if (!sub && pj.exports) {
    const f = fileOf(files, pickExport(pj.exports) || "");
    if (f) return f;
  }
  if (sub) return fileOf(files, sub);
  for (const field of ["react-native", "browser", "main", "module"]) {
    if (typeof pj[field] === "string") {
      const f = fileOf(files, pj[field]);
      if (f) return f;
    }
  }
  return fileOf(files, "index");
}

/** What a file imports or requires (static strings only). */
export function specifiersIn(code) {
  const out = new Set();
  const re = /(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s*|\bimport\s+)(["'])([^"'\n]+)\1/g;
  let m;
  while ((m = re.exec(code))) out.add(m[2]);
  return [...out];
}

/**
 * Keeps the JavaScript files of a package that are reachable from what is
 * used of it: subs is the set of paths imported ("" is the package itself,
 * "fp" is "name/fp"); all: also every path its "exports" names (a package
 * the user adds). Returns { version, main, files, deps: { name: { range, subs } } }.
 */
export function trimPackage(rawFiles, { name, subs = new Set([""]), all = false } = {}) {
  const paths = Object.keys(rawFiles);
  if (hasNativeCode(paths)) throw new NeedsBuildError(name);
  const text = {};
  for (const p of paths) if (KEEP.test(p) || p === "package.json") text[p] = typeof rawFiles[p] === "string" ? rawFiles[p] : strFromU8(rawFiles[p]);
  let pj = {};
  try {
    pj = JSON.parse(text["package.json"] || "{}");
  } catch (e) {}
  const label = name || pj.name || "החבילה";
  const main = entryOf(pj, text);
  const queue = [];
  for (const sub of subs) {
    const f = sub ? entryOf(pj, text, sub) : main;
    if (!f) throw new PackageError(sub ? t("אין ב-{0} קובץ בשם {1}", label, sub) : t("ב-{0} אין קובץ JavaScript לפתוח", label));
    queue.push(f);
  }
  // Sub-paths named in "exports" can be imported too (like "pkg/sub").
  if (all && pj.exports && typeof pj.exports === "object") {
    for (const k of Object.keys(pj.exports)) if (k.startsWith("./") && !k.includes("*") && !/\.json$/.test(k)) {
      const f = entryOf(pj, text, k.slice(2));
      if (f) queue.push(f);
    }
  }
  const keep = { "package.json": text["package.json"] || "{}" };
  const used = new Map();
  while (queue.length) {
    const f = queue.pop();
    if (keep[f] !== undefined && f !== "package.json") continue;
    keep[f] = text[f];
    if (/\.json$/i.test(f)) continue;
    for (const spec of specifiersIn(text[f])) {
      if (spec.startsWith(".") || spec.startsWith("/")) {
        const dir = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "";
        const r = fileOf(text, spec.startsWith("/") ? spec : `${dir}/${spec}`);
        if (r && keep[r] === undefined) queue.push(r);
      } else {
        const n = packageNameOf(spec);
        if (!used.has(n)) used.set(n, new Set());
        used.get(n).add(spec.slice(n.length + 1));
      }
    }
  }
  const declared = { ...(pj.peerDependencies || {}), ...(pj.optionalDependencies || {}), ...(pj.dependencies || {}) };
  const deps = {};
  for (const [d, dSubs] of used) {
    if (d === pj.name || PROVIDED.includes(d) || NODE_BUILTINS.includes(d.replace(/^node:/, ""))) continue;
    if (declared[d] !== undefined) deps[d] = { range: declared[d], subs: dSubs };
  }
  return { version: pj.version || "0.0.0", main: main || null, files: keep, deps };
}

// ---- the app's package.json and patch files ----
/** The packages an app's package.json asks for: { name: range } (ones SalaryApp has are left out). */
export function manifestOf(text) {
  let pj;
  try {
    pj = typeof text === "string" ? JSON.parse(text) : text;
  } catch (e) {
    throw new PackageError(t("package.json לא נקרא"));
  }
  const out = {};
  for (const [n, r] of Object.entries({ ...(pj?.peerDependencies || {}), ...(pj?.dependencies || {}) })) {
    const name = String(n).toLowerCase();
    if (PROVIDED.includes(name) || NODE_BUILTINS.includes(name)) continue;
    // Only versions from npm (not git or local paths).
    if (typeof r === "string" && !/^(git|github:|file:|link:|https?:|workspace:)/.test(r)) out[name] = r;
  }
  return out;
}

/**
 * Splits patch files (patch-package style: diffs of node_modules/<name>/...)
 * into { [package]: [{ path, hunks, created, removed }] }.
 */
export function parsePatches(texts) {
  const out = {};
  for (const text of texts || []) {
    const lines = String(text).replace(/\r\n/g, "\n").split("\n");
    let cur = null;
    let hunk = null;
    const pathOf = (l) => l.replace(/^(---|\+\+\+)\s+/, "").replace(/\t.*$/, "").trim();
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
        const from = pathOf(l);
        const to = pathOf(lines[i + 1]);
        const real = to === "/dev/null" ? from : to;
        const m = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)\/(.+)$/.exec(real);
        if (!m) throw new PackageError(t("קובץ התיקון לא מכוון לחבילה (node_modules/...)"));
        cur = { path: m[2], hunks: [], created: from === "/dev/null", removed: to === "/dev/null" };
        (out[m[1].toLowerCase()] = out[m[1].toLowerCase()] || []).push(cur);
        hunk = null;
        i++;
        continue;
      }
      const h = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/.exec(l);
      if (h && cur) {
        hunk = { at: Number(h[1]), old: [], new: [] };
        cur.hunks.push(hunk);
        continue;
      }
      if (!hunk) continue;
      if (l.startsWith(" ")) {
        hunk.old.push(l.slice(1));
        hunk.new.push(l.slice(1));
      } else if (l.startsWith("-")) hunk.old.push(l.slice(1));
      else if (l.startsWith("+")) hunk.new.push(l.slice(1));
      else if (l === "" && i < lines.length - 1) {
        hunk.old.push("");
        hunk.new.push("");
      }
    }
  }
  return out;
}

/** Applies one package's file diffs to its files ({ path: text }); returns new files. */
export function applyPatch(files, diffs, name) {
  const out = { ...files };
  for (const d of diffs || []) {
    if (d.removed) {
      delete out[d.path];
      continue;
    }
    let lines = d.created ? [] : String(out[d.path] ?? "").split("\n");
    if (!d.created && out[d.path] === undefined) throw new PackageError(t("תיקון ל-{0}: אין קובץ {1}", name, d.path));
    let shift = 0;
    for (const h of d.hunks) {
      const want = h.old;
      const guess = Math.max(0, h.at - 1 + shift);
      let at = -1;
      const fits = (k) => k >= 0 && k + want.length <= lines.length && want.every((x, j) => lines[k + j] === x);
      for (let r = 0; r <= lines.length && at < 0; r++) {
        if (fits(guess + r)) at = guess + r;
        else if (r && fits(guess - r)) at = guess - r;
      }
      if (d.created && !want.length) at = 0;
      if (at < 0) throw new PackageError(t("תיקון ל-{0}: השינוי בשורה {1} של {2} לא מתאים לגרסה הזו", name, h.at, d.path));
      lines = [...lines.slice(0, at), ...h.new, ...lines.slice(at + want.length)];
      shift += h.new.length - want.length;
    }
    out[d.path] = lines.join("\n");
  }
  return out;
}

export const sizeOf = (pkgs) =>
  Object.values(pkgs || {}).reduce((n, p) => n + Object.values(p.files || {}).reduce((m, c) => m + String(c).length, 0), 0);

/**
 * Installs a package and what it needs into `installed` (a copy is returned).
 * get(name, range) resolves to { version, bytes } of the package's .tgz;
 * for an opened file, pass first: { bytes } and the name is read from it.
 */
export async function installPackage(spec, installed, get, first = null, { patches = {}, native = {} } = {}) {
  const out = { ...(installed || {}) };
  const patched = [];
  // A package with a patch file gets it before anything is traced.
  const readTgz = (name, bytes) => {
    const files = untgz(bytes);
    if (!patches[name]) return files;
    const text = {};
    for (const [p, b] of Object.entries(files)) text[p] = KEEP.test(p) || p === "package.json" ? strFromU8(b) : b;
    patched.push(name);
    return applyPatch(text, patches[name], name);
  };
  const raw = new Map(); // name -> files of its .tgz, read once
  const want = new Map(); // name -> { range, subs, user }
  const done = new Map(); // name -> subs it was trimmed with
  const nameIn = (files) => {
    try {
      const pj = files["package.json"];
      return String(JSON.parse(typeof pj === "string" ? pj : strFromU8(pj)).name || "").toLowerCase();
    } catch (e) {
      return "";
    }
  };
  let top;
  if (first) {
    let files = untgz(first.bytes);
    top = nameIn(files);
    if (top && patches[top]) files = readTgz(top, first.bytes);
    if (!top) throw new PackageError(t("לחבילה אין שם"));
    raw.set(top, files);
    want.set(top, { range: "*", subs: new Set([""]), user: true });
  } else {
    top = parseSpec(spec).name;
    want.set(top, { range: parseSpec(spec).range, subs: new Set([""]), user: true });
  }
  if (PROVIDED.includes(top)) throw new PackageError(t("{0} כבר כלולה בבית", top));
  // A native package this build was compiled with: nothing to download.
  if (native[top]) return { packages: out, name: top, added: [], patched, native: native[top] };
  const added = [];
  for (let guard = 0; guard < 500; guard++) {
    const next = [...want.keys()].find((n) => {
      const d = done.get(n);
      return !d || [...want.get(n).subs].some((x) => !d.has(x));
    });
    if (!next) break;
    const w = want.get(next);
    const have = out[next];
    // An installed package that fits and already has what is used stays.
    if (!w.user && !raw.has(next) && !patches[next] && have && satisfies(have.version, w.range) && [...w.subs].every((x) => x === "" ? have.main : true)) {
      done.set(next, new Set(w.subs));
      continue;
    }
    if (!raw.has(next)) raw.set(next, readTgz(next, (await get(next, w.range)).bytes));
    let pkg;
    try {
      pkg = trimPackage(raw.get(next), { name: next, subs: w.subs, all: w.user });
    } catch (e) {
      if (e instanceof NeedsBuildError) e.range = w.range;
      throw e;
    }
    out[next] = { version: pkg.version, main: pkg.main, files: pkg.files, deps: Object.keys(pkg.deps), user: w.user || !!have?.user };
    if (!added.includes(next)) added.push(next);
    done.set(next, new Set(w.subs));
    for (const [d, info] of Object.entries(pkg.deps)) {
      if (native[d]) continue; // compiled into this build
      const cur = want.get(d);
      if (cur) info.subs.forEach((x) => cur.subs.add(x));
      else want.set(d, { range: info.range, subs: new Set(info.subs), user: false });
    }
  }
  if (sizeOf(out) > MAX_PACKAGE_BYTES) {
    throw new PackageError(t("גדול מדי: כל החבילות של אפליקציה יחד יכולות לתפוס עד {0} MB", Math.round(MAX_PACKAGE_BYTES / 1024 / 1024)));
  }
  return { packages: out, name: top, added, patched };
}

/**
 * Installs everything an app's package.json lists that isn't there yet
 * (or doesn't fit the range). Returns { packages, added, failed: [{ name, error }] }.
 */
export async function installManifest(manifest, installed, get, { patches = {}, native = {} } = {}) {
  let pkgs = { ...(installed || {}) };
  const added = [];
  const failed = [];
  const needsBuild = {};
  for (const [name, range] of Object.entries(manifest || {})) {
    if (native[name]) continue;
    if (pkgs[name]?.user && satisfies(pkgs[name].version, range) && !patches[name]) continue;
    try {
      const r = await installPackage(`${name}@${range}`, pkgs, get, null, { patches, native });
      pkgs = r.packages;
      added.push(...r.added);
    } catch (e) {
      if (e instanceof NeedsBuildError) needsBuild[e.pkg || name] = e.pkg === name || !e.pkg ? range : e.range;
      else failed.push({ name, error: String(e?.message || e) });
    }
  }
  return { packages: pkgs, added, failed, needsBuild };
}

/** What still has to be installed for the app's package.json: [name]. */
export const missingFrom = (manifest, installed, native = {}) =>
  Object.entries(manifest || {}).filter(([n, r]) => !native[n] && (!installed?.[n] || !satisfies(installed[n].version, r))).map(([n]) => n);

/** The text for the build's "native_packages" box: "name@range, ...". */
export const buildListText = (needed) =>
  Object.entries(needed || {})
    .map(([n, r]) => (r && r !== "latest" ? `${n}@${r}` : n))
    .join(", ");

/** Removes a package (dependencies no other package uses go too). */
export function removePackage(installed, name) {
  const out = { ...(installed || {}) };
  delete out[name];
  // Keep only what the packages the user added still reach.
  const reach = new Set();
  const walk = (n) => {
    if (reach.has(n) || !out[n]) return;
    reach.add(n);
    (out[n].deps || []).forEach(walk);
  };
  Object.keys(out).filter((n) => out[n].user).forEach(walk);
  for (const n of Object.keys(out)) if (!reach.has(n)) delete out[n];
  return out;
}

/** The npm registry: metadata, then the .tgz of the chosen version. */
export function npmGetter(fetchFn) {
  return async (name, range) => {
    const res = await fetchFn(`https://registry.npmjs.org/${name.replace("/", "%2F")}`, { headers: { Accept: "application/vnd.npm.install-v1+json" } });
    if (res.status === 404) throw new PackageError(t("אין חבילה בשם {0}", name));
    if (!res.ok) throw new PackageError(t("npm החזיר שגיאה {0}", res.status));
    const meta = await res.json();
    const version = pickVersion(meta, range);
    if (!version) throw new PackageError(t("אין ל-{0} גרסה שמתאימה ל-{1}", name, range));
    const url = meta.versions[version]?.dist?.tarball;
    if (!url || !/^https:\/\/registry\.npmjs\.org\//.test(url)) throw new PackageError(t("אין קובץ להורדה של {0}", `${name}@${version}`));
    const tg = await fetchFn(url);
    if (!tg.ok) throw new PackageError(t("ההורדה נכשלה ({0})", tg.status));
    return { version, bytes: new Uint8Array(await tg.arrayBuffer()) };
  };
}
