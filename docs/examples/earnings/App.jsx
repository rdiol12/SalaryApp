import { useEffect, useState } from "react";
import { View, Text, Pressable, TextInput, Modal } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useStore, api, Icon, ProgressRing, AnimatedView } from "salaryapp";
import dayjs from "dayjs";

export default function App() {
  const [rate, setRate] = useStore("rate", 52);
  const [startedAt, setStartedAt] = useStore("startedAt", null);
  const [history, setHistory] = useStore("sessions", [
    { at: "2026-12-17", seconds: 30600, earned: 442 },
    { at: "2026-12-18", seconds: 27000, earned: 390 },
  ]);
  const [now, setNow] = useState(Date.now());
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  const seconds = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const earned = (seconds / 3600) * rate;
  const clock = dayjs().startOf("day").add(seconds, "second").format("HH:mm:ss");

  const toggle = () => {
    if (startedAt) {
      api.notify("סיימת", `הרווחת ₪${earned.toFixed(2)} ב-${clock}`);
      setHistory([...history, { at: dayjs().format("YYYY-MM-DD"), seconds, earned: Math.round(earned) }].slice(-5));
      setStartedAt(null);
    } else {
      setStartedAt(Date.now());
      setNow(Date.now());
    }
    api.haptic("medium");
  };

  return (
    <LinearGradient colors={["#0B1220", "#1B2A4A"]} style={{ flex: 1, padding: 24, paddingTop: 60, gap: 20 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: "#fff", fontSize: 24, fontWeight: "800" }}>כמה הרווחתי עכשיו</Text>
        <Pressable onPress={() => setSettings(true)} hitSlop={10}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}>
          <Icon name="settings-outline" size={22} color="#fff" />
        </Pressable>
      </View>

      <View style={{ alignItems: "center", marginTop: 8 }}>
        {/* The ring fills once every hour. */}
        <ProgressRing value={(seconds % 3600) / 3600 || (startedAt ? 0.01 : 0)} size={250} strokeWidth={16} color="#5AC8FA" track="rgba(255,255,255,0.08)">
          <Text style={{ color: "#8EA0BF", fontSize: 15 }}>{startedAt ? "במשמרת" : "לא במשמרת"}</Text>
          <Text style={{ color: "#fff", fontSize: 48, fontWeight: "800" }}>₪{earned.toFixed(2)}</Text>
          <Text style={{ color: "#5AC8FA", fontSize: 22, fontWeight: "600" }}>{clock}</Text>
        </ProgressRing>
      </View>

      <Pressable onPress={toggle} style={{ alignSelf: "center" }}>
        <LinearGradient colors={startedAt ? ["#FF453A", "#C81E1E"] : ["#30D158", "#0E9F6E"]}
          style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: 40, height: 64, borderRadius: 32 }}>
          <Icon name={startedAt ? "stop" : "play"} size={24} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>{startedAt ? "עצירה" : "התחלה"}</Text>
        </LinearGradient>
      </Pressable>

      <View style={{ gap: 8 }}>
        <Text style={{ color: "#8EA0BF", fontSize: 15 }}>פעמים קודמות</Text>
        {history.slice().reverse().map((h, i) => (
          <AnimatedView key={h.at + i} entering="up"
            style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 16, padding: 14 }}>
            <Icon name="time-outline" size={20} color="#5AC8FA" />
            <Text style={{ color: "#fff", flex: 1 }}>{dayjs(h.at).format("DD/MM")} · {(h.seconds / 3600).toFixed(1)} שעות</Text>
            <Text style={{ color: "#30D158", fontWeight: "800", fontSize: 17 }}>₪{h.earned}</Text>
          </AnimatedView>
        ))}
      </View>

      <Modal visible={settings} transparent animationType="fade" onRequestClose={() => setSettings(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 32 }}>
          <View style={{ backgroundColor: "#1B2A4A", borderRadius: 24, padding: 22, gap: 14 }}>
            <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800" }}>שכר לשעה</Text>
            <TextInput value={String(rate)} onChangeText={(v) => setRate(Number(v) || 0)} keyboardType="numeric"
              style={{ color: "#fff", fontSize: 32, fontWeight: "800", textAlign: "center", backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 16, padding: 12 }} />
            <Pressable onPress={() => setSettings(false)} style={{ backgroundColor: "#5AC8FA", borderRadius: 14, padding: 14, alignItems: "center" }}>
              <Text style={{ color: "#0B1220", fontSize: 17, fontWeight: "800" }}>סגירה</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}
