import React from "react";
import { View, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import Text from "../../../shared/i18n/Text";
import * as Haptics from "expo-haptics";
import Ionicons from "../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";

/**
 * Row of job chips under the header. Shown only when the worker has more
 * than one job; the selected job is the one the calendar, list and stats show.
 */
export default function JobSwitcher({
  jobs,
  activeJobId,
  onSelect,
  showAll = false,
  allSelected = false,
  onSelectAll,
}) {
  if (!jobs || jobs.length < 2) return null;
  const tap = () => {
    try {
      Haptics.selectionAsync();
    } catch (e) {
      // ignore
    }
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {showAll && (
          // Combined summary of every job (monthly screen only).
          <TouchableOpacity
            style={[styles.chip, allSelected && styles.chipActive]}
            activeOpacity={0.7}
            onPress={() => {
              if (allSelected) return;
              tap();
              onSelectAll?.();
            }}
          >
            <Ionicons name="layers-outline" size={14} color={allSelected ? "#fff" : T.accent} />
            <Text style={[styles.chipText, allSelected && styles.chipTextActive]}>
              {t("כל העבודות")}
            </Text>
          </TouchableOpacity>
        )}
        {jobs.map((job) => {
          const active = !(showAll && allSelected) && job.id === activeJobId;
          return (
            <TouchableOpacity
              key={job.id}
              style={[styles.chip, active && styles.chipActive]}
              activeOpacity={0.7}
              onPress={() => {
                if (active) return;
                tap();
                onSelect(job.id);
              }}
            >
              <Ionicons
                name={job.isPrimary ? "briefcase" : "briefcase-outline"}
                size={14}
                color={active ? "#fff" : T.accent}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {job.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: {
    backgroundColor: T.bg,
    borderBottomWidth: 1,
    borderBottomColor: T.border,
  },
  row: {
    flexDirection: "row-reverse",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    flexGrow: 1,
  },
  chip: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: T.accent,
    backgroundColor: T.cardBg,
  },
  chipActive: {
    backgroundColor: T.accent,
  },
  chipText: {
    color: T.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  chipTextActive: {
    color: "#fff",
  },
}));
