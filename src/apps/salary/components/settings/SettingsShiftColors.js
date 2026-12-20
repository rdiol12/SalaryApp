import React from "react";
import { View, StyleSheet, TextInput } from "react-native";
import Text from "../../../../shared/i18n/Text";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import {
  SHIFT_COLOR_PALETTE,
  getShiftColorLabel,
  upsertShiftColorPreset,
  removeShiftColorPreset,
} from "../../utils/shiftColors.js";
import { t, isRTL } from "../../../../shared/i18n";

/**
 * What each shift color means, for the whole app. A shift gets its color
 * in the shift editor; here the user names (or renames) the colors.
 */
export default function SettingsShiftColors({ config, onChange }) {
  const setLabel = (color, text) => {
    const next = text.trim()
      ? upsertShiftColorPreset(config, color, text)
      : removeShiftColorPreset(config, color);
    onChange("shiftColors", next);
  };

  return (
    <View style={styles.section}>
      <Text style={styles.groupTitle}>{t("צבעי משמרות")}</Text>
      <View style={styles.card}>
        {SHIFT_COLOR_PALETTE.map((c, i) => (
          <View key={c}>
            <View style={styles.row}>
              <View style={[styles.swatch, { backgroundColor: c }]} />
              <TextInput
                style={styles.input}
                value={getShiftColorLabel(config, c)}
                onChangeText={(v) => setLabel(c, v)}
                placeholder={t("מה הצבע הזה אומר?")}
                placeholderTextColor={T.textPlaceholder}
                maxLength={24}
                textAlign={isRTL() ? "right" : "left"}
              />
            </View>
            {i < SHIFT_COLOR_PALETTE.length - 1 && <View style={styles.divider} />}
          </View>
        ))}
      </View>
      <Text style={styles.hint}>
        {t("בוחרים צבע למשמרת בעריכת המשמרת. צבע עם משמעות מופיע במקרא של לוח השנה.")}
      </Text>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  section: { marginBottom: 8, marginTop: 8 },
  groupTitle: {
    color: T.textMuted,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  input: {
    flex: 1,
    paddingVertical: 8,
    fontSize: 14,
    color: T.text,
  },
  divider: { height: 1, backgroundColor: T.divider, marginRight: 46 },
  hint: {
    color: T.textMuted,
    fontSize: 11,
    textAlign: "right",
    marginTop: 6,
  },
}));
