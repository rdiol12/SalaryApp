/**
 * Editor card: the user's own shift fields (tips, km…). Each one gets an
 * input in the shift form, and its totals in formulas and scripts as
 * month.custom.<key> and today.custom.<key>.
 */
import React, { useState } from "react";
import { View, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { t, isRTL } from "../../../shared/i18n";
import { addCustomField, removeCustomField } from "../customFields.js";

const KINDS = [
  { value: "number", label: "מספר" },
  { value: "currency", label: "₪ סכום" },
];

export default function CustomFieldsCard({ fields = [], onChange }) {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState("currency");
  const add = () => {
    const next = addCustomField(fields, label, kind);
    if (next !== fields) onChange(next);
    setLabel("");
  };
  return (
    <>
      <Text style={styles.groupTitle}>{t("שדות במשמרת")}</Text>
      <Text style={styles.hint}>
        {t("שדות משלך שממלאים בכל משמרת, כמו טיפים או קילומטרים. הסכום החודשי זמין בנוסחאות ובסקריפטים.")}
      </Text>
      <View style={styles.card}>
        {fields.map((f) => (
          <View key={f.key} style={[styles.row, styles.rowBorder]}>
            <Ionicons name={f.kind === "currency" ? "cash-outline" : "speedometer-outline"} size={18} color={T.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel} numberOfLines={1}>{f.label}</Text>
              <Text style={styles.path} selectable>{`month.custom.${f.key}`}</Text>
            </View>
            <TouchableOpacity
              onPress={() => onChange(removeCustomField(fields, f.key))}
              hitSlop={8}
              accessibilityLabel={t("מחיקת השדה {0}", f.label)}
            >
              <Ionicons name="trash-outline" size={18} color={T.red} />
            </TouchableOpacity>
          </View>
        ))}
        <View style={styles.addBox}>
          <TextInput
            style={styles.input}
            value={label}
            onChangeText={setLabel}
            placeholder={t("שם השדה, למשל טיפים")}
            placeholderTextColor={T.textSecondary}
            textAlign={isRTL() ? "right" : "left"}
            onSubmitEditing={add}
            returnKeyType="done"
          />
          <View style={styles.chips}>
            {KINDS.map((k) => (
              <TouchableOpacity
                key={k.value}
                style={[styles.chip, kind === k.value && styles.chipOn]}
                onPress={() => setKind(k.value)}
              >
                <Text style={[styles.chipText, kind === k.value && styles.chipTextOn]}>{t(k.label)}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={[styles.addBtn, !label.trim() && { opacity: 0.4 }]} onPress={add} disabled={!label.trim()}>
              <Ionicons name="add" size={16} color="#fff" />
              <Text style={styles.addText}>{t("הוספה")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    groupTitle: { fontSize: 13, fontWeight: "700", color: T.textSecondary, textAlign: "right", marginTop: 16, marginBottom: 6 },
    hint: { fontSize: 12, color: T.textSecondary, textAlign: "right", marginBottom: 8 },
    card: { backgroundColor: T.cardBg, borderRadius: T.radiusMd, borderWidth: 1, borderColor: T.border, overflow: "hidden" },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
    rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
    rowLabel: { fontSize: 15, color: T.text, textAlign: "right" },
    path: { fontSize: 11, color: T.textSecondary, textAlign: "right", fontFamily: "Menlo" },
    addBox: { padding: 12, gap: 8 },
    input: { borderWidth: 1, borderColor: T.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15, color: T.text, backgroundColor: T.cardBg },
    chips: { flexDirection: "row-reverse", gap: 8, alignItems: "center" },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: T.border },
    chipOn: { backgroundColor: T.accent, borderColor: T.accent },
    chipText: { fontSize: 13, color: T.text },
    chipTextOn: { color: "#fff", fontWeight: "700" },
    addBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 4, marginRight: "auto", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: T.accent },
    addText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  }),
);
