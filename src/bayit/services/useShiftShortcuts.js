import { useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import {
  buildShiftShortcuts,
  resolveShiftShortcut,
  shortcutFromUrl,
} from "../../apps/salary/utils/shiftShortcuts.js";
import {
  initialQuickAction,
  setQuickActionItems,
  addQuickActionListener,
} from "../../apps/salary/utils/quickActions.js";
import { takePendingShiftEnd, addShiftStopListener } from "../../shared/widgetBridge.js";

/**
 * Long-press on the app icon: "התחל משמרת" / "סיים משמרת".
 * The home screen widget's buttons open the app with a link
 * (salarypro://shift?...) that goes through the same queue, and so does
 * "סיים משמרת" on the Live Activity: it ends the shift at the time it was
 * tapped and replaces a shift already saved on that day.
 *
 * Keeps the icon's quick actions in step with the shift clock, and runs the
 * one that opened the app once settings and the clock are loaded. Starting
 * or ending goes through the same clock the clock bar uses, so the bar, the
 * 8-hour alert and the daily target react exactly as for a tap in the app.
 *
 * @param ready     settings and clock loaded, onboarding done
 * @param clock     the shared useShiftClock()
 * @param jobs      every job ({ id, name })
 * @param activeJobId
 * @param onStart   (jobId) => Promise — switch to the job and clock in
 * @param onEnd     ({ at, replace }) => Promise — clock out and save the shift
 */
export default function useShiftShortcuts({
  ready,
  clock,
  jobs,
  activeJobId,
  onStart,
  onEnd,
}) {
  const [queue, setQueue] = useState(() => {
    const first = initialQuickAction();
    return first ? [first] : [];
  });
  const busy = useRef(false);
  const lastRef = useRef({ id: null, at: 0 });

  // Actions chosen while the app is running (or delivered after launch).
  useEffect(() => {
    const sub = addQuickActionListener((action) => {
      // iOS can deliver the launch action twice (launch options + event).
      const now = Date.now();
      const id = action && action.id;
      if (id && id === lastRef.current.id && now - lastRef.current.at < 3000) {
        return;
      }
      lastRef.current = { id, at: now };
      setQueue((q) => [...q, action]);
    });
    return () => sub.remove();
  }, []);

  // Widget buttons: the link that opened the app, and links while it runs.
  useEffect(() => {
    const push = (url) => {
      const action = shortcutFromUrl(url);
      if (action) setQueue((q) => [...q, action]);
    };
    Linking.getInitialURL().then(push).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => push(url));
    return () => sub.remove();
  }, []);

  // The Live Activity's stop button: taken once everything is loaded, when
  // the app comes back, and right away when it rings while the app runs.
  useEffect(() => {
    if (!ready) return;
    const take = () => {
      const at = takePendingShiftEnd();
      if (at) {
        setQueue((q) => [...q, { id: "live-activity-stop", params: { action: "shift-end" }, at, replace: true }]);
      }
    };
    take();
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") take();
    });
    const stop = addShiftStopListener(take);
    return () => {
      app.remove();
      stop.remove();
    };
  }, [ready]);

  // Remember the launch action too, for the dedupe above.
  useEffect(() => {
    const first = initialQuickAction();
    if (first) lastRef.current = { id: first.id, at: Date.now() };
  }, []);

  // Run queued actions one at a time, once everything is loaded.
  useEffect(() => {
    if (!ready || busy.current || queue.length === 0) return;
    const action = queue[0];
    const step = resolveShiftShortcut(action, {
      jobs,
      clockedIn: clock.clockedIn,
    });
    busy.current = true;
    (async () => {
      try {
        if (step && step.type === "start") await onStart(step.jobId);
        else if (step && step.type === "end") await onEnd({ at: action.at || null, replace: !!action.replace });
      } catch (e) {
        console.error("Quick action failed", e);
      } finally {
        busy.current = false;
        setQueue((q) => q.slice(1));
      }
    })();
  }, [ready, queue, clock.clockedIn]);

  // Keep the icon's menu showing the next thing to do.
  const jobsKey = (jobs || []).map((j) => `${j.id}=${j.name}`).join("|");
  const startKey = clock.startTime ? clock.startTime.getTime() : 0;
  useEffect(() => {
    if (!ready) return;
    setQuickActionItems(
      buildShiftShortcuts({
        jobs,
        activeJobId,
        clockedIn: clock.clockedIn,
        startTime: clock.startTime,
        clockJobId: clock.jobId,
      }),
    );
  }, [ready, jobsKey, activeJobId, clock.clockedIn, startKey, clock.jobId]);
}
