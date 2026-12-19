/**
 * The layout editor ("עריכת המסכים", from the side menu): reorder and hide
 * the tabs, and the blocks and cards of each page. Every change is saved
 * at once, and the screen behind the sheet redraws with it.
 */
import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { darkTheme as T, themedStyles } from "../constants/theme.js";
import { getBlockDef } from "./registry.js";
import { DEFAULT_LAYOUT } from "./layout.js";
import { allSectionsInOrder } from "./sections.js";
import {
  moveTab,
  moveBlock,
  setBlockHidden,
  moveSection,
  setSectionHidden,
  resetPage,
} from "./edit.js";

const ArrowButtons = ({ onUp, onDown, canUp, canDown }) => (
  <View style={styles.arrows}>
    <TouchableOpacity
      onPress={onUp}
      disabled={!canUp}
      hitSlop={6}
      accessibilityLabel="הזז למעלה"
      style={[styles.arrowBtn, !canUp && styles.disabled]}
    >
      <Ionicons name="chevron-up" size={18} color={T.accent} />
    </TouchableOpacity>
    <TouchableOpacity
      onPress={onDown}
      disabled={!canDown}
      hitSlop={6}
      accessibilityLabel="הזז למטה"
      style={[styles.arrowBtn, !canDown && styles.disabled]}
    >
      <Ionicons name="chevron-down" size={18} color={T.accent} />
    </TouchableOpacity>
  </View>
);

const EditRow = ({ label, icon, shown, onToggle, canHide = true, arrows, nested, last }) => (
  <View style={[styles.row, nested && styles.nestedRow, !last && styles.rowBorder]}>
    {icon ? <Ionicons name={icon} size={18} color={shown ? T.accent : T.textSecondary} /> : null}
    <Text style={[styles.rowLabel, !shown && styles.hiddenLabel]} numberOfLines={1}>
      {label}
    </Text>
    {arrows}
    {onToggle ? (
      <Switch
        value={shown}
        onValueChange={onToggle}
        disabled={!canHide && shown}
        trackColor={{ true: T.accent }}
      />
    ) : null}
  </View>
);

/** The blocks the editor lists for a page: the root's children, or the root. */
const pageBlocks = (page) =>
  Array.isArray(page?.root?.children) && page.root.children.length
    ? page.root.children.map((b, i, all) => ({ block: b, index: i, count: all.length, movable: true }))
    : page?.root
      ? [{ block: page.root, index: 0, count: 1, movable: false }]
      : [];

