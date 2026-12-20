import { useEffect } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useStore, api, Icon } from "salaryapp";

// The home screen widget: בית fills {{cups}} and {{goal}} from this app's
// store by itself, so the widget changes the moment the data does, even
// when the app is closed. Add it from the phone's widgets: "אפליקציות בית",
// then pick this app in the widget's settings.
const WIDGET = {
  color: "#0A84FF",
  small: [
    { type: "title", text: "מים היום" },
    { type: "value", text: "{{cups}}/{{goal}}" },
    { type: "progress", value: "{{cups}}/{{goal}}" },
    { type: "button", text: "+ כוס", action: "add" },
  ],
  medium: [
    { type: "title", text: "מים היום" },
    { type: "value", text: "{{cups}} כוסות" },
    { type: "progress", value: "{{cups}}/{{goal}}", label: "היעד: {{goal}} כוסות" },
    { type: "button", text: "+ כוס מים", action: "add" },
  ],
  large: [
    { type: "title", text: "מים היום" },
    { type: "value", text: "{{cups}} כוסות" },
    { type: "progress", value: "{{cups}}/{{goal}}", label: "היעד: {{goal}} כוסות" },
    { type: "stats", items: [{ label: "אתמול", value: "{{yesterday}}" }, { label: "רצף ימים", value: "{{streak}}" }] },
    { type: "spacer" },
    { type: "button", text: "+ כוס מים", action: "add" },
  ],
  lock: { label: "מים", value: "{{cups}}/{{goal}}", progress: "{{cups}}/{{goal}}" },
};

const today = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const [day, setDay] = useStore("day", today());
  const [cups, setCups] = useStore("cups", 0);
  const [goal, setGoal] = useStore("goal", 8);
  const [, setYesterday] = useStore("yesterday", 0);
  const [streak, setStreak] = useStore("streak", 0);

  const add = (n) => {
    const next = Math.max(0, cups + n);
    setCups(next);
    if (cups < goal && next >= goal) {
      setStreak(streak + 1);
      api.haptic("success");
    } else api.haptic("light");
  };

  useEffect(() => {
    // A new day: yesterday's cups move aside.
    let now = cups;
    if (day !== today()) {
      setYesterday(cups);
      now = 0;
      setCups(0);
      setDay(today());
    }
    // Save the slots once, so the widget has numbers before the first cup.
    setGoal(goal);
    api.widget.set(WIDGET);
    // Opened from the widget's button: add a cup right away.
    api.widget.action().then((action) => {
      if (action === "add") setCups(now + 1);
    });
  }, []);

  const done = Math.min(1, cups / goal);
  return (
    <View style={styles.page}>
      <Text style={styles.title}>מים היום</Text>
      <View style={styles.ring}>
        <Icon name="water" size={44} color="#0A84FF" />
        <Text style={styles.big}>{cups}</Text>
        <Text style={styles.sub}>מתוך {goal} כוסות</Text>
      </View>
      <View style={styles.bar}><View style={[styles.fill, { width: `${done * 100}%` }]} /></View>
      <View style={styles.row}>
        <Pressable style={[styles.btn, styles.light]} onPress={() => add(-1)}><Text style={styles.lightText}>− כוס</Text></Pressable>
        <Pressable style={styles.btn} onPress={() => add(1)}><Text style={styles.btnText}>+ כוס</Text></Pressable>
      </View>
      <View style={styles.row}>
        <Pressable style={[styles.btn, styles.light]} onPress={() => setGoal(Math.max(1, goal - 1))}><Text style={styles.lightText}>יעד −</Text></Pressable>
        <Pressable style={[styles.btn, styles.light]} onPress={() => setGoal(goal + 1)}><Text style={styles.lightText}>יעד +</Text></Pressable>
      </View>
      <Text style={styles.note}>הווידג׳ט "אפליקציות בית" במסך הבית מראה את זה, ומתעדכן לבד.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 24, paddingTop: 70, gap: 18 },
  title: { fontSize: 30, fontWeight: "800" },
  ring: { alignItems: "center", padding: 28, borderRadius: 28, backgroundColor: "#0A84FF14" },
  big: { fontSize: 64, fontWeight: "800", color: "#0A84FF" },
  sub: { fontSize: 16, color: "#8E8E93" },
  bar: { height: 10, borderRadius: 5, backgroundColor: "#0A84FF22", overflow: "hidden" },
  fill: { height: 10, borderRadius: 5, backgroundColor: "#0A84FF" },
  row: { flexDirection: "row", gap: 12 },
  btn: { flex: 1, padding: 16, borderRadius: 16, alignItems: "center", backgroundColor: "#0A84FF" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  light: { backgroundColor: "#0A84FF18" },
  lightText: { color: "#0A84FF", fontSize: 17, fontWeight: "700" },
  note: { fontSize: 13, color: "#8E8E93", textAlign: "center" },
});
