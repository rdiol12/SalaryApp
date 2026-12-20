import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  LAST_BACKUP_KEY,
  BACKUP_REMINDER_KEY,
  countShifts,
  shouldRemindBackup,
  describeLastBackup,
} from "../../apps/salary/utils/backup.js";
import { t as tr } from "../../shared/i18n";

const readMs = async (key) => {
  const v = Number(await AsyncStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : null;
};

/**
 * Once per app launch, after the shifts load: if there is no recent backup,
 * asks whether to back up now. "אחר כך" asks again in a week.
 */
export default function useBackupReminder({ ready, shiftsByJob, onBackup }) {
  const checkedRef = useRef(false);
  const shiftCount = countShifts(shiftsByJob);

  useEffect(() => {
    if (!ready || checkedRef.current || !shiftCount) return;
    checkedRef.current = true;
    // Let the app finish opening first.
    const t = setTimeout(async () => {
      try {
        const [lastBackupAt, lastReminderAt] = await Promise.all([
          readMs(LAST_BACKUP_KEY),
          readMs(BACKUP_REMINDER_KEY),
        ]);
        if (!shouldRemindBackup({ lastBackupAt, lastReminderAt, shiftCount }))
          return;
        await AsyncStorage.setItem(BACKUP_REMINDER_KEY, String(Date.now()));
        Alert.alert(
          tr("גיבוי נתונים"),
          tr("{0}.\nהמשמרות שמורות רק בטלפון. כדאי לשמור קובץ גיבוי ב-iCloud Drive או ב-Files.", describeLastBackup(lastBackupAt)),
          [
            { text: tr("אחר כך"), style: "cancel" },
            { text: tr("גבה עכשיו"), onPress: onBackup },
          ],
        );
      } catch (e) {
        // A reminder is not worth an error.
      }
    }, 3000);
    return () => clearTimeout(t);
  }, [ready, shiftCount > 0]);
}
