/**
 * The AI helper sheet of the code editor: write what to change, then send
 * it with your own key (online, only on tap) or copy it to any AI app and
 * paste the answer back (offline). The changes are shown before they apply.
 */
import React, { useEffect, useState } from "react";
import { View, TextInput, TouchableOpacity, ScrollView, Modal, StyleSheet, Switch, ActivityIndicator, Text as RNText } from "react-native";
import * as Clipboard from "expo-clipboard";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { darkTheme as T, themedStyles, flip } from "../../../shared/theme.js";
import { MONO } from "../../../shared/monoFont.js";
import {
  AI_PROVIDERS, buildPrompt, promptForCopy, parseAnswer, lineChanges, loadAiSettings, saveAiSettings, modelOf, askAi,
} from "./aiClient.js";

const ERRORS = {
  auth: "המפתח לא התקבל. בדקו אותו בהגדרות",
  rate: "יותר מדי בקשות כרגע. נסו שוב בעוד דקה",
  refusal: "ה-AI סירב לבקשה הזו",
  network: "אין חיבור. אפשר להעתיק את הבקשה ולהדביק תשובה",
  other: "הבקשה נכשלה: {0}",
};

export default function AiPanel({ visible, onClose, lang, title, code, otherFiles, onApply }) {
  const [settings, setSettings] = useState(null);
  const [setup, setSetup] = useState(false);
  const [request, setRequest] = useState("");
  const [withOthers, setWithOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [answer, setAnswer] = useState(null); // { summary, changes }
  const [note, setNote] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setNote(null);
    loadAiSettings().then(setSettings).catch(() => setSettings({ enabled: false, provider: "claude", models: {}, keys: {} }));
  }, [visible]);

  const activePath = title || `script.${lang === "python" ? "py" : lang || "js"}`;
  const others = (otherFiles || []).filter((f) => f.path !== activePath);
  const prompt = () =>
    buildPrompt({
      request: request.trim(),
      active: { path: activePath, lang, code },
      files: withOthers ? others : [],
    });

  const canSend = !!settings?.enabled && !!settings?.keys?.[settings.provider] && !!request.trim();

  const send = async () => {
    setBusy(true);
    setError(null);
    setAnswer(null);
    try {
      const text = await askAi(settings, prompt());
      setAnswer(parseAnswer(text));
    } catch (e) {
      if (e?.kind) setError(t(ERRORS[e.kind] || ERRORS.other, e.message));
      else setError(t("התשובה לא הייתה בפורמט הנכון. נסו שוב"));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!request.trim()) return setError(t("כתבו קודם מה לשנות"));
    await Clipboard.setStringAsync(promptForCopy(prompt()));
    setError(null);
    setNote(t("הבקשה הועתקה. הדביקו אותה ב-Claude או ב-ChatGPT, העתיקו את כל התשובה, וחזרו ללחוץ \"הדבקת תשובה\"."));
  };

  const paste = async () => {
    setError(null);
    setNote(null);
    try {
      setAnswer(parseAnswer(await Clipboard.getStringAsync()));
    } catch (e) {
      setError(t("בלוח אין תשובה שאפשר לקרוא. העתיקו את כל התשובה של ה-AI ונסו שוב"));
    }
  };

  const applyAnswer = () => {
    const mine = answer.changes.find((ch) => ch.path === activePath);
    const rest = answer.changes.filter((ch) => ch.path !== activePath);
    onApply(mine ? mine.content : null, rest);
    setAnswer(null);
    setRequest("");
  };

  const save = async (next) => {
    setSettings(next);
    await saveAiSettings(next).catch(() => {});
  };

  const fileBefore = (path) => (path === activePath ? code : others.find((f) => f.path === path)?.code ?? "");

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Text style={styles.link}>{t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{t("עזרה מ-AI")}</Text>
          <TouchableOpacity onPress={() => setSetup(!setup)} hitSlop={10}>
            <Ionicons name="settings-outline" size={20} color={T.accent} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {settings && (setup || !settings.enabled) ? (
            <View style={styles.card}>
              <View style={flip({ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" })}>
                <Text style={styles.cardTitle}>{t("חיבור ישיר עם מפתח משלך")}</Text>
                <Switch value={settings.enabled} onValueChange={(v) => save({ ...settings, enabled: v })} trackColor={{ true: T.accent }} />
              </View>
              <Text style={styles.hint}>
                {t("כבוי כברירת מחדל. כשהוא דולק, בית מתחבר לאינטרנט רק כשלוחצים \"שליחה\", ורק לספק שבחרתם. המפתח נשמר רק בטלפון, באחסון המאובטח.")}
              </Text>
              {settings.enabled ? (
                <>
                  <View style={flip({ flexDirection: "row-reverse", gap: 8 })}>
                    {Object.entries(AI_PROVIDERS).map(([id, p]) => (
                      <TouchableOpacity
                        key={id}
                        onPress={() => save({ ...settings, provider: id })}
                        style={[styles.chip, settings.provider === id && styles.chipOn]}
                      >
                        <RNText style={[styles.chipText, settings.provider === id && styles.chipTextOn]}>{p.label}</RNText>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.label}>{t("מפתח API")}</Text>
                  <TextInput
                    value={settings.keys?.[settings.provider] || ""}
                    onChangeText={(k) => setSettings({ ...settings, keys: { ...settings.keys, [settings.provider]: k.trim() } })}
                    onEndEditing={() => save(settings)}
                    onBlur={() => save(settings)}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={settings.provider === "openai" ? "sk-…" : "sk-ant-…"}
                    placeholderTextColor={T.textSecondary}
                    style={[styles.input, L.ltr]}
                  />
                  <Text style={styles.label}>{t("מודל")}</Text>
                  <TextInput
                    value={settings.models?.[settings.provider] ?? ""}
                    onChangeText={(m) => setSettings({ ...settings, models: { ...settings.models, [settings.provider]: m } })}
                    onEndEditing={() => save(settings)}
                    onBlur={() => save(settings)}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={AI_PROVIDERS[settings.provider].model}
                    placeholderTextColor={T.textSecondary}
                    style={[styles.input, L.ltr]}
                  />
                </>
              ) : null}
            </View>
          ) : null}

          <Text style={styles.label}>{t("מה לשנות בקוד?")}</Text>
          <TextInput
            value={request}
            onChangeText={setRequest}
            multiline
            placeholder={t("למשל: הוסף כפתור שמאפס את הספירה, ותקן את השגיאה בשורה 12")}
            placeholderTextColor={T.textSecondary}
            style={[styles.input, styles.request]}
          />
          {others.length ? (
            <View style={flip({ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" })}>
              <Text style={styles.hint}>{t("לשלוח גם את שאר הקבצים של האפליקציה ({0})", others.length)}</Text>
              <Switch value={withOthers} onValueChange={setWithOthers} trackColor={{ true: T.accent }} />
            </View>
          ) : null}

          <View style={styles.buttons}>
            {settings?.enabled ? (
              <TouchableOpacity onPress={send} disabled={!canSend || busy} style={[styles.primary, (!canSend || busy) && { opacity: 0.5 }]}>
                {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="sparkles" size={16} color="#fff" />}
                <Text style={styles.primaryText}>{t("שליחה ל-{0}", AI_PROVIDERS[settings.provider].label)}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={copy} style={styles.secondary}>
              <Ionicons name="copy-outline" size={16} color={T.accent} />
              <Text style={styles.secondaryText}>{t("העתקת הבקשה (בלי אינטרנט)")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={paste} style={styles.secondary}>
              <Ionicons name="clipboard-outline" size={16} color={T.accent} />
              <Text style={styles.secondaryText}>{t("הדבקת תשובה")}</Text>
            </TouchableOpacity>
          </View>
          {settings?.enabled ? <Text style={styles.hint}>{t("מודל: {0}", modelOf(settings))}</Text> : null}
          {note ? <Text style={styles.note}>{note}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {answer ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t("השינויים המוצעים")}</Text>
              {answer.summary ? <Text style={styles.para}>{answer.summary}</Text> : null}
              {answer.changes.length ? (
                answer.changes.map((ch) => {
                  const d = lineChanges(fileBefore(ch.path), ch.content);
                  return (
                    <View key={ch.path} style={styles.fileRow}>
                      <View style={L.fileHead}>
                        <RNText style={[L.path, { color: T.text }]}>{ch.path}</RNText>
                        <RNText style={L.diff}>
                          <RNText style={{ color: T.green }}>{`+${d.added} `}</RNText>
                          <RNText style={{ color: T.red }}>{`−${d.removed}`}</RNText>
                        </RNText>
                      </View>
                      <ScrollView style={styles.codeBox} nestedScrollEnabled>
                        <RNText style={[L.code, { color: T.text }]} selectable>{ch.content}</RNText>
                      </ScrollView>
                    </View>
                  );
                })
              ) : (
                <Text style={styles.hint}>{t("ה-AI לא שינה אף קובץ")}</Text>
              )}
              {answer.changes.length ? (
                <TouchableOpacity onPress={applyAnswer} style={styles.primary}>
                  <Ionicons name="checkmark" size={16} color="#fff" />
                  <Text style={styles.primaryText}>{t("החלת השינויים")}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  sheet: { flex: 1, backgroundColor: T.bg, paddingTop: 12 },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  title: { fontSize: 17, fontWeight: "800", color: T.text },
  link: { fontSize: 16, fontWeight: "700", color: T.accent },
  body: { padding: 16, gap: 10, paddingBottom: 60 },
  card: { backgroundColor: T.cardBg, borderRadius: 14, padding: 12, gap: 8, borderWidth: 1, borderColor: T.border },
  cardTitle: { fontSize: 15, fontWeight: "800", color: T.text, textAlign: "right" },
  label: { fontSize: 13, fontWeight: "700", color: T.textSecondary, textAlign: "right" },
  hint: { fontSize: 12, color: T.textSecondary, textAlign: "right", lineHeight: 17, flexShrink: 1 },
  note: { fontSize: 13, color: T.text, textAlign: "right", lineHeight: 19 },
  para: { fontSize: 14, color: T.text, textAlign: "right", lineHeight: 20 },
  error: { fontSize: 13, color: T.red, textAlign: "right", fontWeight: "600" },
  input: { backgroundColor: T.inputBg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: T.text, fontSize: 14, textAlign: "right" },
  request: { minHeight: 90, textAlignVertical: "top" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: T.inputBg },
  chipOn: { backgroundColor: T.accent },
  chipText: { color: T.text, fontWeight: "700", fontSize: 13 },
  chipTextOn: { color: "#fff" },
  buttons: { gap: 8 },
  primary: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: T.accent, borderRadius: 12, paddingVertical: 12 },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondary: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: T.accentLight, borderRadius: 12, paddingVertical: 10 },
  secondaryText: { color: T.accent, fontWeight: "700", fontSize: 14 },
  fileRow: { gap: 6 },
  codeBox: { maxHeight: 220, backgroundColor: T.inputBg, borderRadius: 8, padding: 8 },
}));

// Code reads left to right in every language: kept out of themedStyles so it isn't mirrored.
const L = StyleSheet.create({
  ltr: { textAlign: "left", writingDirection: "ltr", fontFamily: MONO, fontSize: 13 },
  fileHead: { flexDirection: "row", direction: "ltr", justifyContent: "space-between", alignItems: "center" },
  path: { fontFamily: MONO, fontSize: 12, fontWeight: "700" },
  diff: { fontFamily: MONO, fontSize: 12 },
  code: { fontFamily: MONO, fontSize: 11, textAlign: "left", writingDirection: "ltr" },
});
