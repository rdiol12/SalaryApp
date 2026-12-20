import { useEffect, useMemo } from "react";
import {
  computeDailyTarget,
  isDailyTargetReminderOn,
  targetReachedAt,
  formatHoursMinutes,
} from "../../apps/salary/utils/dailyTarget.js";
import {
  ensureNotificationPermission,
  scheduleAt,
  cancelScheduled,
} from "../../shared/notifications.js";
import { t } from "../../shared/i18n";

export const DAILY_TARGET_NOTIFICATION_ID = "daily-target";

const basisLabel = (target) =>
  target.basis === "monthly" ? t("המינימום החודשי") : t("המינימום השבועי");

/**
 * Today's hours target, and a notification at the moment it is reached
 * while the worker is clocked in (shift start + target hours).
 */
export default function useDailyTargetReminder({ config, shifts, clockedIn, startTime }) {
  const startMs = startTime ? startTime.getTime() : null;

  const target = useMemo(
    () =>
      computeDailyTarget(config, shifts, startMs ? new Date(startMs) : new Date(), {
        working: !!startMs,
      }),
    [config, shifts, startMs],
  );

  const reachedAt =
    target && target.hours > 0 && startMs ? targetReachedAt(startMs, target.hours) : null;
  const reachedMs = reachedAt ? reachedAt.getTime() : null;
  const enabled = isDailyTargetReminderOn(config);

  useEffect(() => {
    if (!clockedIn || !reachedMs || !enabled) {
      cancelScheduled(DAILY_TARGET_NOTIFICATION_ID);
      return;
    }
    const part = target[target.basis];
    ensureNotificationPermission().then((ok) => {
      if (!ok) return;
      scheduleAt(
        DAILY_TARGET_NOTIFICATION_ID,
        new Date(reachedMs),
        t("הגעת ליעד השעות של היום ✅"),
        t("עבדת {0} שעות היום, מספיק כדי לעמוד ב{1} ({2} ימי עבודה כולל היום).", formatHoursMinutes(target.hours), basisLabel(
          target,
        ), part.daysLeft),
      );
    });
  }, [clockedIn, reachedMs, enabled]);

  return { target, reachedAt };
}
