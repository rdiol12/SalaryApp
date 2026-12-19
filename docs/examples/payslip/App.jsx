import { useState } from "react";
import { View, Text, Pressable, ScrollView, Dimensions } from "react-native";
import Svg, { Polygon, Circle } from "react-native-svg";
import { useData, Icon, AnimatedView } from "salaryapp";
import Waterfall from "./Waterfall";

// A payslip on a sheet of paper, with a stamp-red accent for what was taken off.
const C = { desk: "#DDE3EA", paper: "#FFFFFF", ink: "#13233A", soft: "#5E6B7E", rule: "#E6EAF0", red: "#D7263D", green: "#1F8A5B" };
const W = Dimensions.get("window").width - 40;

// The split of what was deducted, as an estimate from gross and net.
const PARTS = [
  { key: "tax", short: "מס", name: "מס הכנסה", share: 0.46, icon: "business-outline", why: "מחושב לפי מדרגות המס, פחות נקודות הזיכוי שלכם. כל נקודה שווה בערך ₪242 בחודש." },
  { key: "bl", short: "ב\"ל", name: "ביטוח לאומי", share: 0.22, icon: "people-outline", why: "אחוז נמוך עד 60% מהשכר הממוצע, וגבוה יותר מעליו. מזכה בדמי אבטלה, לידה ומילואים." },
  { key: "health", short: "בריאות", name: "ביטוח בריאות", share: 0.14, icon: "medkit-outline", why: "עובר לקופת החולים שלכם, דרך ביטוח לאומי." },
  { key: "pension", short: "פנסיה", name: "פנסיה, חלק העובד", share: 0.18, icon: "trending-up-outline", why: "6% מהשכר. המעסיק מוסיף עוד 6.5% ופיצויים, שלא יורדים לכם מהנטו." },
];

function Edge({ flip }) {
  const teeth = Math.floor(W / 14);
  const pts = Array.from({ length: teeth * 2 + 1 }, (_, i) => `${(i * W) / (teeth * 2)},${i % 2 ? (flip ? 0 : 10) : flip ? 10 : 0}`).join(" ");
  return (
    <Svg width={W} height={10} style={{ marginTop: flip ? 0 : -1, marginBottom: flip ? -1 : 0 }}>
      <Polygon points={`0,${flip ? 10 : 0} ${pts} ${W},${flip ? 10 : 0}`} fill={C.paper} />
    </Svg>
  );
}

export default function App() {
  const data = useData();
  const [open, setOpen] = useState("tax");
  const gross = Math.round(data.month.gross || 0) || 7400;
  const net = Math.round(data.month.net || 0) || 6050;
  const off = Math.max(0, gross - net);
  const steps = PARTS.map((p) => ({ ...p, value: Math.round(off * p.share) }));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.desk }} contentContainerStyle={{ paddingTop: 60, paddingHorizontal: 20, paddingBottom: 40 }}>
      <Edge flip />
      <View style={{ backgroundColor: C.paper, paddingHorizontal: 20, paddingVertical: 18, gap: 16 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ gap: 2 }}>
            <Text style={{ color: C.ink, fontSize: 26, fontWeight: "900" }}>התלוש שלי</Text>
            <Text style={{ color: C.soft }}>{data.job?.name || "העבודה"}, {data.month.label || "החודש"}</Text>
          </View>
          <View style={{ borderWidth: 2, borderColor: C.red, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, transform: [{ rotate: "-8deg" }] }}>
            <Text style={{ color: C.red, fontWeight: "900", fontSize: 13 }}>הערכה</Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.soft, fontSize: 13 }}>ברוטו</Text>
            <Text style={{ color: C.ink, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] }}>₪{gross.toLocaleString()}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.soft, fontSize: 13 }}>ירד</Text>
            <Text style={{ color: C.red, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] }}>−₪{off.toLocaleString()}</Text>
          </View>
        </View>

        <Waterfall gross={gross} steps={steps} net={net} width={W - 40} ink={C.ink} red={C.red} green={C.green} />

        <View style={{ borderTopWidth: 1, borderColor: C.rule, borderStyle: "dashed" }} />

        {steps.map((s) => {
          const isOpen = open === s.key;
          return (
            <AnimatedView key={s.key} layout>
              <Pressable onPress={() => setOpen(isOpen ? null : s.key)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
                <Icon name={s.icon} size={20} color={isOpen ? C.red : C.soft} />
                <Text style={{ color: C.ink, fontSize: 16, flex: 1, fontWeight: isOpen ? "700" : "400" }}>{s.name}</Text>
                <Text style={{ color: C.ink, fontSize: 16, fontVariant: ["tabular-nums"] }}>−₪{s.value.toLocaleString()}</Text>
                <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={16} color={C.soft} />
              </Pressable>
              {isOpen ? (
                <AnimatedView entering="fade" style={{ backgroundColor: "#F6F8FB", borderRadius: 12, padding: 12, marginTop: 8 }}>
                  <Text style={{ color: C.soft, fontSize: 14, lineHeight: 21 }}>{s.why}</Text>
                </AnimatedView>
              ) : null}
            </AnimatedView>
          );
        })}

        <View style={{ borderTopWidth: 2, borderColor: C.ink, paddingTop: 14, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
          <Text style={{ color: C.ink, fontSize: 18, fontWeight: "800" }}>נטו לבנק</Text>
          <Text style={{ color: C.green, fontSize: 38, fontWeight: "900", fontVariant: ["tabular-nums"] }}>₪{net.toLocaleString()}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Svg width={18} height={18}><Circle cx={9} cy={9} r={8} fill={C.green} fillOpacity={0.15} /><Circle cx={9} cy={9} r={4} fill={C.green} /></Svg>
          <Text style={{ color: C.soft, fontSize: 13, flex: 1 }}>מכל ₪100 ברוטו נשארים לכם ₪{Math.round((net / gross) * 100)}</Text>
        </View>
      </View>
      <Edge />
    </ScrollView>
  );
}
