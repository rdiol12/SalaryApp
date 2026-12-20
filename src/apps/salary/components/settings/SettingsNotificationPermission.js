import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  AppState,
} from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import {
  getNotificationStatus,
  requestNotificationPermission,
} from "../../../../shared/notifications.js";

const STATES = {
  granted: {
    icon: "checkmark-circle",
    get color() { return T.green; },
    text: "התראות מופעלות",
  },
  undetermined: {
    icon: "help-circle",
    get color() { return T.orange; },
    text: "עוד לא אישרת התראות",
    button: "אפשר התראות",
  },
  denied: {
    icon: "close-circle",
    get color() { return T.red; },
    text: "התראות חסומות. אפשר להפעיל אותן בהגדרות של האייפון.",
    button: "פתח הגדרות",
  },
  unavailable: {
    icon: "alert-circle",
    get color() { return T.textSecondary; },
    text: "הגרסה המותקנת לא תומכת בהתראות. התקן גרסה חדשה של האפליקציה.",
  },
};

/** Shows whether the app may send notifications, with a way to allow them. */
export default function SettingsNotificationPermission() {
  const [status, setStatus] = useState(null);

  const refresh = useCallback(
    () => getNotificationStatus().then(setStatus),
    [],
  );

  useEffect(() => {
    refresh();
    // Coming back from the phone's Settings may have changed it.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  if (!status) return null;
  const st = STATES[status];

  const onPress = async () => setStatus(await requestNotificationPermission());

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Ionicons name={st.icon} size={20} color={st.color} />
        <Text style={styles.text}>{st.text}</Text>
      </View>
      {st.button && (
        <TouchableOpacity
          style={styles.button}
          onPress={onPress}
          activeOpacity={0.7}
        >
          <Text style={styles.buttonText}>{st.button}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  text: { flex: 1, color: T.text, fontSize: 14, textAlign: "right" },
  button: {
    marginTop: 10,
    alignSelf: "flex-end",
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  buttonText: { color: "#fff", fontSize: 13, fontWeight: "700" },
}));
