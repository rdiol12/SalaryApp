import React from "react";
import { View, Text, StyleSheet, Switch, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { darkTheme as T, themedStyles } from "../../constants/theme.js";

/**
 * Person-level setting: lock the app with Face ID (or the phone passcode)
 * when it opens and after a minute in the background.
 */
export default function SettingsAppLock({ config, onChange }) {
  const enabled = !!config.appLock;

  const toggle = async (v) => {
    if (!v) {
      onChange("appLock", false);
      return;
    }
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        Alert.alert(
          "אין Face ID",
          "כדי לנעול את האפליקציה צריך להגדיר Face ID או קוד גישה בהגדרות הטלפון.",
        );
        return;
      }
      // Confirm once, so the lock is never turned on by someone who cannot
      // open it.
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "אישור נעילת האפליקציה",
        cancelLabel: "ביטול",
      });
      if (result.success) onChange("appLock", true);
    } catch (e) {
      Alert.alert("שגיאה", "לא הצלחנו להפעיל את הנעילה.");
    }
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Ionicons name="lock-closed-outline" size={16} color={T.accent} />
        <Text style={styles.title}>נעילה</Text>
      </View>
      <Text style={styles.helper}>
        האפליקציה תבקש Face ID (או את קוד הטלפון) כשנפתחת, ואחרי דקה ברקע.
      </Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Switch
            value={enabled}
            onValueChange={toggle}
            trackColor={{ false: T.border, true: T.green }}
            thumbColor="#fff"
          />
          <Text style={styles.label}>נעילה עם Face ID</Text>
        </View>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  section: { marginBottom: 16 },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  title: { color: T.text, fontSize: 13, fontWeight: "700" },
  helper: {
    color: T.textSecondary,
    fontSize: 11,
    textAlign: "right",
    marginBottom: 6,
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  divider: { height: 1, backgroundColor: T.divider, marginRight: 12 },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  block: { paddingVertical: 12, paddingHorizontal: 14 },
  label: { color: T.text, fontSize: 14, textAlign: "right" },
}));
