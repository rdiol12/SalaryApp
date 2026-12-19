import { View, Text, ScrollView, TextInput } from "react-native";
import { useData, useStore } from "salaryapp";
import dayjs from "dayjs";
import Bar from "./Bar";

export default function App() {
  const data = useData();
  const [goal, setGoal] = useStore("goal", 20000);
  const [percent, setPercent] = useStore("percent", 15);
  const months = data.year.byMonth.slice(-6);
  const saved = Math.round(months.reduce((a, m) => a + (m.value * percent) / 100, 0));
  const perMonth = Math.max(1, Math.round((data.month.net * percent) / 100));
  const monthsLeft = Math.ceil(Math.max(goal - saved, 0) / perMonth);
  const when = dayjs().add(monthsLeft, "month").format("MM/YYYY");
  const top = Math.max(...months.map((m) => m.value), 1);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
      <Text style={{ fontSize: 28, fontWeight: "800", marginTop: 24 }}>🎯 חיסכון ליעד</Text>
      <View style={{ backgroundColor: "#5856D6", borderRadius: 20, padding: 20, gap: 8 }}>
        <Text style={{ color: "#D9D8FF" }}>נחסך עד עכשיו</Text>
        <Text style={{ color: "#fff", fontSize: 38, fontWeight: "800" }}>₪{saved.toLocaleString()}</Text>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.25)" }}>
          <View style={{ height: 10, borderRadius: 5, width: Math.min(100, (100 * saved) / goal) + "%", backgroundColor: "#fff" }} />
        </View>
        <Text style={{ color: "#D9D8FF" }}>{monthsLeft ? `עוד ${monthsLeft} חודשים, בערך ב-${when}` : "הגעת ליעד 🎉"}</Text>
      </View>
      <View style={{ backgroundColor: "#fff", borderRadius: 18, padding: 16, gap: 10 }}>
        <Text style={{ color: "#8E8E93" }}>{percent}% מהנטו בכל חודש</Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 120 }}>
          {months.map((m) => <Bar key={m.label} label={m.label} value={(m.value * percent) / 100} height={(100 * m.value) / top} />)}
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, backgroundColor: "#fff", borderRadius: 14, padding: 12 }}>
          <Text style={{ color: "#8E8E93", fontSize: 12 }}>יעד ₪</Text>
          <TextInput value={String(goal)} onChangeText={(v) => setGoal(Number(v) || 0)} keyboardType="numeric" style={{ fontSize: 20, fontWeight: "700" }} />
        </View>
        <View style={{ flex: 1, backgroundColor: "#fff", borderRadius: 14, padding: 12 }}>
          <Text style={{ color: "#8E8E93", fontSize: 12 }}>אחוז לחיסכון</Text>
          <TextInput value={String(percent)} onChangeText={(v) => setPercent(Number(v) || 0)} keyboardType="numeric" style={{ fontSize: 20, fontWeight: "700" }} />
        </View>
      </View>
    </ScrollView>
  );
}
