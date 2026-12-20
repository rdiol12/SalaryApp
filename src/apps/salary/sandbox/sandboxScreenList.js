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

/** Whether the user turned on the sandbox version of this screen. */
export const usesSandboxScreen = (config, key) => config?.sandboxScreens?.[key] === true;
