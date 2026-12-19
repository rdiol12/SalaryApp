import { createContext, useContext, useRef, useState } from "react";
import { api, useStore } from "salaryapp";

// Everything that talks to the plugin goes through here, so every call is
// timed and lands in the log screen.
export const PLUGIN = "native-lab";
export const C = {
  bg: "#0B1020", card: "#151C30", card2: "#1D2640", line: "#2A3554", text: "#EEF2FA", dim: "#8D9AB5",
  ok: "#3DDC97", warn: "#FFB547", bad: "#FF6B6B", accent: "#6C8CFF", js: "#F7DF1E", swift: "#FA7343", kotlin: "#A97BFF",
};

export function explain(msg) {
  const m = String(msg || "");
  if (/not installed|no plugin|not found|לא מותקן/i.test(m)) return "התוסף native-lab עוד לא נוסף. מוסיפים אותו ב\"האפליקציות שלי\" ← \"תוספים\".";
  if (/not supported|unsupported|NativePlugins|רק בטלפון|cannot find native module/i.test(m)) return "הגרסה המותקנת של SalaryApp עוד לא יודעת לטעון תוספים. צריך בנייה חדשה אחת.";
  if (/team|signature|signed|not valid for use in process|code signing/i.test(m)) return "האייפון חסם את התוסף כי הוא לא חתום באותה תעודה כמו SalaryApp.";
  if (/arm64|mach-o|wrong architecture/i.test(m)) return "הקובץ לא נבנה לטלפון (arm64).";
  return null;
}

const Lab = createContext(null);
export const useLab = () => useContext(Lab);

export function LabProvider({ children }) {
  const [log, setLog] = useStore("log", []);
  const [status, setStatus] = useState({ state: "idle" });
  const seq = useRef(0);

  const call = async (method, args = {}) => {
    const id = ++seq.current;
    const t0 = Date.now();
    try {
      const out = await api.plugin(PLUGIN, { method, ...args });
      const ms = Date.now() - t0;
      setLog((l) => [{ id: `${t0}-${id}`, method, ms, ok: true, at: t0, summary: JSON.stringify(out).slice(0, 140) }, ...(l || [])].slice(0, 60));
      setStatus((s) => (s.state === "ok" ? s : { state: "ok", language: out && out.language, firstMs: ms }));
      return out;
    } catch (e) {
      const msg = String(e && e.message ? e.message : e);
      setLog((l) => [{ id: `${t0}-${id}`, method, ms: Date.now() - t0, ok: false, at: t0, summary: msg.slice(0, 140) }, ...(l || [])].slice(0, 60));
      setStatus({ state: "error", error: msg });
      throw e;
    }
  };

  return <Lab.Provider value={{ call, log: log || [], clearLog: () => setLog([]), status }}>{children}</Lab.Provider>;
}

// The same work in JavaScript, to compare speed with the compiled code.
export const JS_BENCH = {
  primes(n) {
    const limit = n;
    const s = new Uint8Array(limit + 1).fill(1);
    s[0] = 0; s[1] = 0;
    for (let i = 2; i * i <= limit; i++) if (s[i]) for (let j = i * i; j <= limit; j += i) s[j] = 0;
    let c = 0; for (let i = 0; i <= limit; i++) c += s[i];
    return c;
  },
  matrix(size) {
    const a = new Float64Array(size * size), b = new Float64Array(size * size), c = new Float64Array(size * size);
    for (let i = 0; i < size * size; i++) { a[i] = (i % 7) * 0.5; b[i] = (i % 5) * 0.25; }
    for (let i = 0; i < size; i++) for (let k = 0; k < size; k++) { const x = a[i * size + k]; for (let j = 0; j < size; j++) c[i * size + j] += x * b[k * size + j]; }
    let s = 0; for (let i = 0; i < c.length; i++) s += c[i];
    return s;
  },
  mandelbrot(w) {
    let inside = 0;
    for (let py = 0; py < w; py++) for (let px = 0; px < w; px++) {
      const x0 = (px / w) * 3.5 - 2.5, y0 = (py / w) * 2 - 1;
      let x = 0, y = 0, it = 0;
      while (x * x + y * y <= 4 && it < 200) { const t = x * x - y * y + x0; y = 2 * x * y + y0; x = t; it++; }
      if (it === 200) inside++;
    }
    return inside;
  },
};

export const fmtMs = (ms) => (ms < 1 ? `${ms.toFixed(2)} מ״ש` : ms < 1000 ? `${Math.round(ms)} מ״ש` : `${(ms / 1000).toFixed(2)} שנ׳`);
export const fmtUptime = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d} ימים ${h} שע׳` : `${h} שע׳ ${m} דק׳`;
};
