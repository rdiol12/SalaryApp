/**
 * A mini app's own look: colors, light/dark, font, text size and corners.
 * Saved on the mini app as `theme`:
 *   {
 *     mode: "app" | "light" | "dark",
 *     accent, bg, card, text,          // "#RRGGBB", or "" for the app's own
 *     font: "system" | "serif" | ...,  // see FONTS
 *     textScale: 0.85 … 1.4,
 *     corners: "sharp" | "normal" | "round",
 *   }
 * themeOverrideOf() turns it into what constants/theme.js setThemeOverride
 * takes. Pure.
 */

export const FONTS = [
  { id: "system", label: "רגיל", ios: null, android: null },
  { id: "rounded", label: "מעוגל", ios: "Arial Rounded MT Bold", android: "sans-serif-medium" },
  { id: "serif", label: "קלאסי", ios: "Georgia", android: "serif" },
  { id: "mono", label: "מכונת כתיבה", ios: "Menlo", android: "monospace" },
  { id: "condensed", label: "צר", ios: "AvenirNextCondensed-Medium", android: "sans-serif-condensed" },
  { id: "light", label: "דק", ios: "HelveticaNeue-Light", android: "sans-serif-light" },
  { id: "hand", label: "כתב יד", ios: "Noteworthy-Light", android: "casual" },
  { id: "fun", label: "שובב", ios: "ChalkboardSE-Regular", android: "cursive" },
];

export const CORNERS = {
  sharp: { radiusSm: 2, radiusMd: 4, radiusLg: 6, radiusXl: 8 },
  normal: null,
  round: { radiusSm: 14, radiusMd: 20, radiusLg: 26, radiusXl: 34 },
};

export const THEME_COLORS = ["#3E8ED0", "#34C759", "#FF9500", "#AF52DE", "#FF3B30", "#5AC8FA", "#FF2D55", "#1C1C1E", "#FFFFFF", "#F5F0E6", "#0B1E33", "#2B2F33"];

export const DEFAULT_THEME = Object.freeze({
  mode: "app",
  accent: "",
  bg: "",
  card: "",
  text: "",
  font: "system",
  textScale: 1,
  corners: "normal",
});

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v) => (HEX.test(v || "") ? v : "");

export function cleanTheme(raw) {
  const t = raw && typeof raw === "object" ? raw : {};
  const scale = Number(t.textScale);
  return {
    mode: ["light", "dark"].includes(t.mode) ? t.mode : "app",
    accent: hex(t.accent),
    bg: hex(t.bg),
    card: hex(t.card),
    text: hex(t.text),
    font: FONTS.some((f) => f.id === t.font) ? t.font : "system",
    textScale: Number.isFinite(scale) ? Math.min(1.4, Math.max(0.85, scale)) : 1,
    corners: CORNERS[t.corners] !== undefined ? t.corners : "normal",
  };
}

const toRgb = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
/** Mixes a toward b; amount 0 = a, 1 = b. */
export const mix = (a, b, amount) => {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * amount));
};
/** 0 (black) … 1 (white). */
export const lightness = (h) => {
  const [r, g, b] = toRgb(h);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

/** True when nothing differs from the app's own look. */
export const isPlainTheme = (theme) => {
  const t = cleanTheme(theme);
  return Object.keys(DEFAULT_THEME).every((k) => t[k] === DEFAULT_THEME[k]);
};

/**
 * What setThemeOverride takes, or null for the app's own look. `key`
 * changes whenever the look does, so styles are rebuilt.
 */
export function themeOverrideOf(theme, appId = "mini") {
  const t = cleanTheme(theme);
  if (isPlainTheme(t)) return null;
  const colors = { ...(CORNERS[t.corners] || {}) };
  if (t.accent) {
    colors.accent = t.accent;
    colors.accentDark = mix(t.accent, "#000000", 0.25);
    colors.accentLight = mix(t.accent, t.bg || "#FFFFFF", 0.8);
    colors.onAccent = lightness(t.accent) > 0.7 ? "#1C1C1E" : "#FFFFFF";
    colors.gradients = { accent: [t.accent, mix(t.accent, "#000000", 0.2)] };
  }
  if (t.bg) {
    colors.bg = t.bg;
    colors.tabBg = mix(t.bg, lightness(t.bg) > 0.5 ? "#000000" : "#FFFFFF", 0.06);
    colors.inputBg = mix(t.bg, lightness(t.bg) > 0.5 ? "#000000" : "#FFFFFF", 0.04);
  }
  if (t.card) {
    colors.cardBg = t.card;
    colors.cardBgElevated = mix(t.card, lightness(t.card) > 0.5 ? "#000000" : "#FFFFFF", 0.04);
    colors.tabActive = t.card;
  }
  if (t.text) {
    colors.text = t.text;
    const base = t.card || t.bg || (lightness(t.text) > 0.5 ? "#000000" : "#FFFFFF");
    colors.textSecondary = mix(t.text, base, 0.35);
    colors.textMuted = mix(t.text, base, 0.45);
    colors.textPlaceholder = mix(t.text, base, 0.55);
    colors.border = mix(t.text, base, 0.8);
    colors.divider = mix(t.text, base, 0.88);
  }
  const key = `${appId}:${JSON.stringify(t)}`;
  return { key, mode: t.mode === "app" ? null : t.mode, colors, font: t.font, textScale: t.textScale };
}

/** The font family to draw with on this platform, or null for the system font. */
export const fontFamilyFor = (fontId, os) => {
  const f = FONTS.find((x) => x.id === fontId);
  if (!f) return null;
  if (os === "android") return f.android;
  return os === "ios" ? f.ios : null;
};
