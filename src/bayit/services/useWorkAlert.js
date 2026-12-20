import { useState, useEffect, useCallback, useMemo } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getWorkAlertSettings,
  buildWorkAlerts,
  thresholdTime,
  dateKey,
  findOngoingManualShift,
  OVERTIME_APPROVALS_KEY,
  WORK_ALERT_ID_PREFIX,
  MAX_WORK_ALERTS,
} from "../../apps/salary/utils/workAlert.js";
import {
  ensureNotificationPermission,
  scheduleAt,
  cancelScheduled,
} from "../../shared/notifications.js";

const cancelAll = () =>
  Promise.all(
    Array.from({ length: MAX_WORK_ALERTS }, (_, i) =>
      cancelScheduled(`${WORK_ALERT_ID_PREFIX}${i}`),
    ),
  );

/**
 * Schedules the "reached N hours" alerts for the running shift and keeps the
 * per-day "boss approved overtime" marks. The running shift is the shift
 * clock, or else a shift entered by hand for today that is going on now.
 */
export default function useWorkAlert({
  clockedIn,
  startTime: clockStart,
  config,
  shifts,
}) {
  const settings = useMemo(
    () => getWorkAlertSettings(config),
    [config?.workAlert],
  );
  const [approvals, setApprovals] = useState({});

  // Re-check hand-entered shifts every minute (one may start or end).
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    const t = setInterval(
      () => setMinute(Math.floor(Date.now() / 60000)),
      30000,
    );
    return () => clearInterval(t);
  }, []);
  const manual = useMemo(
    () =>
      clockedIn || !settings.enabled
        ? null
        : findOngoingManualShift(shifts, new Date(minute * 60000)),
    [clockedIn, settings.enabled, shifts, minute],
  );
  const running = clockedIn || !!manual;
  const startTime = clockedIn ? clockStart : manual?.start || null;
  const plannedEndMs = manual ? manual.end.getTime() : null;

  useEffect(() => {
    AsyncStorage.getItem(OVERTIME_APPROVALS_KEY)
      .then((v) => v && setApprovals(JSON.parse(v)))
      .catch(() => {});
  }, []);

  const dayKey = startTime ? dateKey(startTime) : dateKey(new Date());
  const approved = !!approvals[dayKey];

  const toggleApproved = useCallback(async () => {
    const next = { ...approvals };
    if (next[dayKey]) delete next[dayKey];
    else next[dayKey] = true;
    // Keep only the last 60 days.
    const cutoff = dateKey(new Date(Date.now() - 60 * 86400000));
    Object.keys(next).forEach((k) => k < cutoff && delete next[k]);
    setApprovals(next);
    await AsyncStorage.setItem(OVERTIME_APPROVALS_KEY, JSON.stringify(next));
  }, [approvals, dayKey]);

  const startMs = startTime ? startTime.getTime() : null;

  // Reschedule whenever the shift, the settings or the approval change.
  useEffect(() => {
    let stale = false;
    (async () => {
      await cancelAll();
      if (!running || !startMs || !settings.enabled) return;
      const start = new Date(startMs);
      // A hand-entered shift planned to end before the threshold needs no alert.
      if (
        plannedEndMs &&
        plannedEndMs <= thresholdTime(start, settings).getTime()
      )
        return;
      const alerts = buildWorkAlerts(start, settings, approved);
      if (!alerts.length) return;
      if (!(await ensureNotificationPermission()) || stale) return;
      for (const a of alerts) {
        if (stale) return;
        await scheduleAt(a.id, a.date, a.title, a.body);
      }
    })();
    return () => {
      stale = true;
    };
  }, [running, startMs, plannedEndMs, settings, approved]);

  let reachTime =
    running && startTime && settings.enabled
      ? thresholdTime(startTime, settings)
      : null;
  // A hand-entered shift planned to end before the threshold: nothing to show.
  if (reachTime && plannedEndMs && plannedEndMs <= reachTime.getTime())
    reachTime = null;
  const plannedEnd = manual ? manual.end : null;

  return {
    settings,
    approved,
    toggleApproved,
    reachTime,
    startTime,
    plannedEnd,
  };
}
