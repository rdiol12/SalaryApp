import { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, Modal, TextInput } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, useStore, api, Icon, AnimatedView } from "salaryapp";
import dayjs from "dayjs";
import Dial from "./Dial";

// Night palette: a sodium street light on a dark sky.
const C = { bg: "#0E1433", sky: "#17204A", card: "#1C2655", line: "#2A3570", moon: "#E8ECFF", dim: "#8D96C7", amber: "#FFB547", amberDeep: "#FF8A3D", mint: "#6EE7B7" };
const hourOf = (ms) => { const d = dayjs(ms); return d.hour() + d.minute() / 60 + d.second() / 3600; };
const fmt = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
const WEEK = [7.5, 8, 0, 9.25, 8.5, 6, 0];

export default function App() {
  const data = useData();
  const [rate, setRate] = useStore("rate", 54);
  const [plan, setPlan] = useStore("planHours", 8);
  const [startedAt, setStartedAt] = useStore("shiftStart", Date.now() - (5 * 3600 + 22 * 60) * 1000);
  const [breaks, setBreaks] = useStore("breaks", [{ at: Date.now() - 2.2 * 3600e3, min: 20 }]);
  const [now, setNow] = useState(Date.now());
  const [sheet, setSheet] = useState(false);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const breakSec = breaks.reduce((a, b) => a + b.min * 60, 0);
  const worked = startedAt ? Math.max(0, (now - startedAt) / 1000 - breakSec) : 0;
  const hours = worked / 3600;
  // Over 8 hours, Israeli overtime: 125% for two hours, then 150%.
  const pay = Math.min(hours, 8) * rate + Math.min(Math.max(hours - 8, 0), 2) * rate * 1.25 + Math.max(hours - 10, 0) * rate * 1.5;
  const left = Math.max(0, plan * 3600 - worked);
  const startH = startedAt ? hourOf(startedAt) : null;

  const toggle = () => {
    api.haptic(startedAt ? "success" : "medium");
    if (startedAt) { api.notify("המשמרת נגמרה", `${fmt(worked)} שעות, ₪${Math.round(pay)}`); setStartedAt(null); setBreaks([]); }
    else setStartedAt(Date.now());
  };

  return (
    <LinearGradient colors={[C.bg, C.sky]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: 58, paddingHorizontal: 20, paddingBottom: 40, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View>
            <Text style={{ color: C.dim, fontSize: 14 }}>{data.job?.name || "העבודה שלי"}, {dayjs(now).format("DD/MM")}</Text>
            <Text style={{ color: C.moon, fontSize: 26, fontWeight: "800" }}>{startedAt ? "במשמרת" : "בבית"}</Text>
          </View>
          <Pressable onPress={() => setSheet(true)} hitSlop={10} style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" }}>
            <Icon name="options-outline" size={20} color={C.moon} />
          </Pressable>
        </View>

        <View style={{ alignItems: "center" }}>
          <Dial size={310} start={startH} now={hourOf(now)} planned={startH != null ? (startH + plan) % 24 : null}
            colors={{ bg: C.bg, track: C.card, planned: C.line, arc: C.amber, glow: C.amber, tick: "#3B4785", label: C.dim, needle: C.moon }} />
          <View style={{ position: "absolute", top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: C.amber, fontSize: 52, fontWeight: "800", fontVariant: ["tabular-nums"] }}>₪{Math.round(pay)}</Text>
            <Text style={{ color: C.moon, fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{fmt(worked)}</Text>
            <Text style={{ color: C.dim, fontSize: 13, marginTop: 4 }}>{startedAt ? (left ? `עוד ${fmt(left)} לסיום` : "שעות נוספות") : "לחצו כדי להתחיל"}</Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={toggle} style={{ flex: 1 }}>
            <LinearGradient colors={startedAt ? [C.amber, C.amberDeep] : [C.mint, "#34D399"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={{ height: 60, borderRadius: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
              <Icon name={startedAt ? "moon" : "sunny"} size={22} color={C.bg} />
              <Text style={{ color: C.bg, fontSize: 19, fontWeight: "800" }}>{startedAt ? "סיום משמרת" : "כניסה למשמרת"}</Text>
            </LinearGradient>
          </Pressable>
          {startedAt ? (
            <Pressable onPress={() => { setBreaks([...breaks, { at: Date.now(), min: 15 }]); api.haptic("light"); }}
              style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: C.card, alignItems: "center", justifyContent: "center" }}>
              <Icon name="cafe" size={24} color={C.amber} />
            </Pressable>
          ) : null}
        </View>

        <View style={{ backgroundColor: C.card, borderRadius: 24, padding: 18, gap: 14 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text style={{ color: C.moon, fontSize: 17, fontWeight: "700" }}>השבוע</Text>
            <Text style={{ color: C.dim }}>{(WEEK.reduce((a, b) => a + b, 0) + hours).toFixed(1)} שעות</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", height: 110 }}>
            {["א", "ב", "ג", "ד", "ה", "ו", "ש"].map((d, i) => {
              const h = i === dayjs(now).day() ? hours : WEEK[i];
              const today = i === dayjs(now).day();
              return (
                <View key={d} style={{ alignItems: "center", gap: 6, flex: 1 }}>
                  <View style={{ width: 14, height: Math.max(6, (h / 10) * 80), borderRadius: 7, backgroundColor: today ? C.amber : h ? "#4A57A0" : C.line }} />
                  <Text style={{ color: today ? C.amber : C.dim, fontWeight: today ? "800" : "500" }}>{d}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {startedAt ? (
          <View style={{ gap: 0 }}>
            <Text style={{ color: C.moon, fontSize: 17, fontWeight: "700", marginBottom: 10 }}>היום</Text>
            {[{ at: startedAt, icon: "log-in-outline", text: "כניסה" }, ...breaks.map((b) => ({ at: b.at, icon: "cafe-outline", text: `הפסקה, ${b.min} דקות` }))]
              .sort((a, b) => a.at - b.at)
              .map((e, i, all) => (
                <AnimatedView key={e.at} entering="up" style={{ flexDirection: "row", gap: 12, minHeight: 54 }}>
                  <View style={{ alignItems: "center", width: 28 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.card, alignItems: "center", justifyContent: "center" }}>
                      <Icon name={e.icon} size={15} color={C.amber} />
                    </View>
                    {i < all.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: C.line }} /> : null}
                  </View>
                  <Text style={{ color: C.moon, fontSize: 16, flex: 1, paddingTop: 4 }}>{e.text}</Text>
                  <Text style={{ color: C.dim, paddingTop: 4, fontVariant: ["tabular-nums"] }}>{dayjs(e.at).format("HH:mm")}</Text>
                </AnimatedView>
              ))}
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(5,8,25,0.6)" }} onPress={() => setSheet(false)} />
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 22, paddingBottom: 40, gap: 16 }}>
          <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: C.line }} />
          {[["שכר לשעה", rate, setRate, "₪"], ["משמרת רגילה", plan, setPlan, "שעות"]].map(([label, v, set, unit]) => (
            <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Text style={{ color: C.moon, fontSize: 17, flex: 1 }}>{label}</Text>
              <Pressable onPress={() => set(Math.max(1, v - 1))} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }}><Icon name="remove" size={20} color={C.moon} /></Pressable>
              <Text style={{ color: C.amber, fontSize: 22, fontWeight: "800", minWidth: 64, textAlign: "center" }}>{v} {unit}</Text>
              <Pressable onPress={() => set(v + 1)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }}><Icon name="add" size={20} color={C.moon} /></Pressable>
            </View>
          ))}
        </View>
      </Modal>
    </LinearGradient>
  );
}
