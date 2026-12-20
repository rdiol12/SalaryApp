/**
 * Basic blocks users place on their own pages. Each lists `fields`, which
 * the block settings form in the layout editor is built from, and
 * `create()`, the block a new one starts as.
 *
 * Field types: text, number, boolean, select (options), data (a live value
 * from DATA_FIELDS, stored as "=path"), format, color, icon, action.
 */
import React from "react";
import { View, ScrollView, TouchableOpacity, Platform } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { registerBlock } from "../registry.js";
import { darkTheme as T, flip } from "../../../shared/theme.js";
import { formatValue, dataFieldLabel } from "../fields.js";
import { t } from "../../../shared/i18n";

/** "נטו החודש" for a plain live value, "נוסחה" for a formula. */
const valueLabel = (v) => {
  const path = String(v || "").slice(1);
  const label = dataFieldLabel(path);
  return label === path ? t("נוסחה") : label;
};

const colorOf = (name) => (name && T[name]) || T.accent;

// A card's background: a color name (or a formula giving one, such as
// =if(goal.remaining > 0, "red", "green")) tints it with that color's light shade.
const BG_COLORS = ["accent", "green", "red", "orange", "purple"];
const bgOf = (name) => (BG_COLORS.includes(name) ? T[`${name}Light`] : null);

const cardStyle = (bg) => ({
  backgroundColor: bgOf(bg) || T.cardBg,
  borderRadius: T.radiusMd,
  borderWidth: 1,
  borderColor: bgOf(bg) ? T[bg] : T.border,
  padding: 16,
});

// ---------- Containers ----------

/** False inside an app with no tab bar: its full-size React screen can use the whole height. */
export const TabBarContext = React.createContext(true);

function ScrollBlock({ children, block }) {
  const insets = useSafeAreaInsets();
  const hasTabBar = React.useContext(TabBarContext);
  // Room for the floating tab bar, like the built-in screens.
  const bottomPad = (Platform.OS === "ios" ? insets.bottom || 20 : 20) + 68;
  // A page that is one full-size React screen: it scrolls itself.
  const shown = (block?.children || []).filter((c) => !c.hidden);
  if (shown.length === 1 && shown[0].type === "react" && !(Number(shown[0].props?.height) > 0)) {
    return <View style={{ flex: 1, backgroundColor: T.bg, paddingBottom: hasTabBar ? bottomPad - 20 : 0 }}>{children}</View>;
  }
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: T.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: bottomPad, flexGrow: 1 }}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

function CardBlock({ title, bg, children }) {
  return (
    <View style={[cardStyle(bg), { gap: 10 }]}>
      {title ? (
        <Text style={flip({ color: T.textSecondary, fontSize: 13, fontWeight: "700", textAlign: "right" })}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

// ---------- Basic ----------

function StatCardBlock({ label, value, format = "number", icon, color, bg }) {
  const c = colorOf(color);
  return (
    <View style={[cardStyle(bg), flip({ alignItems: "flex-end", gap: 6 })]}>
      <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 6 })}>
        {icon ? <Ionicons name={icon} size={16} color={c} /> : null}
        <Text style={{ color: T.textSecondary, fontSize: 13, fontWeight: "600" }}>{label}</Text>
      </View>
      <Text style={{ color: c === T.text ? T.text : c, fontSize: 26, fontWeight: "800" }}>
        {formatValue(value, format)}
      </Text>
    </View>
  );
}

function ProgressBlock({ label, value, max, color }) {
  const v = Number(value) || 0;
  const m = Number(max) || 0;
  const ratio = m > 0 ? Math.min(Math.max(v / m, 0), 1) : 0;
  const done = m > 0 && v >= m;
  const c = done ? T.green : colorOf(color);
  return (
    <View style={{ gap: 8 }}>
      <View style={flip({ flexDirection: "row-reverse", justifyContent: "space-between" })}>
        <Text style={{ color: T.text, fontSize: 14, fontWeight: "600" }}>{label}</Text>
        <Text style={{ color: c, fontSize: 14, fontWeight: "700" }}>{Math.round(ratio * 100)}%</Text>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: T.tintStrong, overflow: "hidden" }}>
        <View style={{ width: `${ratio * 100}%`, height: "100%", borderRadius: 5, backgroundColor: c }} />
      </View>
    </View>
  );
}

