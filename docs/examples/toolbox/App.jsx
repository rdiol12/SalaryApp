import { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, TextInput } from "react-native";
import { api, Icon, BottomSheet, DatePicker, SwipeRow } from "salaryapp";

// "ארגז כלים": what every app can use. A list of tasks kept in a file, with
// a date picker in a bottom sheet, swipe to delete, a reminder for each task,
// sounds, the code scanner, other apps, and this month's salary.

const C = { bg: "#12101F", card: "#1D1A30", card2: "#29254A", text: "#F3F0FF", dim: "#A39DC9", accent: "#8B7CFF", ok: "#3EE0A8", bad: "#FF6B6B", warn: "#FFC15E" };
const FILE = "tasks.json";
const err = (e) => String((e && e.message) || e);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const Card = ({ title, icon, children }) => (
  <View style={{ backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 10 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Icon name={icon} size={20} color={C.accent} />
      <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{title}</Text>
    </View>
    {children}
  </View>
);
const Btn = ({ title, onPress, color }) => (
  <Pressable onPress={onPress} style={{ backgroundColor: (color || C.accent) + "2B", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 }}>
    <Text style={{ color: color || C.accent, fontWeight: "700", textAlign: "center" }}>{title}</Text>
  </Pressable>
);

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [sheet, setSheet] = useState(false);
  const [text, setText] = useState("");
  const [day, setDay] = useState(today());
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState(null);
  const [salary, setSalary] = useState(null);
  const [apps, setApps] = useState([]);
  const [code, setCode] = useState(null);
  const say = (m) => setNote(m);
  const guard = (f) => () => Promise.resolve().then(f).catch((e) => say(err(e)));

  // Tasks live in the app's own file.
  useEffect(() => {
    api.files.exists(FILE).then((yes) => yes && api.files.read(FILE).then((t) => setTasks(JSON.parse(t)))).catch(() => {});
    const now = new Date();
    api.salary.month(now.getFullYear(), now.getMonth() + 1).then(setSalary, () => {});
    api.apps.list().then(setApps, () => {});
    api.apps.launch().then((l) => l && say(`נפתחתי מ־${l.from.name}`), () => {});
  }, []);
  const save = (next) => {
    setTasks(next);
    api.files.write(FILE, JSON.stringify(next)).catch(() => {});
  };

  const add = guard(async () => {
    if (!text.trim()) return;
    const id = "t" + Date.now().toString(36);
    save([...tasks, { id, text: text.trim(), day, time }]);
    setText("");
    setSheet(false);
    api.haptic("success");
    const [h, m] = time.split(":").map(Number);
    const [y, mo, d] = day.split("-").map(Number);
    const at = new Date(y, mo - 1, d, h, m).getTime();
    if (at > Date.now()) await api.reminders.add({ id, title: "ארגז כלים", body: text.trim(), at });
  });
  const remove = (id) => {
    save(tasks.filter((t) => t.id !== id));
    api.reminders.cancel(id).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 44 }}>
      <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 60 }}>
        <Text style={{ color: C.text, fontSize: 26, fontWeight: "800" }}>ארגז כלים</Text>
        {note ? (
          <Pressable onPress={() => setNote(null)} style={{ backgroundColor: C.card2, borderRadius: 12, padding: 12 }}>
            <Text style={{ color: C.warn }}>{note}</Text>
          </Pressable>
        ) : null}

        <Card title="משימות" icon="checkbox">
          {tasks.length === 0 ? <Text style={{ color: C.dim }}>אין משימות. החליקו משימה הצידה כדי למחוק אותה.</Text> : null}
          {tasks.map((t) => (
            <SwipeRow key={t.id} actions={[{ key: "delete", label: "מחיקה", icon: "trash", color: C.bad }]} onAction={() => remove(t.id)} style={{ borderRadius: 12, overflow: "hidden" }}>
              <View style={{ backgroundColor: C.card2, padding: 12 }}>
                <Text style={{ color: C.text, fontSize: 15 }}>{t.text}</Text>
                <Text style={{ color: C.dim, fontSize: 12 }}>{t.day} · {t.time}</Text>
              </View>
            </SwipeRow>
          ))}
          <Btn title="משימה חדשה" onPress={() => setSheet(true)} />
        </Card>

        <Card title="צלילים וסריקה" icon="musical-notes">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Btn title="צליל" onPress={guard(() => api.sound.tone(880, 150))} />
            <Btn title="מנגינה" onPress={guard(async () => { for (const f of [523, 659, 784, 1047]) { await api.sound.tone(f, 140); await new Promise((r) => setTimeout(r, 160)); } })} />
            <Btn title="סריקת קוד" color={C.ok} onPress={guard(async () => { const r = await api.scanCode(["qr", "ean13"]); setCode(r ? r.data : "לא נסרק קוד"); })} />
          </View>
          {code ? <Text selectable style={{ color: C.text }}>{code}</Text> : null}
        </Card>

        <Card title="המשכורת החודש" icon="cash">
          {salary ? (
            <Text style={{ color: C.text, fontSize: 15 }}>
              {salary.label}: {salary.shifts.length} משמרות, נטו {Math.round(salary.stats.net || 0).toLocaleString("en-US")} ₪
            </Text>
          ) : <Text style={{ color: C.dim }}>אין נתונים</Text>}
        </Card>

        <Card title="אפליקציות אחרות" icon="apps">
          {apps.length === 0 ? <Text style={{ color: C.dim }}>אין עוד אפליקציות שמורות</Text> : null}
          {apps.slice(0, 5).map((a) => (
            <Pressable key={a.id} onPress={guard(() => api.apps.open(a.id, { hello: "מארגז הכלים" }))} style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.card2, borderRadius: 12, padding: 10 }}>
              <Text style={{ fontSize: 20 }}>{a.emoji || "📱"}</Text>
              <Text style={{ color: C.text, flex: 1 }}>{a.name}</Text>
              <Icon name="open-outline" size={18} color={C.dim} />
            </Pressable>
          ))}
        </Card>
      </ScrollView>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} backgroundColor={C.card}>
        <View style={{ gap: 12 }}>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: "700" }}>משימה חדשה</Text>
          <TextInput value={text} onChangeText={setText} placeholder="מה צריך לעשות?" placeholderTextColor={C.dim} style={{ backgroundColor: C.card2, color: C.text, borderRadius: 12, padding: 12, fontSize: 16 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <DatePicker value={day} mode="date" onChange={(v) => setDay(v.date)} />
            <DatePicker value={time} mode="time" onChange={(v) => setTime(v.time)} />
          </View>
          <Text style={{ color: C.dim, fontSize: 13 }}>תזכורת תופיע ב־{day} בשעה {time}</Text>
          <Btn title="שמירה" color={C.ok} onPress={add} />
        </View>
      </BottomSheet>
    </View>
  );
}
