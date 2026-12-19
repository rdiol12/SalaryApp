import { Appearance } from "react-native";
import { getLanguage } from "../i18n";

/**
 * App colors. The app has a light and a dark palette; the user picks one in
 * Settings > תצוגה (light / dark / follow the phone).
 *
 * Components import `darkTheme as T` (the historical name) and read colors
 * as `T.text`, `T.cardBg`... `T` always reads the palette in use, and
 * styles made with `themedStyles()` are rebuilt for it. When the palette
 * changes, App re-renders its whole tree so every screen draws with it.
 */

const shared = {
  // Radius
  radiusSm: 8,
  radiusMd: 12,
  radiusLg: 16,
  radiusXl: 24,
  glassIntensity: 20,
  springConfig: {
    damping: 15,
    mass: 1,
    stiffness: 120,
  },
};

export const lightPalette = {
  ...shared,
  isDark: false,

  // Backgrounds
  bg: "#F1F4F7",
  cardBg: "#FFFFFF",
  cardBgElevated: "#F7F9FB",
  overlay: "rgba(0,0,0,0.35)",

  // Text
  text: "#2B2F33",
  textSecondary: "#6B7280",
  textMuted: "#8B95A1",
  textPlaceholder: "#9AA4B2",

  // Accents
  accent: "#3E8ED0",
  accentLight: "#D9ECFB",
  green: "#2FA84F",
  greenLight: "#E1F5E7",
  red: "#D9534F",
  redLight: "#FBE4E3",
  orange: "#F0AD4E",
  orangeLight: "#FFF0D6",
  purple: "#8E7CC3",
  purpleLight: "#E6E0F4",
  yellow: "#F1C40F",

  // Borders & Dividers
  border: "#D3DAE3",
  divider: "#E1E7EF",

  // Component tokens
  tabBg: "#E7EEF6",
  tabActive: "#FFFFFF",
  inputBg: "#F0F4F8",

  // State colors
  disabled: "#B0B8C4",
  accentDark: "#2D6FA3",


  // Gradients (Hex pairs for LinearGradients)
  gradients: {
    accent: ["#3E8ED0", "#2575B0"],
    green: ["#2FA84F", "#1E7D35"],
    red: ["#D9534F", "#A93F3B"],
    glass: ["rgba(255,255,255,0.1)", "rgba(255,255,255,0.05)"],
  },

  // Shadows
  shadows: {
    sm: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 3,
      elevation: 2,
    },
    md: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
      elevation: 4,
    },
    lg: {
      shadowColor: "#3E8ED0",
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.2,
      shadowRadius: 20,
      elevation: 10,
    },
  },

  glow: {
    accent: "rgba(62, 142, 208, 0.4)",
    green: "rgba(47, 168, 79, 0.4)",
  },

  // Surfaces that sit on a card: faint tints and translucent panels.
  tint: "rgba(0,0,0,0.03)",
  tintStrong: "rgba(0,0,0,0.06)",
  glassBg: "rgba(255,255,255,0.5)",
  barBg: "rgba(255,255,255,0.75)",
  glassBorder: "rgba(255,255,255,0.8)",
  handle: "rgba(0,0,0,0.12)",
  // Text and icons drawn on accent / green / red fills.
  onAccent: "#FFFFFF",
  statusBar: "dark",
};

export const darkPalette = {
  ...shared,
  isDark: true,

  // Backgrounds
  bg: "#0F1419",
  cardBg: "#1A2129",
  cardBgElevated: "#222B35",
  overlay: "rgba(0,0,0,0.6)",

  // Text
  text: "#E6EAEE",
  textSecondary: "#A3ADB9",
  textMuted: "#7F8A97",
  textPlaceholder: "#6B7684",

  // Accents
  accent: "#5AA6E6",
  accentLight: "#1B3348",
  green: "#3FC266",
  greenLight: "#173524",
  red: "#EF6B67",
  redLight: "#3D1F1F",
  orange: "#F4B860",
  orangeLight: "#3A2E17",
  purple: "#A897DA",
  purpleLight: "#2B2540",
  yellow: "#F5D33F",

  // Borders & Dividers
  border: "#2E3843",
  divider: "#26303A",

  // Component tokens
  tabBg: "#1F2730",
  tabActive: "#2C3743",
  inputBg: "#141A20",

  // State colors
  disabled: "#4A5563",
  accentDark: "#8CC4F2",

  gradients: {
    accent: ["#3E8ED0", "#2A6FA8"],
    green: ["#2FA84F", "#1E7D35"],
    red: ["#D9534F", "#A93F3B"],
    glass: ["rgba(255,255,255,0.06)", "rgba(255,255,255,0.03)"],
  },

  shadows: {
    sm: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.3,
      shadowRadius: 3,
      elevation: 2,
    },
    md: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 8,
      elevation: 4,
    },
    lg: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.45,
      shadowRadius: 20,
      elevation: 10,
    },
  },

  glow: {
    accent: "rgba(90, 166, 230, 0.35)",
    green: "rgba(63, 194, 102, 0.35)",
  },

  tint: "rgba(255,255,255,0.04)",
  tintStrong: "rgba(255,255,255,0.08)",
  glassBg: "rgba(255,255,255,0.06)",
  barBg: "rgba(26,33,41,0.92)",
  glassBorder: "rgba(255,255,255,0.08)",
  handle: "rgba(255,255,255,0.2)",
  onAccent: "#FFFFFF",
  statusBar: "light",
};

