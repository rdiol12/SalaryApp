import { useState } from "react";
import { View, Text, ScrollView, Pressable, TextInput, Modal } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, useStore, api, Icon, ProgressRing, LineChart, AnimatedView } from "salaryapp";
import dayjs from "dayjs";
import Card from "./Card";

const GOALS = { "car-sport": "רכב", airplane: "טיסה", home: "דירה", laptop: "מחשב", gift: "מתנה" };

export default function App() {
  const data = useData();
  const [goal, setGoal] = useStore("goal", 20000);
  const [percent, setPercent] = useStore("percent", 15);
  const [icon, setIcon] = useStore("goalIcon", "airplane");
  const [editing, setEditing] = useState(false);

  const months = data.year.byMonth.slice(-6);
  let sum = 0;
  const growth = months.map((m) => ({ label: m.label, value: (sum += Math.round((m.value * percent) / 100)) }));
  const saved = sum;
  const perMonth = Math.max(1, Math.round((data.month.net * percent) / 100));
  const monthsLeft = Math.ceil(Math.max(goal - saved, 0) / perMonth);
  const when = dayjs().add(monthsLeft, "month").format("MM/YYYY");
  const step = (d) => { setPercent(Math.max(1, Math.min(60, percent + d))); api.haptic("light"); };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingTop: 56 }}>
      <LinearGradient colors={["#7B61FF", "#5856D6", "#3A2FB8"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ borderRadius: 28, padding: 22, alignItems: "center", gap: 10 }}>
        <View style={{ flexDirection: "row", alignSelf: "stretch", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>חיסכון ל{GOALS[icon]}</Text>
          <Pressable onPress={() => setEditing(true)} hitSlop={10}
            style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}>
            <Icon name="create-outline" size={20} color="#fff" />
          </Pressable>
        </View>
        <ProgressRing value={saved / goal} size={180} strokeWidth={14} color="#fff" track="rgba(255,255,255,0.22)">
          <Icon name={icon} size={30} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 30, fontWeight: "800" }}>{Math.min(100, Math.round((100 * saved) / goal))}%</Text>
          <Text style={{ color: "#D9D8FF", fontSize: 13 }}>מתוך ₪{goal.toLocaleString()}</Text>
        </ProgressRing>
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "600" }}>
          {monthsLeft ? `עוד ${monthsLeft} חודשים, בערך ב-${when}` : "הגעת ליעד 🎉"}
        </Text>
      </LinearGradient>

      <Card icon="trending-up" title={`נחסך עד עכשיו: ₪${saved.toLocaleString()}`}>
        <LineChart data={growth} color="#5856D6" height={150} />
      </Card>

      <Card icon="pie-chart-outline" title="כמה לחסוך מכל משכורת">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Pressable onPress={() => step(-1)} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#F2F2F7", alignItems: "center", justifyContent: "center" }}>
            <Icon name="remove" size={24} color="#5856D6" />
          </Pressable>
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 34, fontWeight: "800", color: "#5856D6" }}>{percent}%</Text>
            <Text style={{ color: "#8E8E93" }}>₪{perMonth.toLocaleString()} בחודש</Text>
          </View>
          <Pressable onPress={() => step(1)} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#5856D6", alignItems: "center", justifyContent: "center" }}>
            <Icon name="add" size={24} color="#fff" />
          </Pressable>
        </View>
      </Card>

      <Modal visible={editing} transparent animationType="slide" onRequestClose={() => setEditing(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" }}>
          <AnimatedView entering="up" style={{ backgroundColor: "#F2F2F7", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 14 }}>
            <Text style={{ fontSize: 22, fontWeight: "800", textAlign: "center" }}>היעד שלי</Text>
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 10 }}>
              {Object.keys(GOALS).map((k) => (
                <Pressable key={k} onPress={() => setIcon(k)}
                  style={{ width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: icon === k ? "#5856D6" : "#fff" }}>
                  <Icon name={k} size={26} color={icon === k ? "#fff" : "#5856D6"} />
                </Pressable>
              ))}
            </View>
            <TextInput value={String(goal)} onChangeText={(v) => setGoal(Number(v) || 0)} keyboardType="numeric"
              style={{ backgroundColor: "#fff", borderRadius: 16, padding: 16, fontSize: 30, fontWeight: "800", textAlign: "center" }} />
            <Pressable onPress={() => setEditing(false)} style={{ backgroundColor: "#5856D6", borderRadius: 16, padding: 16, alignItems: "center" }}>
              <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>שמירה</Text>
            </Pressable>
          </AnimatedView>
        </View>
      </Modal>
    </ScrollView>
  );
}
