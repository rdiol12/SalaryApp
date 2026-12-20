import React, { useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import MonthYearPicker from "./MonthYearPicker.js";
import * as Haptics from "expo-haptics";
import Ionicons from "../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { formatMonthLabel } from "../utils/shiftFilters.js";
import { t } from "../../../shared/i18n";

export default function MonthNavigator({ displayDate, onChangeMonth }) {
  const [showDatePicker, setShowDatePicker] = useState(false);
  const month = displayDate.getMonth();
  const year = displayDate.getFullYear();

  const goBack = () => {
    try {
      Haptics.selectionAsync();
    } catch (e) {}
    const d = new Date(displayDate);
    d.setMonth(d.getMonth() - 1);
    onChangeMonth(d);
  };

  const goForward = () => {
    try {
      Haptics.selectionAsync();
    } catch (e) {}
    const d = new Date(displayDate);
    d.setMonth(d.getMonth() + 1);
    onChangeMonth(d);
  };

  const handleLabelPress = () => {
    try {
      Haptics.selectionAsync();
    } catch (e) {}
    setShowDatePicker(true);
  };

  const handleSelectDate = (selectedDate) => {
    const d = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    onChangeMonth(d);
  };

  return (
    <View>
      <View style={styles.container}>
        <TouchableOpacity
          onPress={goForward}
          style={styles.arrowBtn}
          activeOpacity={0.6}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-forward" size={20} color={T.accent} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleLabelPress}
          activeOpacity={0.7}
          style={styles.labelBtn}
        >
          <Text style={styles.monthLabel}>{formatMonthLabel(month, year)}</Text>
          <Text style={styles.todayHint}>
            {showDatePicker ? t("בחר חודש") : t("לחץ לבחירת חודש")}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={goBack}
          style={styles.arrowBtn}
          activeOpacity={0.6}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={20} color={T.accent} />
        </TouchableOpacity>
      </View>

      <MonthYearPicker
        visible={showDatePicker}
        value={displayDate}
        onSelect={handleSelectDate}
        onClose={() => setShowDatePicker(false)}
      />
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    backgroundColor: T.cardBg,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: T.tint,
    ...T.shadows.sm,
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: T.accentLight,
    justifyContent: "center",
    alignItems: "center",
  },
  labelBtn: {
    alignItems: "center",
    flex: 1,
  },
  monthLabel: {
    color: T.text,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  todayHint: {
    color: T.accent,
    fontSize: 10,
    fontWeight: "600",
    marginTop: 2,
  },
}));