export const THEME_MODES = ["system", "light", "dark"];

let current = lightPalette;
let currentName = "light";

/** The palette in use; every key of the palettes reads through to it. */
export const darkTheme = {};
Object.keys(lightPalette).forEach((key) => {
  Object.defineProperty(darkTheme, key, {
    enumerable: true,
    get: () => current[key],
  });
});
export const theme = darkTheme;

export const getThemeName = () => currentName;

/** "light" or "dark", from the user's choice and the phone's setting. */
export function resolveThemeName(mode, systemScheme) {
  if (mode === "light" || mode === "dark") return mode;
  return systemScheme === "dark" ? "dark" : "light";
}

// A mini app's own look on top of the palette (see engine/miniAppTheme.js):
// { key, mode?, colors: { accent, bg, ... } }. null = the app's own look.
let override = null;

const basePalette = () => (currentName === "dark" ? darkPalette : lightPalette);
const rebuild = () => {
  current = override ? { ...basePalette(), ...override.colors } : basePalette();
};

/** Switches the palette. Returns true when it changed. */
export function setThemeName(name) {
  const forced = override?.mode === "light" || override?.mode === "dark" ? override.mode : null;
  const next = (forced || name) === "dark" ? "dark" : "light";
  if (next === currentName) return false;
  currentName = next;
  rebuild();
  return true;
}

/**
 * Draws everything with a mini app's colors (or the app's own, for null).
 * Call before the tree draws, like setThemeName, and re-mount the tree when
 * the key changes. Returns the key styles are cached under.
 */
export function setThemeOverride(next) {
  const key = next?.key || "";
  if (key === (override?.key || "")) return key;
  override = next && next.key ? next : null;
  rebuild();
  return key;
}
export const getThemeOverrideKey = () => override?.key || "";
/** { fontFamily, textScale } for a mini app's text, or null. */
export const getTextOverride = () =>
  override && (override.fontFamily || (override.textScale && override.textScale !== 1))
    ? { fontFamily: override.fontFamily || null, textScale: override.textScale || 1 }
    : null;

/**
 * Makes native controls (date pickers, alerts, keyboard) follow the user's
 * choice: forced light/dark, or the phone's own setting for "system".
 */
export function applyNativeColorScheme(mode) {
  try {
    Appearance.setColorScheme(
      mode === "light" || mode === "dark" ? mode : "unspecified",
    );
  } catch {}
}

/*
 * Left-to-right mirroring. The screens were laid out by hand for Hebrew
 * (row-reverse rows, right-aligned text, right margins). In English every
 * style is mirrored: rows flip, left and right swap, and column content that
 * hugged the right edge hugs the left one.
 */
const SWAP = {
  row: "row-reverse",
  "row-reverse": "row",
};
const SIDE_KEYS = [
  ["marginLeft", "marginRight"],
  ["paddingLeft", "paddingRight"],
  ["left", "right"],
  ["borderLeftWidth", "borderRightWidth"],
  ["borderLeftColor", "borderRightColor"],
  ["borderTopLeftRadius", "borderTopRightRadius"],
  ["borderBottomLeftRadius", "borderBottomRightRadius"],
];
const ALIGN = { "flex-start": "flex-end", "flex-end": "flex-start", left: "right", right: "left" };

/** One style object mirrored left-to-right (always, whatever the language). */
export function mirrorStyle(style) {
  if (!style || typeof style !== "object" || Array.isArray(style)) return style;
  const out = { ...style };
  if (SWAP[style.flexDirection]) out.flexDirection = SWAP[style.flexDirection];
  if (ALIGN[style.textAlign]) out.textAlign = ALIGN[style.textAlign];
  if (style.writingDirection === "rtl") out.writingDirection = "ltr";
  const isRow = style.flexDirection === "row" || style.flexDirection === "row-reverse";
  if (!isRow && ALIGN[style.alignItems]) out.alignItems = ALIGN[style.alignItems];
  if (ALIGN[style.alignSelf]) out.alignSelf = ALIGN[style.alignSelf];
  for (const [a, b] of SIDE_KEYS) {
    delete out[a];
    delete out[b];
    if (style[a] !== undefined) out[b] = style[a];
    if (style[b] !== undefined) out[a] = style[b];
  }
  return out;
}

/** An inline style, mirrored when the app is in English. */
export const flip = (style) =>
  getLanguage() === "en"
    ? Array.isArray(style) ? style.map(flip) : mirrorStyle(style)
    : style;

function mirrorStyles(sheet) {
  if (getLanguage() !== "en" || !sheet) return sheet;
  const out = {};
  for (const k of Object.keys(sheet)) out[k] = mirrorStyle(sheet[k]);
  return out;
}

/**
 * Like StyleSheet.create, but built per palette: pass a function that
 * returns the styles object. Reading `styles.x` gives the style for the
 * palette in use.
 */
export function themedStyles(factory) {
  const cache = {};
  const get = () => {
    const key = currentName + ":" + getLanguage() + ":" + (override?.key || "");
    if (!cache[key]) cache[key] = mirrorStyles(factory());
    return cache[key];
  };
  return new Proxy(
    {},
    {
      get: (_, key) => get()[key],
      has: (_, key) => key in get(),
      ownKeys: () => Reflect.ownKeys(get()),
      getOwnPropertyDescriptor: (_, key) => {
        const d = Object.getOwnPropertyDescriptor(get(), key);
        return d ? { ...d, configurable: true } : undefined;
      },
    },
  );
}
