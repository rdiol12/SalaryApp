/**
 * The salary screens that have a sandbox version, in the order they were
 * moved, one Settings switch each. Kept apart from SandboxScreens.js so plain
 * logic (and its tests) can read it without the screens.
 */
export const SANDBOX_SCREENS = [
  { key: "list", label: "רשימת משמרות" },
  { key: "calendar", label: "לוח שנה" },
  { key: "stats", label: "סטטיסטיקות חודשיות" },
  { key: "yearly", label: "סיכום שנתי" },
  { key: "shift", label: "הוספת משמרת ופרטי משמרת" },
  { key: "payslip", label: "תלוש שכר" },
  { key: "settings", label: "הגדרות" },
  { key: "onboarding", label: "הפעלה ראשונה" },
];

// Safe mode (two failed launches in a row) draws the old screens for that
// launch. Bayit sets this on every render, before any screen is drawn.
let safeMode = false;
export const setSandboxSafeMode = (on) => {
  safeMode = !!on;
};

/**
 * Whether this screen's switch is on. The sandbox screens are the default
 * now: only a switch the user turned off (false) keeps the old screen.
 */
export const sandboxScreenOn = (config, key) => config?.sandboxScreens?.[key] !== false;

/** Whether to draw the sandbox version of this screen right now. */
export const usesSandboxScreen = (config, key) => !safeMode && sandboxScreenOn(config, key);

/** Whether any sandbox screen is on (safe mode then watches launches). */
export const anySandboxScreenOn = (config) => SANDBOX_SCREENS.some((m) => sandboxScreenOn(config, m.key));

/** The switches with every sandbox screen off ("stay with the old screens"). */
export const allSandboxScreensOff = () =>
  Object.fromEntries(SANDBOX_SCREENS.map((m) => [m.key, false]));
