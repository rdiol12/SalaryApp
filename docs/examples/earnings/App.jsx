import { useEffect, useState } from "react";
import { View, Text, Pressable, TextInput } from "react-native";
import { useStore, api } from "salaryapp";
import dayjs from "dayjs";

export default function App() {
  const [rate, setRate] = useStore("rate", 52);
  const [startedAt, setStartedAt] = useStore("startedAt", null);
  const [now, setNow] = useState(Date.now());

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
      setStartedAt(null);
    } else {
      setStartedAt(Date.now());
      setNow(Date.now());
    }
    api.haptic("medium");
  };

  return (
    <View style={{ flex: 1, padding: 24, gap: 18, justifyContent: "center", backgroundColor: "#0B1220" }}>
      <Text style={{ color: "#8EA0BF", fontSize: 16, textAlign: "center" }}>כמה הרווחתי עכשיו</Text>
      <Text style={{ color: "#fff", fontSize: 64, fontWeight: "800", textAlign: "center" }}>₪{earned.toFixed(2)}</Text>
      <Text style={{ color: "#5AC8FA", fontSize: 28, fontWeight: "600", textAlign: "center" }}>{clock}</Text>
      <Pressable onPress={toggle} style={{ alignSelf: "center", width: 160, height: 160, borderRadius: 80, alignItems: "center", justifyContent: "center", backgroundColor: startedAt ? "#FF3B30" : "#34C759" }}>
        <Text style={{ color: "#fff", fontSize: 26, fontWeight: "800" }}>{startedAt ? "עצירה" : "התחלה"}</Text>
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
        <Text style={{ color: "#8EA0BF" }}>₪ לשעה</Text>
        <TextInput value={String(rate)} onChangeText={(v) => setRate(Number(v) || 0)} keyboardType="numeric"
          style={{ color: "#fff", fontSize: 18, borderBottomWidth: 1, borderColor: "#34445F", width: 70, textAlign: "center" }} />
      </View>
    </View>
  );
}
