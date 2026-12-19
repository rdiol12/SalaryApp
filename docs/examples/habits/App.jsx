import { useState } from "react";
import { View, Text, Pressable, ScrollView, Modal, TextInput } from "react-native";
import { db, useQuery, api, Icon, AnimatedView } from "salaryapp";
import dayjs from "dayjs";

// Small daily habits: tap to mark today, keep the streak going, and see
// the last weeks as a map of squares.
const ICONS = ["water", "walk", "book", "barbell", "leaf", "moon", "musical-notes", "language"];
const COLORS = ["#30B0C7", "#34C759", "#FF9500", "#FF2D55", "#5856D6", "#A2845E"];
const DAY = (d) => d.format("YYYY-MM-DD");
db.exec(`CREATE TABLE IF NOT EXISTS habits (id INTEGER PRIMARY KEY, name TEXT, icon TEXT, color TEXT);
CREATE TABLE IF NOT EXISTS done (habit INTEGER, day TEXT, PRIMARY KEY (habit, day));`);
if (!db.get("SELECT id FROM habits LIMIT 1")) {
  db.transaction(() => {
    [["8 כוסות מים", "water", "#30B0C7", 0.8], ["הליכה", "walk", "#34C759", 0.6], ["לקרוא 10 דקות", "book", "#FF9500", 0.5]].forEach(([n, i, c, odds], k) => {
      const { lastId } = db.run("INSERT INTO habits (name, icon, color) VALUES (?, ?, ?)", [n, i, c]);
      for (let d = 1; d < 84; d++) if (Math.sin(d * (k + 3) * 1.7) / 2 + 0.5 < odds) db.run("INSERT INTO done VALUES (?, ?)", [lastId, DAY(dayjs().subtract(d, "day"))]);
    });
  });
}
const streakOf = (days) => {
  const set = new Set(days);
  let d = set.has(DAY(dayjs())) ? dayjs() : dayjs().subtract(1, "day");
  let n = 0;
  while (set.has(DAY(d))) { n++; d = d.subtract(1, "day"); }
  return n;
};

export default function App() {
  const habits = useQuery("SELECT * FROM habits ORDER BY id");
  const done = useQuery("SELECT habit, day FROM done WHERE day >= ?", [DAY(dayjs().subtract(84, "day"))]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState(ICONS[0]);
  const [color, setColor] = useState(COLORS[0]);
  const today = DAY(dayjs());
  const byHabit = (id) => done.filter((d) => d.habit === id).map((d) => d.day);
  const doneToday = habits.filter((h) => byHabit(h.id).includes(today)).length;

  const toggle = (h) => {
    if (byHabit(h.id).includes(today)) db.run("DELETE FROM done WHERE habit = ? AND day = ?", [h.id, today]);
    else { db.run("INSERT INTO done VALUES (?, ?)", [h.id, today]); api.haptic("success"); }
  };
  const add = () => {
    if (!name.trim()) return;
    db.run("INSERT INTO habits (name, icon, color) VALUES (?, ?, ?)", [name.trim(), icon, color]);
    setName(""); setAdding(false);
  };
  // 12 weeks, a column per week: how many habits were done each day.
  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const day = dayjs().startOf("week").subtract(11 - w, "week").add(d, "day");
    return { day, n: day.isAfter(dayjs()) ? -1 : done.filter((x) => x.day === DAY(day)).length };
  }));

  return (
    <View style={{ flex: 1, backgroundColor: "#F2F1EC" }}>
      <ScrollView contentContainerStyle={{ paddingTop: 58, paddingHorizontal: 18, paddingBottom: 40, gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#8E8B82" }}>{["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"][dayjs().day()]}, {dayjs().format("D/M")}</Text>
            <Text style={{ fontSize: 30, fontWeight: "900", color: "#1E1D1A" }}>{doneToday === habits.length && habits.length ? "הכול נעשה היום" : `${doneToday} מתוך ${habits.length} היום`}</Text>
          </View>
          <Pressable onPress={() => setAdding(true)} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#1E1D1A", alignItems: "center", justifyContent: "center" }}>
            <Icon name="add" size={26} color="#fff" />
          </Pressable>
        </View>

        {habits.map((h) => {
          const days = byHabit(h.id);
          const on = days.includes(today);
          const streak = streakOf(days);
          return (
            <AnimatedView key={h.id} layout entering="up">
              <Pressable onPress={() => toggle(h)} onLongPress={() => db.run("DELETE FROM habits WHERE id = ?", [h.id])}
                style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 22, backgroundColor: on ? h.color : "#FFFFFF" }}>
                <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: on ? "rgba(255,255,255,0.25)" : h.color + "1F", alignItems: "center", justifyContent: "center" }}>
                  <Icon name={h.icon} size={24} color={on ? "#fff" : h.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: "800", color: on ? "#fff" : "#1E1D1A" }}>{h.name}</Text>
                  <Text style={{ color: on ? "#ffffffd0" : "#8E8B82" }}>{streak ? `${streak} ימים ברצף` : "מתחילים היום"}</Text>
                </View>
                <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={32} color={on ? "#fff" : "#D3D0C7"} />
              </Pressable>
            </AnimatedView>
          );
        })}

        <View style={{ backgroundColor: "#FFFFFF", borderRadius: 22, padding: 16, gap: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: "#1E1D1A" }}>12 השבועות האחרונים</Text>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {weeks.map((col, i) => (
              <View key={i} style={{ gap: 4 }}>
                {col.map((c) => (
                  <View key={c.day.valueOf()} style={{ width: 20, height: 20, borderRadius: 5,
                    backgroundColor: c.n < 0 ? "transparent" : c.n === 0 ? "#EEEDE7" : ["#BFE8C9", "#6FCF8A", "#2E9E52"][Math.min(c.n, 3) - 1] }} />
                ))}
              </View>
            ))}
          </View>
          <Text style={{ color: "#8E8B82", fontSize: 12 }}>כהה יותר: יותר הרגלים באותו יום. לחיצה ארוכה על הרגל מוחקת אותו.</Text>
        </View>
      </ScrollView>

      <Modal visible={adding} transparent animationType="slide" onRequestClose={() => setAdding(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} onPress={() => setAdding(false)} />
        <View style={{ backgroundColor: "#FFFFFF", borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, paddingBottom: 36, gap: 14 }}>
          <Text style={{ fontSize: 22, fontWeight: "900" }}>הרגל חדש</Text>
          <TextInput value={name} onChangeText={setName} placeholder="למשל: מתיחות בבוקר" style={{ backgroundColor: "#F2F1EC", borderRadius: 14, padding: 14, fontSize: 17 }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {ICONS.map((i) => (
              <Pressable key={i} onPress={() => setIcon(i)} style={{ width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: icon === i ? color : "#F2F1EC" }}>
                <Icon name={i} size={22} color={icon === i ? "#fff" : "#1E1D1A"} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {COLORS.map((c) => <Pressable key={c} onPress={() => setColor(c)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: color === c ? 3 : 0, borderColor: "#1E1D1A" }} />)}
          </View>
          <Pressable onPress={add} style={{ backgroundColor: "#1E1D1A", borderRadius: 16, paddingVertical: 15, alignItems: "center" }}>
            <Text style={{ color: "#fff", fontSize: 17, fontWeight: "800" }}>הוספה</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}
