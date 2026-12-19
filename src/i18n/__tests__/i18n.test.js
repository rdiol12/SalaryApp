jest.mock("react-native", () => ({ Appearance: { setColorScheme() {}, getColorScheme: () => "light" } }));

const fs = require("fs");
const path = require("path");
import en from "../en";
import { t, setLanguage, isRTL } from "../index";
import { mirrorStyle } from "../../constants/theme";

const HEBREW = /[\u0590-\u05FF]/;
const ROOT = path.join(__dirname, "../../..");

function sourceFiles(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (name === "node_modules" || name === "__tests__" || name === "i18n") continue;
    if (fs.statSync(p).isDirectory()) sourceFiles(p, out);
    else if (name.endsWith(".js")) out.push(p);
  }
  return out;
}

afterEach(() => setLanguage("he"));

describe("t()", () => {
  test("Hebrew is the source text", () => {
    setLanguage("he");
    expect(t("שמור")).toBe("שמור");
    expect(t("{0} משמרות", 3)).toBe("3 משמרות");
    expect(isRTL()).toBe(true);
  });

  test("English looks the Hebrew up and fills placeholders", () => {
    setLanguage("en");
    expect(t("שמור")).toBe("Save");
    expect(t("{0} משמרות", 3)).toBe("3 shifts");
    expect(t("  שמור ")).toBe("  Save ");
    expect(isRTL()).toBe(false);
  });

  test("unknown text and user names are left alone", () => {
    setLanguage("en");
    expect(t("מסעדה של משה")).toBe("מסעדה של משה");
    expect(t(42)).toBe(42);
  });

  test("known labels passed as values are translated too", () => {
    setLanguage("en");
    expect(t("אין משמרות ב{0}.", "דצמבר")).toBe("No shifts in December.");
  });
});

describe("English dictionary", () => {
  test("every Hebrew text passed to t() in the app has an English entry", () => {
    const missing = [];
    const call = /\bt(?:r)?\(\s*("(?:[^"\\\n]|\\.)*")/g;
    for (const file of [...sourceFiles(path.join(ROOT, "src")), path.join(ROOT, "App.js")]) {
      const src = fs.readFileSync(file, "utf8");
      for (const m of src.matchAll(call)) {
        const key = JSON.parse(m[1]).trim();
        if (HEBREW.test(key) && en[key] === undefined) missing.push(`${path.relative(ROOT, file)}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test("translations keep the same placeholders", () => {
    const ph = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
    const bad = Object.entries(en).filter(([he, eng]) => ph(he) !== ph(eng));
    expect(bad).toEqual([]);
  });
});

describe("mirrorStyle (English layout)", () => {
  test("flips rows, sides and alignment", () => {
    expect(
      mirrorStyle({ flexDirection: "row-reverse", marginRight: 4, paddingLeft: 2, textAlign: "right" }),
    ).toEqual({ flexDirection: "row", marginLeft: 4, paddingRight: 2, textAlign: "left" });
    expect(mirrorStyle({ alignItems: "flex-end" })).toEqual({ alignItems: "flex-start" });
    expect(mirrorStyle({ position: "absolute", left: 10 })).toEqual({ position: "absolute", right: 10 });
  });

  test("leaves vertical alignment in rows alone", () => {
    expect(mirrorStyle({ flexDirection: "row", alignItems: "flex-end" })).toEqual({
      flexDirection: "row-reverse",
      alignItems: "flex-end",
    });
  });
});
