import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { darkTheme as T, themedStyles } from "../../constants/theme.js";
import {
  SHIFT_COLOR_PALETTE,
  getShiftColorLabel,
} from "../../utils/shiftColors.js";

/**
 * Lets the user give a shift a color and say what that color means.
 * The meaning is shared by every shift with that color (saved in settings).
 *
 * value:    { color, label }  (color null = no custom color)
 * onChange: ({ color, label }) => void
 * config:   for the meanings already saved
 */
export default function ShiftColorPicker({ value, onChange, config, inputRef, onInputFocus }) {
  const color = value?.color || null;
  const label = value?.label ?? "";

  const pick = (c) => {
    try {
      Haptics.selectionAsync();
    } catch (e) {}
    if (!c || c === color) {
      onChange({ color: null, label: "" });
      return;
    }
    onChange({ color: c, label: getShiftColorLabel(config, c) });
  };

  return (
    <View style={styles.card}>
      <View style={styles.swatches}>
        <TouchableOpacity
          onPress={() => pick(null)}
          style={[styles.swatchWrap, !color && styles.swatchWrapActive]}
          activeOpacity={0.7}
          accessibilityLabel="ללא צבע"
        >
          <View style={[styles.swatch, styles.swatchNone]}>
            <Ionicons name="close" size={14} color={T.textMuted} />
          </View>
          <Text style={styles.swatchLabel} numberOfLines={1}>
            ללא
          </Text>
        </TouchableOpacity>
        {SHIFT_COLOR_PALETTE.map((c) => {
          const active = c === color;
          const meaning = getShiftColorLabel(config, c);
          return (
            <TouchableOpacity
              key={c}
              onPress={() => pick(c)}
              style={[styles.swatchWrap, active && styles.swatchWrapActive]}
              activeOpacity={0.7}
              accessibilityLabel={meaning || "צבע"}
            >
              <View style={[styles.swatch, { backgroundColor: c }]}>
                {active && <Ionicons name="checkmark" size={14} color="#fff" />}
              </View>
              <Text style={styles.swatchLabel} numberOfLines={1}>
                {active ? label || " " : meaning || " "}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {color ? (
        <View style={styles.labelRow}>
          <View style={[styles.labelDot, { backgroundColor: color }]} />
          <BottomSheetTextInput
            ref={inputRef}
            onFocus={onInputFocus}
            style={styles.labelInput}
            value={label}
            onChangeText={(v) => onChange({ color, label: v })}
            placeholder="מה הצבע הזה אומר? (למשל: לילה, אירוע, משמרת כפולה)"
            placeholderTextColor={T.textPlaceholder}
            maxLength={24}
            returnKeyType="done"
          />
        </View>
      ) : null}
      {color ? (
        <Text style={styles.hint}>
          המשמעות נשמרת לצבע הזה בכל המשמרות, ומופיעה במקרא של לוח השנה.
        </Text>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
  },
  swatches: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    rowGap: 6,
  },
  swatchWrap: {
    width: "16.66%",
    alignItems: "center",
    paddingVertical: 4,
    borderRadius: 10,
  },
  swatchWrapActive: {
    backgroundColor: T.inputBg,
  },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchNone: {
    borderWidth: 1,
    borderColor: T.border,
    borderStyle: "dashed",
    backgroundColor: T.cardBg,
  },
  swatchLabel: {
    fontSize: 10,
    color: T.textSecondary,
    marginTop: 3,
    maxWidth: "95%",
    textAlign: "center",
  },
  labelRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    marginTop: 10,
    backgroundColor: T.inputBg,
    borderRadius: T.radiusSm,
    paddingHorizontal: 10,
  },
  labelDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginLeft: 8,
  },
  labelInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    color: T.text,
    textAlign: "right",
  },
  hint: {
    fontSize: 11,
    color: T.textMuted,
    marginTop: 6,
    textAlign: "right",
  },
}));
