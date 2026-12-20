import { useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path, Rect } from "react-native-svg";
import { useData, useStore, api, Icon, AnimatedView, BottomSheet, SwipeRow } from "salaryapp";
import _ from "lodash";
import dayjs from "dayjs";
import Donut from "./Donut";

const C = { bg: "#EEF2EF", ink: "#0A1F17", forest: "#0F3D2E", deep: "#072219", mint: "#A7F0CB", muted: "#6B7F76", coral: "#FF7A59", white: "#FFFFFF" };
const KINDS = {
  food: { name: "אוכל", icon: "restaurant", color: "#FF7A59" },
  car: { name: "רכב", icon: "car", color: "#5B8DEF" },
  home: { name: "בית", icon: "home", color: "#0F3D2E" },
  fun: { name: "בילוי", icon: "ticket", color: "#C77DFF" },
};
const SEED = [
  { id: 1, day: 0, kind: "food", where: "סופר שכונתי", amount: 186 },
  { id: 2, day: 0, kind: "car", where: "תחנת דלק", amount: 240 },
  { id: 3, day: 1, kind: "fun", where: "קולנוע", amount: 92 },
  { id: 4, day: 1, kind: "food", where: "בית קפה", amount: 38 },
  { id: 5, day: 2, kind: "home", where: "חשמל", amount: 410 },
  { id: 6, day: 3, kind: "food", where: "מסעדה", amount: 164 },
];

// The card's background: soft contour lines, like a topographic map.
function Contours() {
  return (
    <Svg width="100%" height="100%" style={{ position: "absolute" }} viewBox="0 0 340 214" preserveAspectRatio="none">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Path key={i} d={`M-10 ${150 - i * 22} C 80 ${90 - i * 18}, 170 ${210 - i * 26}, 350 ${120 - i * 20}`} stroke={C.mint} strokeOpacity={0.12} strokeWidth={1.5} fill="none" />
      ))}
    </Svg>
  );
}

