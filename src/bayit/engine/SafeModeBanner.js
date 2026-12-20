/**
 * Shown when the app opened in safe mode (see safeMode.js): the user's
 * screens are switched off for this launch and the default ones are drawn.
 */
import React from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import Text from "../../shared/i18n/Text";
import Ionicons from "../../shared/i18n/Ionicons";
import { t } from "../../shared/i18n";
import { darkTheme as T, themedStyles } from "../../shared/theme.js";

export default function SafeModeBanner({ canUndo, onUndo, onRetry, onUseDefault }) {
  return (
    <View style={styles.box} accessibilityRole="alert">
      <View style={styles.titleRow}>
        <Ionicons name="shield-checkmark-outline" size={20} color={T.accent} />
        <Text style={styles.title}>{t("מצב בטוח")}</Text>
      </View>
      <Text style={styles.text}>
        {t("האפליקציה נסגרה כמה פעמים מיד אחרי שנפתחה, אז הפעם מוצגים המסכים הרגילים. המשמרות וההגדרות לא השתנו.")}
      </Text>
      <View style={styles.buttons}>
        {canUndo ? (
          <TouchableOpacity style={[styles.btn, styles.primary]} onPress={onUndo}>
            <Text style={[styles.btnText, { color: "#fff" }]}>{t("ביטול השינוי האחרון")}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.btn} onPress={onRetry}>
          <Text style={styles.btnText}>{t("לנסות שוב את המסכים שלי")}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={onUseDefault}>
          <Text style={styles.btnText}>{t("להישאר עם המסכים הרגילים")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  box: {
    margin: 12,
    marginBottom: 0,
    padding: 14,
    borderRadius: 16,
    backgroundColor: T.cardBg,
    borderWidth: 1,
    borderColor: T.accent,
    gap: 8,
  },
  titleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  title: { fontSize: 16, fontWeight: "800", color: T.text },
  text: { fontSize: 14, color: T.text, textAlign: "right", lineHeight: 20 },
  buttons: { gap: 8 },
  btn: {
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: T.accent,
  },
  primary: { backgroundColor: T.accent },
  btnText: { fontSize: 14, fontWeight: "700", color: T.accent },
}));
