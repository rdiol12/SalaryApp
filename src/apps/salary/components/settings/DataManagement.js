import React, { useEffect, useState } from "react";
import { View, StyleSheet, TouchableOpacity, Alert } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { backupData } from "../../utils/exportUtils.js";
import {
  parseBackup,
  describeBackup,
  describeLastBackup,
  BackupError,
  LAST_BACKUP_KEY,
} from "../../utils/backup.js";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { t } from "../../../../shared/i18n";

/**
 * Pick a backup file, confirm, and hand it to onRestore. Used by the
 * settings and by the side menu.
 */
export const pickAndRestoreBackup = async (onRestore) => {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/json", "public.json", "text/plain", "*/*"],
      copyToCacheDirectory: true,
    });

    if (result.canceled) return;

    const file = result.assets ? result.assets[0] : result;
    const content = await FileSystem.readAsStringAsync(file.uri);
    const backup = parseBackup(content);

    Alert.alert(
      t("שחזור נתונים"),
      t("{0}.\n\nכל הנתונים שבטלפון עכשיו (הגדרות, עבודות ומשמרות) יוחלפו בנתוני הגיבוי. להמשיך?", describeBackup(backup)),
      [
        { text: t("ביטול"), style: "cancel" },
        {
          text: t("שחזר"),
          style: "destructive",
          onPress: () => {
            try {
              onRestore(backup);
              Alert.alert(t("הצלחה"), t("הנתונים שוחזרו בהצלחה"));
            } catch (e) {
              console.error(e);
              Alert.alert(t("שגיאה"), t("שחזור נכשל"));
            }
          },
        },
      ],
    );
  } catch (e) {
    if (e instanceof BackupError) {
      Alert.alert(t("שגיאה"), e.message);
      return;
    }
    console.error(e);
    Alert.alert(t("שגיאה"), t("שחזור נכשל"));
  }
};

export default function DataManagement({ backupPayload, onRestore }) {
  const [lastBackupAt, setLastBackupAt] = useState(null);

  const loadLastBackup = () =>
    AsyncStorage.getItem(LAST_BACKUP_KEY)
      .then((v) => setLastBackupAt(Number(v) || null))
      .catch(() => {});

  useEffect(() => {
    loadLastBackup();
  }, []);

  const handleBackup = async () => {
    try {
      // Config with every job, plus the shifts of each job.
      await backupData(backupPayload());
      loadLastBackup();
    } catch (e) {
      Alert.alert(t("שגיאה"), t("הגיבוי נכשל"));
    }
  };

  const handleRestore = () => pickAndRestoreBackup(onRestore);

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>{t("ניהול נתונים")}</Text>

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.button, styles.backupBtn]}
          onPress={handleBackup}
          activeOpacity={0.7}
        >
          <Ionicons name="cloud-upload-outline" size={20} color={T.accent} />
          <Text style={styles.btnText}>{t("גיבוי נתונים")}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.restoreBtn]}
          onPress={handleRestore}
          activeOpacity={0.7}
        >
          <Ionicons name="cloud-download-outline" size={20} color={T.red} />
          <Text style={[styles.btnText, { color: T.red }]}>{t("שחזור נתונים")}</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.lastBackup}>{describeLastBackup(lastBackupAt)}</Text>

      <Text style={styles.infoText}>
        {t("המשמרות שמורות רק בטלפון. גיבוי יוצר קובץ עם כל העבודות והמשמרות: בחר \"שמור בקבצים\" כדי לשמור אותו ב-iCloud Drive. שחזור מחליף את כל הנתונים באפליקציה בנתוני הקובץ.")}
      </Text>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: T.divider,
    marginTop: 16,
  },
  sectionTitle: {
    color: T.textSecondary,
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 12,
    textAlign: "right",
  },
  row: {
    flexDirection: "row-reverse",
    gap: 12,
  },
  button: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.cardBgElevated,
    gap: 8,
  },
  backupBtn: {
    borderColor: T.accent,
  },
  restoreBtn: {
    borderColor: T.red,
  },
  btnText: {
    color: T.accent,
    fontSize: 14,
    fontWeight: "700",
  },
  lastBackup: {
    color: T.textSecondary,
    fontSize: 12,
    textAlign: "center",
    marginTop: 12,
  },
  infoText: {
    color: T.textMuted,
    fontSize: 11,
    textAlign: "center",
    marginTop: 6,
  },
}));