function ButtonBlock({ label, icon, color, onPress }) {
  const c = colorOf(color);
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.7}
      style={flip({
        flexDirection: "row-reverse",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingVertical: 14,
        borderRadius: T.radiusMd,
        backgroundColor: c,
        opacity: onPress ? 1 : 0.6,
      })}
    >
      {icon ? <Ionicons name={icon} size={18} color="#fff" /> : null}
      <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{label}</Text>
    </TouchableOpacity>
  );
}

function DividerBlock() {
  return <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />;
}

// ---------- Registration ----------

let counter = 0;
/** A new block id; unique on this phone. */
export const newBlockId = () => `b${Date.now().toString(36)}${(counter++).toString(36)}`;

registerBlock("scroll", {
  component: ScrollBlock,
  container: true,
  group: "layout",
  label: "מסך גלילה",
  hiddenFromPalette: true,
});

registerBlock("card", {
  component: CardBlock,
  container: true,
  group: "layout",
  label: "כרטיס",
  fields: [
    { key: "title", label: "כותרת", type: "text" },
    { key: "bg", label: "רקע", type: "color", background: true },
  ],
  create: () => ({ id: newBlockId(), type: "card", props: { title: t("כרטיס חדש") }, children: [] }),
});

registerBlock("statCard", {
  component: StatCardBlock,
  group: "basic",
  label: "מספר",
  describe: (b) => `${b.props?.label || t("מספר")} · ${valueLabel(b.props?.value)}`,
  fields: [
    { key: "label", label: "כותרת", type: "text" },
    { key: "value", label: "ערך", type: "data" },
    { key: "format", label: "תצוגה", type: "format" },
    { key: "icon", label: "סמל", type: "icon" },
    { key: "color", label: "צבע", type: "color" },
    { key: "bg", label: "רקע", type: "color", background: true },
    {
      key: "onWidget",
      label: "להציג בווידג'ט",
      type: "boolean",
      hint: "הכותרת והמספר יופיעו בווידג'ט של מסך הבית, במקום נטו החודש. אם כמה כרטיסים מסומנים, מוצג הראשון.",
    },
  ],
  create: () => ({
    id: newBlockId(),
    type: "statCard",
    props: { label: t("נטו החודש"), value: "=month.net", format: "currency", icon: "cash-outline", color: "accent" },
  }),
});

registerBlock("progress", {
  component: ProgressBlock,
  group: "basic",
  label: "פס התקדמות",
  fields: [
    { key: "label", label: "כותרת", type: "text" },
    { key: "value", label: "ערך", type: "data" },
    { key: "max", label: "מתוך", type: "data" },
    { key: "color", label: "צבע", type: "color" },
  ],
  create: () => ({
    id: newBlockId(),
    type: "progress",
    props: { label: t("התקדמות ליעד"), value: "=month.net", max: "=goal.target", color: "accent" },
  }),
});

registerBlock("button", {
  component: ButtonBlock,
  group: "basic",
  label: "כפתור",
  describe: (b) => t("כפתור · {0}", b.props?.label || ""),
  fields: [
    { key: "label", label: "טקסט", type: "text" },
    { key: "@onPress", label: "מה קורה בלחיצה", type: "action" },
    { key: "icon", label: "סמל", type: "icon" },
    { key: "color", label: "צבע", type: "color" },
  ],
  create: () => ({
    id: newBlockId(),
    type: "button",
    props: { label: t("הוסף משמרת"), icon: "add-circle-outline", color: "accent" },
    onPress: { action: "openAddShift" },
  }),
});

registerBlock("divider", {
  component: DividerBlock,
  group: "basic",
  label: "קו מפריד",
  create: () => ({ id: newBlockId(), type: "divider" }),
});
