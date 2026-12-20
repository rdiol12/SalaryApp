import { useState, useEffect, useCallback, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { getFilteredShiftsForMonth } from "../utils/shiftFilters.js";
import {
  getJobs,
  shiftsStorageKey,
  calculateShiftEarned,
  makeMonthShiftsSource,
} from "../utils/jobs.js";
import { setCoordinationShiftsSource } from "../utils/calculations.js";
import { colorShifts } from "../utils/shiftColors.js";
import { t } from "../../../shared/i18n";

// One warning at a time: several saves can fail together.
let saveWarningOpen = false;
export const warnSaveFailed = () => {
  if (saveWarningOpen) return;
  saveWarningOpen = true;
  Alert.alert(
    t("השמירה נכשלה"),
    t("השינוי מוצג במסך אבל לא נשמר בטלפון, ויאבד כשהאפליקציה תיסגר. ייתכן שהאחסון בטלפון מלא. נסה שוב, ושמור גיבוי."),
    [{ text: t("אישור"), onPress: () => { saveWarningOpen = false; } }],
    { onDismiss: () => { saveWarningOpen = false; } },
  );
};

const triggerHaptic = (fn) => {
  try {
    fn?.();
  } catch (e) {
    // ignore if haptics unavailable
  }
};

/**
 * Shifts of every job, kept per job. `shifts` and all handlers work on the
 * active job (config.jobId); `shiftsByJob` holds every job for the combined
 * summary and backup.
 */
export default function useShifts(config, fullConfig = config) {
  const [shiftsByJob, setShiftsByJob] = useState({});
  const activeJobId = config.jobId;
  const activeRef = useRef(activeJobId);
  activeRef.current = activeJobId;

  const jobIds = getJobs(fullConfig).map((j) => j.id);
  const jobIdsKey = jobIds.join("|");

  const loadedRef = useRef(new Set());

  useEffect(() => {
    // Load only jobs not loaded yet, so a new job never overwrites shifts
    // that are still being saved.
    const missing = jobIds.filter((id) => !loadedRef.current.has(id));
    if (missing.length) loadShifts(missing);
  }, [jobIdsKey]);

  const loadShifts = async (ids) => {
    ids.forEach((id) => loadedRef.current.add(id));
    try {
      const entries = await Promise.all(
        ids.map(async (id) => {
          const raw = await AsyncStorage.getItem(shiftsStorageKey(id));
          return [id, raw ? JSON.parse(raw) : {}];
        }),
      );
      setShiftsByJob((prev) => ({ ...Object.fromEntries(entries), ...prev }));
    } catch (e) {
      console.error("Error loading shifts", e);
      Alert.alert(
        t("שגיאה בטעינת נתונים"),
        t("לא הצלחנו לטעון את המשמרות השמורות."),
        [{ text: t("אישור"), style: "default" }],
      );
    }
  };

  const saveShifts = async (jobId, data) => {
    try {
      await AsyncStorage.setItem(shiftsStorageKey(jobId), JSON.stringify(data));
    } catch (e) {
      console.error("Error saving shifts", e);
      warnSaveFailed();
    }
  };

  // Updates the active job's shifts and saves them.
  const updateActive = useCallback((fn) => {
    const jobId = activeRef.current;
    setShiftsByJob((prev) => {
      const next = fn(prev[jobId] || {});
      saveShifts(jobId, next);
      return { ...prev, [jobId]: next };
    });
  }, []);

  const shifts = shiftsByJob[activeJobId] || {};

  // Earlier months' shifts, for the tax coordination's cumulative threshold.
  // Set during render so every calculation in this render sees them.
  setCoordinationShiftsSource(makeMonthShiftsSource(shiftsByJob));

  const calculateEarned = useCallback(
    (dateStr, data) => calculateShiftEarned(dateStr, data, config, shifts),
    [config, shifts],
  );

  const getFilteredShifts = useCallback(
    (displayDate) => {
      return getFilteredShiftsForMonth(
        shifts,
        config,
        displayDate.getMonth(),
        displayDate.getFullYear(),
        calculateEarned,
      );
    },
    [shifts, config, calculateEarned],
  );

  const handleSaveShift = useCallback((date, data) => {
    updateActive((prev) => ({ ...prev, [date]: data }));
    triggerHaptic(() =>
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
    );
  }, [updateActive]);

  /** Saves a shift to a given job, active or not (used by the shift clock). */
  const saveShiftForJob = useCallback((jobId, date, data) => {
    const id = jobId || activeRef.current;
    setShiftsByJob((prev) => {
      const next = { ...(prev[id] || {}), [date]: data };
      saveShifts(id, next);
      return { ...prev, [id]: next };
    });
    triggerHaptic(() =>
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
    );
  }, []);

  const handleDeleteShift = useCallback((date) => {
    updateActive((prev) => {
      const next = { ...prev };
      delete next[date];
      return next;
    });
    triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
  }, [updateActive]);

  const handleDuplicateShift = useCallback(
    (targetDate, data, onSuccess) => {
      if (!targetDate) return;
      const doSave = () => {
        updateActive((prev) => ({ ...prev, [targetDate]: { ...data } }));
        triggerHaptic(() =>
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
        );
        onSuccess?.();
      };

      if (shifts[targetDate]) {
        Alert.alert(t("דריסה"), t("קיימת משמרת בתאריך זה. להחליף?"), [
          { text: t("ביטול"), style: "cancel" },
          { text: t("להחליף"), style: "destructive", onPress: doSave },
        ]);
      } else {
        doSave();
      }
    },
    [shifts, updateActive],
  );

  /** Deletes the active job's shifts on the given dates. */
  const deleteShifts = useCallback((dates) => {
    updateActive((prev) => {
      const next = { ...prev };
      (dates || []).forEach((d) => delete next[d]);
      return next;
    });
    triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
  }, [updateActive]);

  /** Replaces the active job's shifts. */
  const restoreShifts = useCallback(
    (data) => updateActive(() => data || {}),
    [updateActive],
  );

  /** Replaces the shifts of every job given ({ [jobId]: shifts }). */
  const restoreAllShifts = useCallback((byJob) => {
    setShiftsByJob((prev) => {
      const next = { ...prev };
      Object.entries(byJob || {}).forEach(([jobId, data]) => {
        // Restored data wins over whatever is still in storage.
        loadedRef.current.add(jobId);
        next[jobId] = data || {};
        saveShifts(jobId, next[jobId]);
      });
      return next;
    });
  }, []);

  /**
   * Gives `color` to every shift, in every job, that match(date, shift)
   * accepts (a falsy color removes it).
   */
  const recolorShifts = useCallback((color, match) => {
    setShiftsByJob((prev) => {
      const { byJob } = colorShifts(prev, color, match);
      Object.entries(byJob).forEach(([jobId, data]) => saveShifts(jobId, data));
      return { ...prev, ...byJob };
    });
    triggerHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  }, []);

  /** Deletes the stored shifts of jobs that were removed. */
  const removeJobShifts = useCallback((ids) => {
    setShiftsByJob((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        delete next[id];
        loadedRef.current.delete(id);
        AsyncStorage.removeItem(shiftsStorageKey(id)).catch(() => {});
      });
      return next;
    });
  }, []);

  return {
    shifts,
    shiftsByJob,
    calculateEarned,
    getFilteredShifts,
    handleSaveShift,
    saveShiftForJob,
    handleDeleteShift,
    deleteShifts,
    handleDuplicateShift,
    restoreShifts,
    restoreAllShifts,
    removeJobShifts,
    recolorShifts,
  };
}