export default function LayoutEditor({
  visible,
  onClose,
  layout,
  currentPageId,
  enabledModules = {},
  onChangeLayout,
  onToggleTab,
  onResetAll,
}) {
  const insets = useSafeAreaInsets();
  const [pageId, setPageId] = useState(currentPageId);
  useEffect(() => {
    if (visible) setPageId(layout.pages[currentPageId] ? currentPageId : layout.tabs[0]);
  }, [visible]);

  const page = layout.pages[pageId];
  const shownTabs = layout.tabs.filter((id) => enabledModules[id] !== false);

  const confirmReset = (title, message, onYes) =>
    Alert.alert(title, message, [
      { text: "ביטול", style: "cancel" },
      { text: "איפוס", style: "destructive", onPress: onYes },
    ]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingTop: 12 }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="סגירה">
            <Text style={styles.done}>סיום</Text>
          </TouchableOpacity>
          <Text style={styles.title}>עריכת המסכים</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
          <Text style={styles.groupTitle}>לשוניות</Text>
          <Text style={styles.hint}>הסדר בסרגל התחתון, מימין לשמאל.</Text>
          <View style={styles.card}>
            {layout.tabs.map((id, i) => {
              const p = layout.pages[id];
              const shown = enabledModules[id] !== false;
              return (
                <EditRow
                  key={id}
                  label={p.tabLabel || p.title || id}
                  icon={p.icon}
                  shown={shown}
                  canHide={shownTabs.length > 1}
                  onToggle={(v) => onToggleTab(id, v)}
                  last={i === layout.tabs.length - 1}
                  arrows={
                    <ArrowButtons
                      canUp={i > 0}
                      canDown={i < layout.tabs.length - 1}
                      onUp={() => onChangeLayout(moveTab(layout, id, -1))}
                      onDown={() => onChangeLayout(moveTab(layout, id, 1))}
                    />
                  }
                />
              );
            })}
          </View>

          <Text style={styles.groupTitle}>מה מופיע בכל מסך</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {layout.tabs.map((id) => (
              <TouchableOpacity
                key={id}
                onPress={() => setPageId(id)}
                style={[styles.chip, id === pageId && styles.chipActive]}
              >
                <Text style={[styles.chipText, id === pageId && styles.chipTextActive]}>
                  {layout.pages[id].tabLabel || layout.pages[id].title || id}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {page ? (
            <View style={styles.card}>
              {pageBlocks(page).map(({ block, index, count, movable }, bi, list) => {
                const def = getBlockDef(block.type);
                const sectionIds = (def?.sections || []).map((s) => s.id);
                const order = allSectionsInOrder(sectionIds, block.props?.sections);
                const hiddenSections = new Set(block.props?.sections?.hidden || []);
                const lastBlock = bi === list.length - 1;
                return (
                  <View key={block.id || bi}>
                    <EditRow
                      label={def?.label || block.type}
                      shown={!block.hidden}
                      onToggle={movable ? (v) => onChangeLayout(setBlockHidden(layout, pageId, block.id, !v)) : null}
                      last={lastBlock && !order.length}
                      arrows={
                        movable ? (
                          <ArrowButtons
                            canUp={index > 0}
                            canDown={index < count - 1}
                            onUp={() => onChangeLayout(moveBlock(layout, pageId, block.id, -1))}
                            onDown={() => onChangeLayout(moveBlock(layout, pageId, block.id, 1))}
                          />
                        ) : null
                      }
                    />
                    {order.map((sid, si) => {
                      const meta = def.sections.find((s) => s.id === sid);
                      return (
                        <EditRow
                          key={sid}
                          nested
                          label={meta?.label || sid}
                          shown={!hiddenSections.has(sid)}
                          onToggle={(v) =>
                            onChangeLayout(setSectionHidden(layout, pageId, block.id, sid, !v))
                          }
                          last={lastBlock && si === order.length - 1}
                          arrows={
                            <ArrowButtons
                              canUp={si > 0}
                              canDown={si < order.length - 1}
                              onUp={() => onChangeLayout(moveSection(layout, pageId, block.id, sectionIds, sid, -1))}
                              onDown={() => onChangeLayout(moveSection(layout, pageId, block.id, sectionIds, sid, 1))}
                            />
                          }
                        />
                      );
                    })}
                  </View>
                );
              })}
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() =>
              confirmReset("איפוס המסך", "להחזיר את המסך הזה למצב המקורי?", () =>
                onChangeLayout(resetPage(layout, DEFAULT_LAYOUT, pageId)),
              )
            }
          >
            <Text style={styles.resetText}>איפוס המסך הזה</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() =>
              confirmReset("איפוס הכל", "להחזיר את כל המסכים והלשוניות למצב המקורי?", onResetAll)
            }
          >
            <Text style={[styles.resetText, { color: T.red }]}>איפוס כל המסכים</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  sheet: { flex: 1, backgroundColor: T.bg },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  title: { fontSize: 17, fontWeight: "800", color: T.text },
  done: { fontSize: 16, fontWeight: "700", color: T.accent },
  groupTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: T.textSecondary,
    textAlign: "right",
    marginTop: 16,
    marginBottom: 6,
  },
  hint: { fontSize: 12, color: T.textSecondary, textAlign: "right", marginBottom: 8 },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  nestedRow: { paddingRight: 32, backgroundColor: T.bg },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  rowLabel: { flex: 1, fontSize: 15, color: T.text, textAlign: "right" },
  hiddenLabel: { color: T.textSecondary, textDecorationLine: "line-through" },
  arrows: { flexDirection: "row", gap: 4 },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.bg,
  },
  disabled: { opacity: 0.3 },
  chips: { flexDirection: "row-reverse", gap: 8, paddingBottom: 10 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.cardBg,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 14, color: T.text },
  chipTextActive: { color: "#fff", fontWeight: "700" },
  resetBtn: { marginTop: 16, alignItems: "center", paddingVertical: 12 },
  resetText: { fontSize: 15, fontWeight: "600", color: T.accent },
}));
