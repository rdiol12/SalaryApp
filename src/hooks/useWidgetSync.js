import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { buildWidgetSnapshot } from "../utils/widgetData.js";
import { isWidgetSupported, setWidgetSnapshot } from "../utils/widgetBridge.js";

const DEBOUNCE_MS = 400;

/**
 * Keeps the home screen widget up to date: rewrites its snapshot when
 * shifts, settings or the shift clock change, and when the app comes back
 * to the foreground (a new day or salary month may have started).
 */
export default function useWidgetSync({ ready, fullConfig, shiftsByJob, clockStart, clockJobId }) {
  const latest = useRef({});
  latest.current = { fullConfig, shiftsByJob, clockStart, clockJobId };
  const timer = useRef(null);

  const push = () => {
    const { fullConfig: c, shiftsByJob: s, clockStart: start, clockJobId: jobId } = latest.current;
    try {
      setWidgetSnapshot(buildWidgetSnapshot(c, s, start, new Date(), jobId));
    } catch (e) {
      console.warn("widget: could not build snapshot", e);
    }
  };

  const clockMs = clockStart ? clockStart.getTime() : null;

  useEffect(() => {
    if (!ready || !isWidgetSupported()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(push, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [ready, fullConfig, shiftsByJob, clockMs, clockJobId]);

  useEffect(() => {
    if (!ready || !isWidgetSupported()) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" || state === "background") push();
    });
    return () => sub.remove();
  }, [ready]);
}
