import { useState, useEffect, useCallback, useMemo } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getWorkAlertSettings,
  buildWorkAlerts,
  thresholdTime,
  dateKey,
  OVERTIME_APPROVALS_KEY,
  WORK_ALERT_ID_PREFIX,
  MAX_WORK_ALERTS,
} from "../utils/workAlert.js";
import {
  ensureNotificationPermission,
  scheduleAt,
  cancelScheduled,
} from "../utils/notifications.js";

const cancelAll = () =>
  Promise.all(
    Array.from({ length: MAX_WORK_ALERTS }, (_, i) =>
      cancelScheduled(`${WORK_ALERT_ID_PREFIX}${i}`),
    ),
  );

/**
 * Schedules the "reached N hours" alerts for the running shift and keeps the
 * per-day "boss approved overtime" marks.
 */
export default function useWorkAlert({ clockedIn, startTime, config }) {
  const settings = useMemo(
    () => getWorkAlertSettings(config),
    [config?.workAlert],
  );
  const [approvals, setApprovals] = useState({});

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
      if (!clockedIn || !startMs || !settings.enabled) return;
      const alerts = buildWorkAlerts(new Date(startMs), settings, approved);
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
  }, [clockedIn, startMs, settings, approved]);

  const reachTime =
    clockedIn && startTime && settings.enabled
      ? thresholdTime(startTime, settings)
      : null;

  return { settings, approved, toggleApproved, reachTime };
}
