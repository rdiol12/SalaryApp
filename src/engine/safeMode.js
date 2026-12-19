/**
 * Safe mode for the user's screens.
 *
 * Every launch with custom screens counts a "start"; once the app has run
 * for STABLE_MS the count goes back to 0. If the app died soon after
 * starting CRASH_LIMIT times in a row, the next launch draws the default
 * screens instead and offers to undo the last change. Shifts and settings
 * are never touched.
 */
import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BOOT_KEY = "ui_boot_guard";
export const STABLE_MS = 8000;
export const CRASH_LIMIT = 2;

/** Pure: given the stored count, is this launch in safe mode? */
export const isSafeModeStart = (storedCount) => (Number(storedCount) || 0) >= CRASH_LIMIT;

/**
 * Returns { ready, safeMode, leave }. Until `ready`, draw the default
 * screens (the check takes a moment at launch).
 */
export function useSafeMode(hasCustomLayout) {
  const [state, setState] = useState({ ready: false, safeMode: false });

  useEffect(() => {
    let timer;
    let cancelled = false;
    AsyncStorage.getItem(BOOT_KEY)
      .catch(() => null)
      .then((raw) => {
        if (cancelled) return;
        const count = Number(raw) || 0;
        const safeMode = isSafeModeStart(count);
        setState({ ready: true, safeMode });
        if (safeMode) return; // nothing custom is drawn, so nothing to count
        AsyncStorage.setItem(BOOT_KEY, String(count + 1)).catch(() => {});
        timer = setTimeout(() => AsyncStorage.setItem(BOOT_KEY, "0").catch(() => {}), STABLE_MS);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const leave = useCallback(() => {
    AsyncStorage.setItem(BOOT_KEY, "0").catch(() => {});
    setState({ ready: true, safeMode: false });
  }, []);

  return { ...state, safeMode: state.safeMode && hasCustomLayout, leave };
}
