import React from "react";
import {
  View,
  Image,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Linking,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import MemorialCandle from "../../../shared/components/MemorialCandle.js";
import { darkTheme as T, themedStyles } from "../../../shared/theme";
import appJson from "../../../../app.json";
import { t } from "../../../shared/i18n";

const APP_NAME = appJson.expo.name;
const VERSION = appJson.expo.version;
const BUILD =
  Platform.OS === "android"
    ? appJson.expo.android?.versionCode
    : appJson.expo.ios?.buildNumber;

const CREATOR = "Ron";
const GITHUB_USER = "rdiol12";
const REPO_URL = "https://github.com/rdiol12/SalaryApp";
const ISSUES_URL = `${REPO_URL}/issues`;
const COFFEE_URL = "https://www.buymeacoffee.com/rdiol12";

const FEATURES = [
  { icon: "calendar-outline", text: "מעקב משמרות בלוח שנה, ברשימה ובשעון משמרת" },
  { icon: "calculator-outline", text: "חישוב ברוטו ונטו לפי חוקי המס בישראל" },
  { icon: "time-outline", text: "שעות נוספות, שבתות, חגים והפסקות" },
  { icon: "briefcase-outline", text: "כמה עבודות, כל אחת עם הגדרות משלה" },
  { icon: "document-text-outline", text: "תלוש משוער, ייצוא לאקסל ושיתוף" },
  { icon: "cloud-upload-outline", text: "גיבוי ושחזור של כל הנתונים" },
];

const open = (url) => Linking.openURL(url).catch(() => {});

export default function AboutModal({ visible, onClose }) {
  return (
    <SwipeSheet visible={visible} onClose={onClose} backgroundColor={T.bg}>
      {({ dragHandlers, SheetScrollView }) => (
        <View style={styles.wrapper}>
          <View {...dragHandlers} style={styles.top}>
            <View style={styles.handle} />
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityLabel={t("סגירה")}
            >
              <Ionicons name="close" size={22} color={T.textSecondary} />
            </TouchableOpacity>
            <View style={styles.hero}>
              <Image
                source={require("../../../../assets/icon.png")}
                style={styles.icon}
              />
              <Text style={styles.appName}>{APP_NAME}</Text>
              <Text style={styles.tagline}>{t("מעקב משמרות וחישוב משכורת נטו")}</Text>
              <View style={styles.versionPill}>
                <Text style={styles.versionText}>
                  {t("גרסה ")}{VERSION}
                  {BUILD ? ` (${BUILD})` : ""}
                </Text>
              </View>
            </View>
          </View>

          <SheetScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.memorial}>
              <MemorialCandle size={56} />
              <Text style={styles.memorialText}>
                {t("האפליקציה מוקדשת לזכרו של יוסי טהר ז״ל,")}{"\n"}{t("שנפל ב־7.10")}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t("מה האפליקציה עושה")}</Text>
              {FEATURES.map((f) => (
                <View key={f.icon} style={styles.featureRow}>
                  <View style={styles.featureIcon}>
                    <Ionicons name={f.icon} size={16} color={T.accent} />
                  </View>
                  <Text style={styles.featureText}>{f.text}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t("מי בנה את האפליקציה")}</Text>
              <View style={styles.creatorRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{CREATOR[0]}</Text>
                </View>
                <View style={styles.creatorInfo}>
                  <Text style={styles.creatorName}>{CREATOR}</Text>
                  <Text style={styles.creatorSub}>
                    {t("פיתוח ועיצוב · GitHub: ")}{GITHUB_USER}
                  </Text>
                </View>
              </View>
              <Text style={styles.body}>
                {t("האפליקציה נבנתה כדי לדעת בכל רגע כמה הרווחתי החודש, בלי גיליונות ובלי חישובים ידניים. היא בקוד פתוח וחינמית.")}
              </Text>
            </View>

            <View style={styles.card}>
              <LinkRow
                icon="logo-github"
                color={T.text}
                label={t("קוד המקור ב-GitHub")}
                onPress={() => open(REPO_URL)}
              />
              <View style={styles.rowDivider} />
              <LinkRow
                icon="bug-outline"
                color={T.orange}
                label={t("דיווח על באג או הצעה לשיפור")}
                onPress={() => open(ISSUES_URL)}
              />
              <View style={styles.rowDivider} />
              <LinkRow
                icon="cafe-outline"
                color="#C68A00"
                label={t("קנו לי קפה ☕")}
                onPress={() => open(COFFEE_URL)}
              />
            </View>

            <View style={[styles.card, styles.noteCard]}>
              <View style={styles.noteHeader}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={18}
                  color={T.green}
                />
                <Text style={styles.noteTitle}>{t("פרטיות")}</Text>
              </View>
              <Text style={styles.body}>
                {t("כל הנתונים נשמרים במכשיר שלך בלבד. אין חשבון, אין שרת ואין איסוף מידע.")}
              </Text>
            </View>

            <View style={[styles.card, styles.noteCard]}>
              <View style={styles.noteHeader}>
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color={T.orange}
                />
                <Text style={styles.noteTitle}>{t("הבהרה")}</Text>
              </View>
              <Text style={styles.body}>
                {t("החישובים באפליקציה הם הערכה בלבד ועשויים להיות שונים מהתלוש בפועל. הם אינם ייעוץ מס או ייעוץ משפטי. בכל שאלה כדאי לבדוק מול המעסיק, רואה חשבון או רשות המסים.")}
              </Text>
            </View>

            <Text style={styles.footer}>
              {t("נעשה באהבה בישראל · © ")}{new Date().getFullYear()} {CREATOR}
            </Text>
          </SheetScrollView>
        </View>
      )}
    </SwipeSheet>
  );
}

const LinkRow = ({ icon, color, label, onPress }) => (
  <TouchableOpacity style={styles.linkRow} onPress={onPress} activeOpacity={0.6}>
    <Ionicons name={icon} size={20} color={color} />
    <Text style={styles.linkLabel}>{label}</Text>
    <Ionicons name="open-outline" size={16} color={T.textMuted} />
  </TouchableOpacity>
);

const styles = themedStyles(() => StyleSheet.create({
  wrapper: { flex: 1 },
  // The whole header (handle, icon, name, version) drags the sheet down.
  top: { alignItems: "center", paddingTop: 8 },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: T.border,
  },
  closeBtn: { position: "absolute", left: 14, top: 8, padding: 4 },
  scroll: { paddingHorizontal: 16, paddingBottom: 48 },
  hero: { alignItems: "center", paddingTop: 8, paddingBottom: 16 },
  icon: { width: 72, height: 72, borderRadius: 18, marginBottom: 10 },
  appName: { fontSize: 24, fontWeight: "800", color: T.text },
  tagline: { fontSize: 14, color: T.textSecondary, marginTop: 4 },
  versionPill: {
    marginTop: 10,
    backgroundColor: T.accentLight,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  versionText: { fontSize: 12, fontWeight: "700", color: T.accentDark },
  memorial: {
    alignItems: "center",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: T.border,
    paddingVertical: 14,
    marginBottom: 16,
    gap: 6,
  },
  memorialText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
    color: T.text,
    textAlign: "center",
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 16,
    marginBottom: 12,
    ...T.shadows.sm,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: T.text,
    textAlign: "right",
    marginBottom: 10,
  },
  featureRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    marginBottom: 8,
  },
  featureIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: T.accentLight,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },
  featureText: { flex: 1, fontSize: 14, color: T.text, textAlign: "right" },
  creatorRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    marginBottom: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.accent,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 12,
  },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  creatorInfo: { flex: 1 },
  creatorName: {
    fontSize: 16,
    fontWeight: "700",
    color: T.text,
    textAlign: "right",
  },
  creatorSub: {
    fontSize: 13,
    color: T.textSecondary,
    textAlign: "right",
    marginTop: 2,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: T.textSecondary,
    textAlign: "right",
  },
  linkRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    paddingVertical: 10,
    gap: 12,
  },
  linkLabel: { flex: 1, fontSize: 15, color: T.text, textAlign: "right" },
  rowDivider: { height: 1, backgroundColor: T.divider },
  noteCard: { paddingVertical: 14 },
  noteHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  noteTitle: { fontSize: 14, fontWeight: "700", color: T.text },
  footer: {
    textAlign: "center",
    fontSize: 12,
    color: T.textMuted,
    marginTop: 8,
  },
}));
