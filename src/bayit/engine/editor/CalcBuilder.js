/**
 * Build a calculation by tapping: [value] [operation] [value or number].
 * No typing of formulas needed. Saves an ordinary formula (calc.js).
 */
import React, { useEffect, useState } from "react";
import { View, TextInput, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
import Text from "../../../shared/i18n/Text";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { t, isRTL } from "../../../shared/i18n";
import { CALC_OPS, parseCalc, buildCalc } from "../calc.js";
import { runFormula } from "../formula.js";
import { formatValue } from "../fields.js";
import ChipScroll from "./ChipScroll.js";

// The picked item comes first, so it is always in view.
const Row = ({ items, selected, onSelect }) => (
  <ChipScroll contentContainerStyle={styles.row}>
    {[...items.filter((it) => it.key === selected), ...items.filter((it) => it.key !== selected)].map((it) => {
      const on = it.key === selected;
      return (
        <TouchableOpacity key={String(it.key)} style={[styles.chip, on && styles.chipOn]} onPress={() => onSelect(it)}>
          <Text style={[styles.chipText, on && styles.chipTextOn]}>{it.label}</Text>
        </TouchableOpacity>
      );
    })}
  </ChipScroll>
);

export default function CalcBuilder({ value, fields, data, format, onChange }) {
  const calc = parseCalc(value) || { a: "month.net", op: "-", b: 0 };
  const numeric = typeof calc.b === "number";
  const [numDraft, setNumDraft] = useState(numeric ? String(calc.b) : "0");
  useEffect(() => {
    if (typeof calc.b === "number") setNumDraft(String(calc.b));
  }, [value]);
  const set = (patch) => onChange(buildCalc({ ...calc, ...patch }));
  const values = fields.filter((f) => f.format !== "text");
  const result = data ? runFormula(String(value || "").slice(1), data) : null;
  return (
    <View style={styles.box}>
      <Text style={styles.step}>{t("1. מאיזה ערך מתחילים")}</Text>
      <Row items={values.map((f) => ({ key: f.path, label: f.label }))} selected={calc.a} onSelect={(it) => set({ a: it.key })} />
      <Text style={styles.step}>{t("2. מה עושים")}</Text>
      <View style={styles.ops}>
        {CALC_OPS.map((o) => (
          <TouchableOpacity key={o.op} style={[styles.chip, calc.op === o.op && styles.chipOn]} onPress={() => set({ op: o.op })}>
            <Text style={[styles.chipText, calc.op === o.op && styles.chipTextOn]}>{t(o.label)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.step}>{t("3. עם מה")}</Text>
      <Row
        items={[{ key: "@num", label: t("מספר שאכתוב") }, ...values.map((f) => ({ key: f.path, label: f.label }))]}
        selected={numeric ? "@num" : calc.b}
        onSelect={(it) => set({ b: it.key === "@num" ? Number(numDraft) || 0 : it.key })}
      />
      {numeric ? (
        <TextInput
          style={styles.input}
          value={numDraft}
          onChangeText={(v) => setNumDraft(v.replace(/[^0-9.-]/g, ""))}
          onEndEditing={() => set({ b: Number(numDraft) || 0 })}
          onBlur={() => set({ b: Number(numDraft) || 0 })}
          keyboardType="decimal-pad"
          textAlign={isRTL() ? "right" : "left"}
          accessibilityLabel={t("מספר")}
        />
      ) : null}
      {result ? (
        <Text style={[styles.result, result.error && { color: T.red }]}>
          {result.error
            ? t("שגיאה: {0}", result.error)
            : t("תוצאה עכשיו: {0}", formatValue(result.value, calc.op === "/" && format === "currency" ? "number" : format || "number"))}
        </Text>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    box: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: T.border, backgroundColor: T.bg },
    step: { fontSize: 12, fontWeight: "700", color: T.textSecondary, textAlign: "right" },
    row: { flexDirection: "row-reverse", gap: 6 },
    ops: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: T.border, backgroundColor: T.cardBg },
    chipOn: { backgroundColor: T.accent, borderColor: T.accent },
    chipText: { fontSize: 13, color: T.text },
    chipTextOn: { color: "#fff", fontWeight: "700" },
    input: { borderWidth: 1, borderColor: T.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15, color: T.text, backgroundColor: T.cardBg },
    result: { fontSize: 13, color: T.textSecondary, textAlign: "right" },
  }),
);
