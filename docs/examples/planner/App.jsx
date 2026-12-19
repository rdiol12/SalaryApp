import { useState } from "react";
import { View, Text, Pressable, ScrollView, Modal } from "react-native";
import { useData, useStore, api, Icon, AnimatedView } from "salaryapp";
import dayjs from "dayjs";

// Plan next month's shifts on a calendar, see what they will pay,
// then put them into SalaryApp and the phone's calendar.
const C = { bg: "#F4F6FB", ink: "#121A2E", soft: "#6B7591", line: "#E3E7F0", blue: "#2E5BFF" };
const TYPES = {
  morning: { name: "בוקר", from: "07:00", to: "15:00", hours: 8, color: "#FFB020", icon: "sunny" },
  evening: { name: "ערב", from: "15:00", to: "23:00", hours: 8, color: "#7B61FF", icon: "partly-sunny" },
  night: { name: "לילה", from: "23:00", to: "07:00", hours: 8, color: "#1E2A5A", icon: "moon" },
  off: { name: "חופש", from: "", to: "", hours: 0, color: "#2BB673", icon: "umbrella" },
};
const WEEKDAYS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
// A start for this month: the rest of it, planned in a simple rotation.
const SEED = (() => {
  const out = {};
  const m = dayjs().startOf("month");
  const order = ["morning", "morning", "evening", "night", "off", "evening", "morning"];
  for (let d = dayjs().date() + 1; d <= m.daysInMonth(); d++) out[m.date(d).format("YYYY-MM-DD")] = order[d % order.length];
  return out;
})();

