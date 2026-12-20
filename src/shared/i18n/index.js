import en from "./en";

/**
 * App language. The app was written in Hebrew, so every piece of text in the
 * code is the Hebrew original, wrapped in t(). In English, t() looks the
 * Hebrew up in ./en.js; text that has no entry (a name the user typed, a new
 * string nobody translated yet) is shown as it is.
 *
 * Placeholders: t("עבדת {0} שעות", n) fills {0}, {1}... from the extra
 * arguments, in both languages.
 *
 * The language is a setting (fullConfig.language: "he" | "en"). App calls
 * setLanguage() and re-renders its whole tree, like the light/dark theme, and
 * styles made with themedStyles() are mirrored left-to-right for English.
 */

export const LANGUAGES = ["he", "en"];

let current = "he";

export const getLanguage = () => current;
export const isRTL = () => current === "he";

export function setLanguage(lang) {
  current = lang === "en" ? "en" : "he";
}

/** Device language when the user never picked one: Hebrew phones get Hebrew. */
export function detectLanguage() {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || "";
    return /^(he|iw)/i.test(loc) ? "he" : "en";
  } catch {
    return "he";
  }
}

const EDGES = /^(\s*)([\s\S]*?)(\s*)$/;

export function t(text, ...args) {
  if (typeof text !== "string") return text;
  let out = text;
  if (current === "en") {
    const [, lead, core, trail] = EDGES.exec(text);
    const hit = en[core];
    if (hit !== undefined) out = lead + hit + trail;
  }
  // Filled-in values are translated too when they are known Hebrew labels
  // (a month name, a shift type, a label from a constant).
  if (args.length)
    out = out.replace(/\{(\d+)\}/g, (m, i) =>
      args[i] === undefined ? m : typeof args[i] === "string" ? t(args[i]) : String(args[i]),
    );
  return out;
}

/** Locale for dates and numbers (toLocaleDateString etc). */
export const locale = () => (current === "en" ? "en-US" : "he-IL");

/** The main app's name: בית in Hebrew, Bayit in English. */
export const appName = () => (current === "en" ? "Bayit" : "בית");
