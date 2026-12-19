/**
 * The settings form for one block, built from its registry `fields`.
 * Text fields save when editing ends; everything else saves on tap.
 * onChange gets { key: value, ... } with every setting that changed.
 */
import React, { useEffect, useState } from "react";
import { View, TextInput, Switch, ScrollView, TouchableOpacity, StyleSheet, Platform } from "react-native";
import Text from "../../i18n/Text";
import Ionicons from "../../i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../constants/theme.js";
import { DATA_FIELDS, FORMATS, COLORS, ICONS, formatValue } from "../fields.js";
import { runFormula, FUNCTION_NAMES } from "../formula.js";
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

/** The result of a formula as it would show, or its error. */
const Preview = ({ formula, data, format }) => {
  if (!data) return null;
  const { value, error } = runFormula(formula, data);
  return (
    <Text style={[styles.preview, error && { color: T.red }]}>
      {error ? t("שגיאה: {0}", error) : t("תוצאה עכשיו: {0}", formatValue(value, format || (typeof value === "number" ? "number" : "text")))}
    </Text>
  );
};

/**
 * A text field that saves when editing ends. Text starting with "=" is a
 * formula: it shows its result (or error) as you type, and is saved only
 * when it works.
 */
const CONDITIONAL_EXAMPLE = '=if(goal.remaining > 0, "red", "green")';

const CommitInput = ({ value, onCommit, numeric, data, format, formulaOnly }) => {
  const shown = formulaOnly ? String(value ?? "").replace(/^=/, "") : value ?? "";
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [value]);
  const asFormula = formulaOnly || String(draft).startsWith("=");
  const formula = formulaOnly ? draft : String(draft).slice(1);
  const commit = () => {
    if (asFormula && runFormula(formula, data || {}).error && data) return;
    const v = formulaOnly ? `=${draft}` : numeric && !asFormula ? Number(draft) || 0 : draft;
    if (v !== value) onCommit(v);
  };
  return (
    <View style={{ gap: 4 }}>
      <TextInput
        style={[styles.input, asFormula && styles.formulaInput]}
        value={String(draft)}
        onChangeText={setDraft}
        onEndEditing={commit}
        onBlur={commit}
        keyboardType={numeric && !asFormula ? "numeric" : "default"}
        autoCapitalize="none"
        autoCorrect={false}
        textAlign={asFormula || !isRTL() ? "left" : "right"}
        placeholder={formulaOnly ? "month.net - 3000" : undefined}
        placeholderTextColor={T.textSecondary}
      />
      {asFormula ? <Preview formula={formula} data={data} format={format} /> : null}
      {formulaOnly ? (
        <Text style={styles.hint}>{t("+ - * / ( ) · {0} · לחצו על ערך כדי להוסיף אותו:", FUNCTION_NAMES.join(", "))}</Text>
      ) : null}
      {formulaOnly ? (
        <Chips
          items={DATA_FIELDS.map((d) => ({ key: d.path, label: d.path }))}
          selected={null}
          onSelect={(it) => setDraft((d) => `${d}${d && !/[\s(]$/.test(d) ? " " : ""}${it.key}`)}
        />
      ) : null}
    </View>
  );
};

/**
 * A code field: saves when editing ends, and "הרצת בדיקה" runs the code once
 * without applying anything it asks for, listing those requests instead.
 */
