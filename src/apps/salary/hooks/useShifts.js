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

  // Jobs whose stored shifts were asked for, and jobs whose stored shifts
  // are in shiftsByJob (only those may be changed and saved).
  const loadedRef = useRef(new Set());
  const readyRef = useRef(new Set());
  // Changes made to a job before its stored shifts were read (a shift ended
  // from the widget or the lock screen as the app opens, a script that runs
  // when the app opens). They wait, and are made on top of the stored
  // shifts once those are read. Saving them right away would have saved
  // that one change as the job's whole list, over every stored shift.
  const waitingRef = useRef({});

  useEffect(() => {
    // Load only jobs not loaded yet, so a new job never overwrites shifts
    // that are still being saved.
    const missing = jobIds.filter((id) => !loadedRef.current.has(id));
    if (missing.length) loadShifts(missing);
  }, [jobIdsKey]);

  const readJob = async (id) => {
    const raw = await AsyncStorage.getItem(shiftsStorageKey(id));
    return raw ? JSON.parse(raw) : {};
  };

  const loadShifts = async (ids, retry = true) => {
    ids.forEach((id) => loadedRef.current.add(id));
    const results = await Promise.all(
      ids.map((id) =>
        readJob(id).then(
          (data) => ({ id, data }),
          (error) => ({ id, error }),
        ),
      ),
    );
    const got = {};
    const failed = [];
    results.forEach(({ id, data, error }) => {
      // Removed or restored while it was being read.
      if (!loadedRef.current.has(id) || readyRef.current.has(id)) return;
      if (error) {
        console.error("Error loading shifts", id, error);
        loadedRef.current.delete(id);
        failed.push(id);
        return;
      }
      let next = data && typeof data === "object" ? data : {};
      const waiting = waitingRef.current[id] || [];
      delete waitingRef.current[id];
      waiting.forEach((fn) => {
        next = fn(next);
      });
      if (waiting.length) saveShifts(id, next);
      readyRef.current.add(id);
      got[id] = next;
    });
    if (Object.keys(got).length) {
      // The stored shifts win: nothing changes a job before it is read.
      setShiftsByJob((prev) => ({ ...prev, ...got }));
    }
    if (!failed.length) return;
    // Reading can fail for a moment as the phone wakes the app: try again
    // once before telling the worker. Nothing is saved over a job that
    // was not read.
    if (retry) {
      setTimeout(() => loadShifts(failed, false), 700);
      return;
    }
    Alert.alert(
      t("שגיאה בטעינת נתונים"),
      t("לא הצלחנו לטעון את המשמרות השמורות."),
      [{ text: t("אישור"), style: "default" }],
    );
  };

  const saveShifts = async (jobId, data) => {
    try {
      await AsyncStorage.setItem(shiftsStorageKey(jobId), JSON.stringify(data));
    } catch (e) {
      console.error("Error saving shifts", e);
      warnSaveFailed();
    }
  };

  // Changes one job's shifts and saves them; before the job's stored shifts
  // are read, the change waits for them (see waitingRef).
  const changeJob = useCallback((jobId, fn) => {
    if (!readyRef.current.has(jobId)) {
      (waitingRef.current[jobId] = waitingRef.current[jobId] || []).push(fn);
      if (!loadedRef.current.has(jobId)) loadShifts([jobId]);
      return;
    }
    setShiftsByJob((prev) => {
      const next = fn(prev[jobId] || {});
      saveShifts(jobId, next);
      return { ...prev, [jobId]: next };
    });
  }, []);

  // Updates the active job's shifts and saves them.
  const updateActive = useCallback(
    (fn) => changeJob(activeRef.current, fn),
    [changeJob],
  );

  // Every job of the config has its stored shifts read (shiftsByJob is set
  // when one is, so this is up to date on each render).
  const loaded = jobIds.every((id) => readyRef.current.has(id));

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
    changeJob(id, (prev) => ({ ...prev, [date]: data }));
    triggerHaptic(() =>
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
    );
  }, [changeJob]);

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
        // Restored data wins over whatever is still in storage, and over
        // changes that were waiting for it.
        loadedRef.current.add(jobId);
        readyRef.current.add(jobId);
        delete waitingRef.current[jobId];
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
      // Only jobs whose stored shifts were read.
      const read = Object.fromEntries(
        Object.entries(prev).filter(([jobId]) => readyRef.current.has(jobId)),
      );
      const { byJob } = colorShifts(read, color, match);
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
        readyRef.current.delete(id);
        delete waitingRef.current[id];
        AsyncStorage.removeItem(shiftsStorageKey(id)).catch(() => {});
      });
      return next;
    });
  }, []);

  return {
    loaded,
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