export default function App() {
  const data = useData();
  const [items, setItems] = useStore("walletItems", SEED);
  const [pots, setPots] = useStore("pots", [
    { id: "trip", name: "טיול באביב", icon: "airplane", has: 3200, goal: 6000 },
    { id: "safe", name: "כרית ביטחון", icon: "shield-checkmark", has: 8400, goal: 15000 },
    { id: "gift", name: "מתנות לחגים", icon: "gift", has: 450, goal: 1200 },
  ]);
  const [open, setOpen] = useState(null);
  const net = Math.round(data.month.net || 0);
  const spent = _.sumBy(items, "amount");
  const byKind = Object.keys(KINDS).map((k) => ({ key: k, color: KINDS[k].color, value: _.sumBy(items.filter((i) => i.kind === k), "amount") })).filter((p) => p.value);
  const days = _.groupBy(_.sortBy(items, "day"), "day");

  const topUp = (id) => {
    setPots(pots.map((p) => (p.id === id ? { ...p, has: p.has + 100 } : p)));
    api.haptic("success");
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: 58, paddingBottom: 40, gap: 22 }}>
        <View style={{ paddingHorizontal: 20 }}>
          <LinearGradient colors={[C.forest, C.deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={{ aspectRatio: 1.586, borderRadius: 24, padding: 22, justifyContent: "space-between", overflow: "hidden" }}>
            <Contours />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: C.mint, fontSize: 15, fontWeight: "700" }}>נשאר לחודש</Text>
              <Svg width={42} height={32}><Rect x={1} y={1} width={40} height={30} rx={7} fill="#D9C27A" /><Path d="M1 11 H14 M1 21 H14 M28 11 H41 M28 21 H41 M14 1 V31 M28 1 V31" stroke="#B49A4C" strokeWidth={1.4} /></Svg>
            </View>
            <View>
              <Text style={{ color: C.white, fontSize: 44, fontWeight: "800", letterSpacing: -1, fontVariant: ["tabular-nums"] }}>₪{(net - spent).toLocaleString()}</Text>
              <Text style={{ color: "rgba(255,255,255,0.65)", fontSize: 14 }}>הוצאתי ₪{spent.toLocaleString()} מתוך ₪{net.toLocaleString()}</Text>
            </View>
          </LinearGradient>
        </View>

        <View style={{ gap: 12 }}>
          <Text style={{ color: C.ink, fontSize: 20, fontWeight: "800", paddingHorizontal: 20 }}>קופות</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
            {pots.map((p) => (
              <View key={p.id} style={{ width: 168, backgroundColor: C.white, borderRadius: 22, padding: 16, gap: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.mint, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={p.icon} size={20} color={C.forest} />
                  </View>
                  <Pressable onPress={() => topUp(p.id)} hitSlop={8} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: C.bg }}>
                    <Text style={{ color: C.forest, fontWeight: "800" }}>+₪100</Text>
                  </Pressable>
                </View>
                <Text style={{ color: C.ink, fontSize: 15, fontWeight: "700" }}>{p.name}</Text>
                <Text style={{ color: C.ink, fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] }}>₪{p.has.toLocaleString()}</Text>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: C.bg, overflow: "hidden" }}>
                  <AnimatedView layout style={{ height: 6, width: Math.min(100, (p.has / p.goal) * 100) + "%", backgroundColor: C.forest, borderRadius: 3 }} />
                </View>
                <Text style={{ color: C.muted, fontSize: 12 }}>יעד ₪{p.goal.toLocaleString()}</Text>
              </View>
            ))}
          </ScrollView>
        </View>

        <View style={{ marginHorizontal: 20, backgroundColor: C.white, borderRadius: 26, padding: 18, flexDirection: "row", alignItems: "center", gap: 18 }}>
          <View style={{ alignItems: "center", justifyContent: "center" }}>
            <Donut parts={byKind} size={132} width={18} />
            <View style={{ position: "absolute", alignItems: "center" }}>
              <Text style={{ color: C.muted, fontSize: 12 }}>הוצאות</Text>
              <Text style={{ color: C.ink, fontSize: 20, fontWeight: "800" }}>₪{spent.toLocaleString()}</Text>
            </View>
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            {byKind.map((p) => (
              <View key={p.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
                <Text style={{ color: C.ink, flex: 1 }}>{KINDS[p.key].name}</Text>
                <Text style={{ color: C.muted, fontVariant: ["tabular-nums"] }}>{Math.round((p.value / spent) * 100)}%</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 20, gap: 8 }}>
          <Text style={{ color: C.ink, fontSize: 20, fontWeight: "800" }}>תנועות</Text>
          {Object.keys(days).map((d) => (
            <View key={d} style={{ gap: 2 }}>
              <Text style={{ color: C.muted, fontSize: 13, marginTop: 8, marginBottom: 4 }}>{d === "0" ? "היום" : d === "1" ? "אתמול" : "יום " + ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"][dayjs().subtract(Number(d), "day").day()]}</Text>
              <View style={{ backgroundColor: C.white, borderRadius: 20, overflow: "hidden" }}>
                {days[d].map((t, i) => (
                  <SwipeRow key={t.id} actions={[{ key: "delete", label: "מחיקה", icon: "trash", color: "#FF3B30" }]} onAction={() => { setItems(items.filter((x) => x.id !== t.id)); api.haptic("warning"); }}>
                  <Pressable onPress={() => setOpen(t)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: C.white, borderTopWidth: i ? 1 : 0, borderColor: C.bg }}>
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: KINDS[t.kind].color + "22", alignItems: "center", justifyContent: "center" }}>
                      <Icon name={KINDS[t.kind].icon} size={18} color={KINDS[t.kind].color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.ink, fontSize: 16, fontWeight: "600" }}>{t.where}</Text>
                      <Text style={{ color: C.muted, fontSize: 13 }}>{KINDS[t.kind].name}</Text>
                    </View>
                    <Text style={{ color: C.ink, fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] }}>−₪{t.amount}</Text>
                  </Pressable>
                  </SwipeRow>
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <BottomSheet visible={!!open} onClose={() => setOpen(null)} backgroundColor={C.white}>
          {open ? (
            <View style={{ alignItems: "center", gap: 8 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: KINDS[open.kind].color, alignItems: "center", justifyContent: "center" }}>
                <Icon name={KINDS[open.kind].icon} size={30} color="#fff" />
              </View>
              <Text style={{ color: C.ink, fontSize: 20, fontWeight: "700" }}>{open.where}</Text>
              <Text style={{ color: C.ink, fontSize: 40, fontWeight: "800" }}>₪{open.amount}</Text>
              <Text style={{ color: C.muted }}>{Math.round((open.amount / Math.max(net, 1)) * 1000) / 10}% מהנטו של החודש</Text>
              <Pressable onPress={() => { setItems(items.filter((x) => x.id !== open.id)); setOpen(null); api.haptic("warning"); }}
                style={{ marginTop: 8, flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, backgroundColor: C.bg }}>
                <Icon name="trash-outline" size={18} color={C.coral} />
                <Text style={{ color: C.coral, fontWeight: "700" }}>מחיקת התנועה</Text>
              </Pressable>
            </View>
          ) : null}
      </BottomSheet>
    </View>
  );
}