const CodeInput = ({ value, onCommit, onTest }) => {
  const [draft, setDraft] = useState(value ?? "");
  const [test, setTest] = useState(null);
  useEffect(() => setDraft(value ?? ""), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const runTest = async () => {
    commit();
    setTest({ running: true });
    const answer = await onTest(draft);
    if (!answer.ok) return setTest({ error: answer.error });
    const result = answer.result === null || answer.result === undefined ? "—" : JSON.stringify(answer.result);
    const asks = (answer.actions || []).map((a) => a.action);
    setTest({
      text:
        t("תוצאה: {0}", result.length > 300 ? `${result.slice(0, 300)}…` : result) +
        (asks.length ? t("\nבלחיצה היה מבצע: {0}", asks.join(", ")) : "") +
        (answer.alerts?.length ? t("\nהודעות: {0}", answer.alerts.join(" | ")) : ""),
    });
  };
  return (
    <View style={{ gap: 6 }}>
      <TextInput
        style={[styles.input, styles.formulaInput, styles.code]}
        value={String(draft)}
        onChangeText={setDraft}
        onEndEditing={commit}
        onBlur={commit}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        textAlign="left"
        textAlignVertical="top"
      />
      {onTest ? (
        <TouchableOpacity style={styles.testBtn} onPress={runTest} disabled={test?.running}>
          <Ionicons name="play-outline" size={16} color={T.accent} />
          <Text style={{ color: T.accent, fontWeight: "700" }}>{test?.running ? t("רץ…") : t("הרצת בדיקה")}</Text>
        </TouchableOpacity>
      ) : null}
      {test?.text ? <Text style={styles.preview} selectable>{test.text}</Text> : null}
      {test?.error ? <Text style={[styles.preview, { color: T.red }]} selectable>{t("שגיאה: {0}", test.error)}</Text> : null}
      <Text style={styles.hint}>
        {"api.data · api.shifts · api.saveShift(date, shift) · api.deleteShift(date) · api.setSetting(key, value) · api.goTo(page) · api.alert(text) · api.storage.get/set · api.block(type, props, children)"}
      </Text>
    </View>
  );
};

const isPlainField = (v) => typeof v === "string" && DATA_FIELDS.some((d) => `=${d.path}` === v);

export default function BlockSettings({ block, def, pages, data, onChange, onTestCode }) {
  const fields = def?.fields || [];
  if (!fields.length) return null;
  const props = block.props || {};

  const control = (f) => {
    const value = f.key === "@onPress" ? block.onPress : props[f.key];
    switch (f.type) {
      case "text":
        return <CommitInput value={value} data={data} onCommit={(v) => onChange({ [f.key]: v })} />;
      case "code":
        return <CodeInput value={value} onCommit={(v) => onChange({ [f.key]: v })} onTest={onTestCode} />;
      case "number":
        return <CommitInput numeric value={value} data={data} onCommit={(v) => onChange({ [f.key]: v })} />;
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
      case "color": {
        // A color, or "לפי תנאי" for a formula that gives a color name,
        // such as if(goal.remaining > 0, "red", "green").
        const conditional = typeof value === "string" && value.startsWith("=");
        const base = f.background
          ? [{ key: "", label: t("בלי") }, ...COLORS.filter((o) => o.value !== "text").map((o) => ({ key: o.value, label: o.label }))]
          : COLORS.map((o) => ({ key: o.value, label: o.label }));
        return (
          <View style={{ gap: 6 }}>
            <Chips
              items={[...base, { key: "@formula", label: t("לפי תנאי…"), icon: "git-branch-outline" }]}
              selected={conditional ? "@formula" : value || ""}
              onSelect={(it) => {
                if (it.key === "@formula") {
                  if (!conditional) onChange({ [f.key]: CONDITIONAL_EXAMPLE });
                  return;
                }
                onChange({ [f.key]: it.key || undefined });
              }}
            />
            {conditional ? (
              <>
                <CommitInput formulaOnly value={value} data={data} format="text" onCommit={(v) => onChange({ [f.key]: v })} />
                <Text style={styles.hint}>
                  {t("התוצאה היא שם צבע: \"green\", \"red\", \"orange\", \"purple\" או \"accent\".")}
                </Text>
              </>
            ) : null}
          </View>
        );
      }
      case "icon":
        return (
          <Chips
            items={[{ key: "", label: t("בלי") }, ...ICONS.map((i) => ({ key: i, icon: i }))]}
            selected={value || ""}
            onSelect={(it) => onChange({ [f.key]: it.key || undefined })}
          />
        );
      case "data": {
        // A live value from the list, or "נוסחה" for a formula of your own.
        const formulaMode = value !== undefined && !isPlainField(value);
        const withFormat = fields.some((x) => x.key === "format");
        return (
          <View style={{ gap: 6 }}>
            <Chips
              items={[
                ...DATA_FIELDS.map((d) => ({ key: `=${d.path}`, label: d.label, format: d.format })),
                { key: "@formula", label: t("נוסחה…"), icon: "calculator-outline" },
              ]}
              selected={formulaMode ? "@formula" : value}
              onSelect={(it) => {
                if (it.key === "@formula") {
                  if (!formulaMode) onChange({ [f.key]: `${value || "=month.net"} + 0` });
                  return;
                }
                // A number card shows the new value in its natural format.
                onChange(withFormat ? { [f.key]: it.key, format: it.format } : { [f.key]: it.key });
              }}
            />
            {formulaMode ? (
              <CommitInput
                formulaOnly
                value={value}
                data={data}
                format={props.format}
                onCommit={(v) => onChange({ [f.key]: v })}
              />
            ) : null}
          </View>
        );
      }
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
      {fields.filter((f) => !f.showIf || f.showIf(props)).map((f) => (
        <View key={f.key} style={styles.field}>
          <Text style={styles.label}>{f.label}</Text>
          {control(f)}
          {f.type === "text" ? <Text style={styles.hint}>{t("אפשר גם נוסחה: התחילו ב-=")}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  form: { gap: 12, paddingVertical: 8 },
  field: { gap: 6, alignItems: "stretch" },
  label: { fontSize: 12, fontWeight: "700", color: T.textSecondary, textAlign: "right" },
  hint: { fontSize: 11, color: T.textSecondary, textAlign: "right", opacity: 0.8 },
  code: { minHeight: 180, fontSize: 13, writingDirection: "ltr" },
  testBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 6, alignSelf: "flex-end", paddingVertical: 4 },
  preview: { fontSize: 12, color: T.textSecondary, textAlign: "right" },
  formulaInput: { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 14 },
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
