/**
 * The settings form for one block, built from its registry `fields`.
 * Text fields save when editing ends; everything else saves on tap.
 * onChange gets { key: value, ... } with every setting that changed.
 */
import React, { useEffect, useState } from "react";
import { View, TextInput, Switch, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import Text from "../../i18n/Text";
import Ionicons from "../../i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../constants/theme.js";
import { DATA_FIELDS, FORMATS, COLORS, ICONS } from "../fields.js";
import { t, isRTL } from "../../i18n";

const ACTION_CHOICES = [
  { action: "openAddShift", label: "הוספת משמרת" },
  { action: "startShift", label: "התחלת משמרת" },
  { action: "endShift", label: "סיום משמרת" },
  { action: "openPayslip", label: "סימולציית תלוש" },
  { action: "openSettings", label: "הגדרות" },
  { action: "openMenu", label: "תפריט" },
  { action: "backup", label: "גיבוי" },
];

const Chips = ({ items, selected, onSelect }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
    {items.map((it) => {
      const on = it.key === selected;
      return (
        <TouchableOpacity key={it.key} onPress={() => onSelect(it)} style={[styles.chip, on && styles.chipOn]}>
          {it.icon ? <Ionicons name={it.icon} size={18} color={on ? "#fff" : T.text} /> : null}
          {it.label ? <Text style={[styles.chipText, on && styles.chipTextOn]}>{it.label}</Text> : null}
        </TouchableOpacity>
      );
    })}
  </ScrollView>
);

const CommitInput = ({ value, onCommit, numeric }) => {
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);
  const commit = () => {
    const v = numeric ? Number(draft) || 0 : draft;
    if (v !== value) onCommit(v);
  };
  return (
    <TextInput
      style={styles.input}
      value={String(draft)}
      onChangeText={setDraft}
      onEndEditing={commit}
      onBlur={commit}
      keyboardType={numeric ? "numeric" : "default"}
      textAlign={isRTL() ? "right" : "left"}
      placeholderTextColor={T.textSecondary}
    />
  );
};

export default function BlockSettings({ block, def, pages, onChange }) {
  const fields = def?.fields || [];
  if (!fields.length) return null;
  const props = block.props || {};

  const control = (f) => {
    const value = f.key === "@onPress" ? block.onPress : props[f.key];
    switch (f.type) {
      case "text":
        return <CommitInput value={value} onCommit={(v) => onChange({ [f.key]: v })} />;
      case "number":
        return <CommitInput numeric value={value} onCommit={(v) => onChange({ [f.key]: v })} />;
      case "boolean":
        return <Switch value={!!value} onValueChange={(v) => onChange({ [f.key]: v })} trackColor={{ true: T.accent }} />;
      case "select":
        return (
          <Chips
            items={f.options.map((o) => ({ key: o.value, label: o.label }))}
            selected={value}
            onSelect={(it) => onChange({ [f.key]: it.key })}
          />
        );
      case "format":
        return (
          <Chips
            items={FORMATS.map((o) => ({ key: o.value, label: o.label }))}
            selected={value}
            onSelect={(it) => onChange({ [f.key]: it.key })}
          />
        );
      case "color":
        return (
          <Chips
            items={COLORS.map((o) => ({ key: o.value, label: o.label }))}
            selected={value}
            onSelect={(it) => onChange({ [f.key]: it.key })}
          />
        );
      case "icon":
        return (
          <Chips
            items={[{ key: "", label: t("בלי") }, ...ICONS.map((i) => ({ key: i, icon: i }))]}
            selected={value || ""}
            onSelect={(it) => onChange({ [f.key]: it.key || undefined })}
          />
        );
      case "data":
        return (
          <Chips
            items={DATA_FIELDS.map((d) => ({ key: `=${d.path}`, label: d.label, format: d.format }))}
            selected={value}
            onSelect={(it) => {
              // A number card shows the new value in its natural format.
              const withFormat = fields.some((x) => x.key === "format");
              onChange(withFormat ? { [f.key]: it.key, format: it.format } : { [f.key]: it.key });
            }}
          />
        );
      case "action": {
        const items = [
          { key: "", label: t("כלום") },
          ...ACTION_CHOICES.map((a) => ({ key: a.action, label: a.label, spec: { action: a.action } })),
          ...pages.map((p) => ({
            key: `goToPage:${p.id}`,
            label: t("מעבר ל{0}", p.title || p.id),
            spec: { action: "goToPage", args: { page: p.id } },
          })),
        ];
        const selected = !value
          ? ""
          : value.action === "goToPage"
            ? `goToPage:${value.args?.page}`
            : value.action;
        return <Chips items={items} selected={selected} onSelect={(it) => onChange({ [f.key]: it.spec || null })} />;
      }
      default:
        return null;
    }
  };

  return (
    <View style={styles.form}>
      {fields.map((f) => (
        <View key={f.key} style={styles.field}>
          <Text style={styles.label}>{f.label}</Text>
          {control(f)}
        </View>
      ))}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  form: { gap: 12, paddingVertical: 8 },
  field: { gap: 6, alignItems: "stretch" },
  label: { fontSize: 12, fontWeight: "700", color: T.textSecondary, textAlign: "right" },
  input: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    color: T.text,
    backgroundColor: T.cardBg,
  },
  chips: { flexDirection: "row-reverse", gap: 6 },
  chip: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.cardBg,
  },
  chipOn: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 13, color: T.text },
  chipTextOn: { color: "#fff", fontWeight: "700" },
}));
