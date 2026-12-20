/**
 * A short tour the first time someone opens the screens editor, so a
 * person who never used it knows what each part does. It can be opened
 * again from the "?" button in the editor's header.
 */
import React, { useEffect, useState } from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";

export const TOUR_KEY = "editor_tour_done";

export const TOUR_STEPS = [
  { icon: "color-wand-outline", title: "המסכים שלכם, איך שתרצו", text: "כאן משנים את המסכים של האפליקציה. כל שינוי נשמר מיד, ושום דבר לא נשלח לאינטרנט." },
  { icon: "reorder-four-outline", title: "סדר והסתרה", text: "גוררים בידית ⠿ כדי לשנות סדר, והמתג מסתיר או מציג. לחיצה על שורה פותחת את ההגדרות שלה." },
  { icon: "add-circle-outline", title: "להוסיף דברים", text: "\"הוסף רכיב למסך\": מספרים, גרפים, כפתורים וכללים פשוטים כמו \"כשמסיימים משמרת, להציג הודעה\". בלי לכתוב קוד." },
  { icon: "albums-outline", title: "מסכים מוכנים", text: "\"גלריית תבניות\" מוסיפה מסך שלם בלחיצה אחת. אפשר לשנות אותו אחר כך." },
  { icon: "arrow-undo-outline", title: "אי אפשר לקלקל", text: "\"ביטול\" למעלה מחזיר את השינוי האחרון, ויש גם רשימת גרסאות. אם משהו נתקע, האפליקציה חוזרת לבד למסכים הרגילים." },
];

/** Shows the tour once; `open` forces it (from the "?" button). */
export function useEditorTour(visible) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!visible) return;
    AsyncStorage.getItem(TOUR_KEY)
      .then((v) => {
        if (!v) setShow(true);
      })
      .catch(() => {});
  }, [visible]);
  const close = () => {
    setShow(false);
    AsyncStorage.setItem(TOUR_KEY, "1").catch(() => {});
  };
  return { show, open: () => setShow(true), close };
}

export default function EditorTour({ onClose }) {
  const [i, setI] = useState(0);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;
  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name={step.icon} size={30} color={T.accent} />
        </View>
        <Text style={styles.title}>{t(step.title)}</Text>
        <Text style={styles.text}>{t(step.text)}</Text>
        <View style={styles.dots}>
          {TOUR_STEPS.map((_, n) => (
            <View key={n} style={[styles.dot, n === i && styles.dotOn]} />
          ))}
        </View>
        <View style={styles.buttons}>
          <TouchableOpacity style={styles.next} onPress={() => (last ? onClose() : setI(i + 1))}>
            <Text style={styles.nextText}>{last ? t("מתחילים") : t("הבא")}</Text>
          </TouchableOpacity>
          {!last ? (
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Text style={styles.skip}>{t("דלג")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 50 },
    card: { width: "100%", maxWidth: 380, backgroundColor: T.cardBg, borderRadius: 20, padding: 22, gap: 10, alignItems: "center" },
    iconWrap: { width: 56, height: 56, borderRadius: 28, backgroundColor: T.tint, alignItems: "center", justifyContent: "center" },
    title: { fontSize: 19, fontWeight: "800", color: T.text, textAlign: "center" },
    text: { fontSize: 15, lineHeight: 22, color: T.textSecondary, textAlign: "center" },
    dots: { flexDirection: "row", gap: 6, marginVertical: 4 },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: T.border },
    dotOn: { backgroundColor: T.accent, width: 18 },
    buttons: { width: "100%", gap: 10, alignItems: "center" },
    next: { alignSelf: "stretch", backgroundColor: T.accent, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
    nextText: { color: "#fff", fontSize: 16, fontWeight: "700" },
    skip: { color: T.textSecondary, fontSize: 14 },
  }),
);
