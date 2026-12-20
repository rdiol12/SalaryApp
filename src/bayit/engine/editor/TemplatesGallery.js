/**
 * The templates gallery (templates.js): ready pages and blocks, one tap to add.
 */
import React from "react";
import { Modal, View, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { TEMPLATES } from "../templates.js";

export default function TemplatesGallery({ visible, onClose, onPick, canAddBlocks, pageTitle }) {
  const group = (kind, title, hint) => (
    <>
      <Text style={styles.groupTitle}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {TEMPLATES.filter((tp) => tp.kind === kind).map((tp) => {
        const disabled = kind === "block" && !canAddBlocks;
        return (
          <View key={tp.id} style={[styles.card, disabled && { opacity: 0.5 }]}>
            <View style={styles.iconBox}>
              <Ionicons name={tp.icon} size={22} color={T.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title}>{tp.title}</Text>
              <Text style={styles.desc}>{tp.description}</Text>
            </View>
            <TouchableOpacity
              style={styles.add}
              disabled={disabled}
              onPress={() => onPick(tp)}
              accessibilityLabel={t("הוספת {0}", tp.title)}
            >
              <Text style={styles.addText}>{t("הוספה")}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel={t("סגירה")}>
            <Text style={styles.done}>{t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("גלריית תבניות")}</Text>
          <View style={{ width: 50 }} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 10 }}>
          {group("page", t("מסכים מוכנים"), t("נוספים כלשונית חדשה. אפשר לשנות בהם הכל."))}
          {group(
            "block",
            t("רכיבים מוכנים"),
            canAddBlocks
              ? t("נוספים בסוף המסך \"{0}\".", pageTitle || "")
              : t("כדי להוסיף רכיב, בחרו קודם מסך שהוספתם (או הוסיפו מסך חדש)."),
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  sheet: { flex: 1, backgroundColor: T.bg, paddingTop: 12 },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 17, fontWeight: "800", color: T.text },
  done: { fontSize: 16, fontWeight: "700", color: T.accent },
  groupTitle: { fontSize: 13, fontWeight: "700", color: T.textSecondary, textAlign: "right", marginTop: 10 },
  hint: { fontSize: 12, color: T.textSecondary, textAlign: "right" },
  card: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
    backgroundColor: T.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
  },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: T.accentLight, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "700", color: T.text, textAlign: "right" },
  desc: { fontSize: 12, color: T.textSecondary, textAlign: "right", lineHeight: 17 },
  add: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: T.accent },
  addText: { color: "#fff", fontWeight: "700", fontSize: 14 },
}));