export default function App() {
  const data = useData();
  const [month, setMonth] = useState(dayjs().startOf("month"));
  const [plan, setPlan] = useStore("plan", SEED);
  const [sent, setSent] = useStore("sent", {});
  const [day, setDay] = useState(null);
  const rate = Number(data.settings?.hourlyRate) || 52;

  const worked = {};
  (data.month.shifts || []).forEach((s) => { if (s.date) worked[s.date] = s; });
  const first = month.day();
  const days = month.daysInMonth();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => month.date(i + 1))];
  const inMonth = Object.keys(plan).filter((d) => d.startsWith(month.format("YYYY-MM")));
  const hours = inMonth.reduce((a, d) => a + TYPES[plan[d]].hours, 0);
  const nights = inMonth.filter((d) => plan[d] === "night").length;
  const pay = hours * rate + nights * 8 * rate * 0.25; // nights pay a bit more
  const waiting = inMonth.filter((d) => !sent[d] && plan[d] !== "off");

  const choose = (type) => {
    const key = day.format("YYYY-MM-DD");
    const next = { ...plan };
    if (type) next[key] = type; else delete next[key];
    setPlan(next);
    api.haptic("light");
    setDay(null);
  };
  const sendAll = () => {
    const out = { ...sent };
    waiting.forEach((d) => {
      const t = TYPES[plan[d]];
      api.saveShift(d, { type: "עבודה", startTime: t.from, endTime: t.to, totalHours: t.hours, note: "מתוכנן" });
      out[d] = true;
    });
    setSent(out);
    api.notify("המשמרות נוספו", `${waiting.length} משמרות נכנסו ל-SalaryApp`);
  };
  const toCalendar = (d) => {
    const t = TYPES[plan[d]];
    const start = dayjs(d + "T" + t.from);
    api.device.addToCalendar({ title: "משמרת " + t.name, start: start.valueOf(), end: start.add(t.hours, "hour").valueOf() })
      .then(() => api.haptic("success"), (e) => api.alert(e.message));
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: 58, paddingHorizontal: 16, paddingBottom: 40, gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, color: C.ink, fontSize: 28, fontWeight: "900" }}>{["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"][month.month()]} {month.year()}</Text>
          {[["chevron-forward", -1], ["chevron-back", 1]].map(([icon, d]) => (
            <Pressable key={icon} onPress={() => setMonth(month.add(d, "month"))} hitSlop={8}
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
              <Icon name={icon} size={20} color={C.ink} />
            </Pressable>
          ))}
        </View>

        <View style={{ backgroundColor: "#fff", borderRadius: 24, padding: 12 }}>
          <View style={{ flexDirection: "row" }}>
            {WEEKDAYS.map((w) => <Text key={w} style={{ width: "14.28%", textAlign: "center", color: C.soft, fontWeight: "700", paddingVertical: 6 }}>{w}</Text>)}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {cells.map((d, i) => {
              if (!d) return <View key={"e" + i} style={{ width: "14.28%", aspectRatio: 0.82 }} />;
              const key = d.format("YYYY-MM-DD");
              const t = plan[key] && TYPES[plan[key]];
              const done = worked[key];
              const today = d.isSame(dayjs(), "day");
              return (
                <Pressable key={key} onPress={() => setDay(d)} style={{ width: "14.28%", aspectRatio: 0.82, padding: 3 }}>
                  <View style={{ flex: 1, borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: t ? t.color : done ? "#E8EEFF" : "transparent", borderWidth: today ? 2 : 0, borderColor: C.blue }}>
                    <Text style={{ color: t ? "#fff" : C.ink, fontWeight: t || today ? "800" : "500", fontSize: 15 }}>{d.date()}</Text>
                    {t ? <Icon name={t.icon} size={13} color="#fff" /> : done ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: C.blue }} /> : null}
                    {t && sent[key] ? <View style={{ position: "absolute", top: 3, right: 3 }}><Icon name="checkmark-circle" size={11} color="#fff" /></View> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 6, paddingTop: 10 }}>
            {Object.values(TYPES).map((t) => (
              <View key={t.name} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: t.color }} />
                <Text style={{ color: C.soft, fontSize: 13 }}>{t.name}</Text>
              </View>
            ))}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.blue }} />
              <Text style={{ color: C.soft, fontSize: 13 }}>כבר עבדתי</Text>
            </View>
          </View>
        </View>

        <View style={{ backgroundColor: C.ink, borderRadius: 24, padding: 20, gap: 14 }}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            {[["משמרות", inMonth.filter((d) => plan[d] !== "off").length], ["שעות", hours], ["צפי ברוטו", "₪" + Math.round(pay).toLocaleString()]].map(([label, v]) => (
              <View key={label} style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: "#8D97B5", fontSize: 13 }}>{label}</Text>
                <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{v}</Text>
              </View>
            ))}
          </View>
          <Pressable onPress={sendAll} disabled={!waiting.length}
            style={{ backgroundColor: waiting.length ? C.blue : "#2A3352", borderRadius: 16, paddingVertical: 14, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" }}>
            <Icon name={waiting.length ? "arrow-down-circle" : "checkmark-done"} size={20} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>{waiting.length ? `להכניס ${waiting.length} משמרות ל-SalaryApp` : "הכול כבר ב-SalaryApp"}</Text>
          </Pressable>
        </View>
      </ScrollView>

      <Modal visible={!!day} transparent animationType="slide" onRequestClose={() => setDay(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(18,26,46,0.45)" }} onPress={() => setDay(null)} />
        {day ? (
          <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, paddingBottom: 36, gap: 12 }}>
            <Text style={{ color: C.ink, fontSize: 22, fontWeight: "900" }}>יום {["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"][day.day()]}, {day.format("D/M")}</Text>
            {worked[day.format("YYYY-MM-DD")] ? (
              <Text style={{ color: C.soft }}>עבדת {worked[day.format("YYYY-MM-DD")].totalHours} שעות ביום הזה</Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              {Object.entries(TYPES).map(([k, t]) => {
                const on = plan[day.format("YYYY-MM-DD")] === k;
                return (
                  <Pressable key={k} onPress={() => choose(k)}
                    style={{ flex: 1, borderRadius: 18, paddingVertical: 14, alignItems: "center", gap: 6, backgroundColor: on ? t.color : C.bg }}>
                    <Icon name={t.icon} size={24} color={on ? "#fff" : t.color} />
                    <Text style={{ color: on ? "#fff" : C.ink, fontWeight: "800" }}>{t.name}</Text>
                    <Text style={{ color: on ? "#ffffffcc" : C.soft, fontSize: 11 }}>{t.from ? `${t.from}–${t.to}` : "כל היום"}</Text>
                  </Pressable>
                );
              })}
            </View>
            {plan[day.format("YYYY-MM-DD")] ? (
              <AnimatedView entering="fade" style={{ flexDirection: "row", gap: 10 }}>
                {plan[day.format("YYYY-MM-DD")] !== "off" ? (
                  <Pressable onPress={() => toCalendar(day.format("YYYY-MM-DD"))} style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 14, backgroundColor: C.bg }}>
                    <Icon name="calendar" size={18} color={C.blue} />
                    <Text style={{ color: C.blue, fontWeight: "700" }}>ללוח השנה בטלפון</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => choose(null)} style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 14, backgroundColor: C.bg }}>
                  <Icon name="close-circle" size={18} color="#E5484D" />
                  <Text style={{ color: "#E5484D", fontWeight: "700" }}>בלי תכנון</Text>
                </Pressable>
              </AnimatedView>
            ) : null}
          </View>
        ) : null}
      </Modal>
    </View>
  );
}
