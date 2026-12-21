import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { buildWidgetSnapshot, buildShiftActivity, salaryWidgetEntry } from "../../apps/salary/utils/widgetData.js";
import { setBuiltInWidget } from "../../shared/appWidgetEntries.js";
import { t } from "../../shared/i18n";
import { isWidgetSupported, setWidgetSnapshot, setShiftActivity } from "../../shared/widgetBridge.js";
import { getJobs } from "../../apps/salary/utils/jobs.js";

const DEBOUNCE_MS = 400;

/**
 * Keeps the home screen widget up to date: rewrites its snapshot when
 * shifts, settings or the shift clock change, and when the app comes back
 * to the foreground (a new day or salary month may have started).
 * On iOS it also shows a clocked-in shift as a Live Activity on the lock
 * screen and in the Dynamic Island, and ends it on clock-out.
 */
export default function useWidgetSync({ ready, fullConfig, shiftsByJob, clockStart, clockJobId, clockMode = null, getCard }) {
  const latest = useRef({});
  latest.current = { fullConfig, shiftsByJob, clockStart, clockJobId, clockMode, getCard };
  const timer = useRef(null);

  const push = () => {
    const { fullConfig: c, shiftsByJob: s, clockStart: start, clockJobId: jobId, clockMode: mode, getCard: cardOf } = latest.current;
    try {
      let card = null;
      try {
        card = cardOf ? cardOf() : null;
      } catch (e) {
        card = null; // a broken card never stops the widget update
      }
      const snapshot = buildWidgetSnapshot(c, s, start, new Date(), jobId, { card, clockMode: mode });
      setWidgetSnapshot(snapshot);
      // Salary is one of the apps in the "אפליקציות בית" widget too.
      setBuiltInWidget("salary", salaryWidgetEntry(snapshot, { name: t("שכר") }));
      const jobs = getJobs(c);
      const job = jobs.length > 1 ? jobs.find((j) => j.id === jobId) : null;
      // Settings > התראות can turn the lock screen / Dynamic Island timer off.
      setShiftActivity(c?.liveActivity === false ? null : buildShiftActivity(snapshot, job?.name || ""));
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
  }, [ready, fullConfig, shiftsByJob, clockMs, clockJobId, clockMode]);

  useEffect(() => {
    if (!ready || !isWidgetSupported()) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" || state === "background") push();
    });
    return () => sub.remove();
  }, [ready]);
}
