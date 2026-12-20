import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { api, Icon } from "salaryapp";

// "מבחן מהירות": the salary calendar's size and work, inside the sandbox.
// A year of shifts, a month grid with hours and pay per day, totals, the
// chosen day's shifts and the month's list. Every tap goes to the sandbox
// and back; the card on top shows how long that took on this phone.

const C = { bg: "#0B1426", card: "#13213B", card2: "#1B2D4F", text: "#EAF1FF", dim: "#8FA3C7", accent: "#4F8CFF", ok: "#36D399", warn: "#FFC15E", bad: "#FF6B6B" };
const DAYS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const RATE = 48.5;

// A year of shifts, like a full-time worker's: same every run.
function makeYear(year) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = {};
  for (let m = 0; m < 12; m++) {
    const days = new Date(year, m + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const wd = new Date(year, m, d).getDay();
      if (wd === 6 || rnd() < 0.18) continue;
      const start = 7 + Math.floor(rnd() * 4);
      const len = 6 + Math.round(rnd() * 6 * 4) / 4;
      const key = `${year}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      out[key] = [{ start: `${String(start).padStart(2, "0")}:00`, hours: len, type: rnd() < 0.08 ? "sick" : "work", tag: rnd() < 0.3 ? "בוקר" : "ערב" }];
      if (rnd() < 0.1) out[key].push({ start: "19:00", hours: 3, type: "work", tag: "נוסף" });
    }
  }
  return out;
}

// Pay for one day: 100% to 8 hours, 125% for 2, then 150%.
const dayPay = (shifts) =>
  shifts.reduce((sum, s) => {
    const h = s.hours;
    return sum + RATE * (Math.min(h, 8) + Math.max(0, Math.min(h, 10) - 8) * 1.25 + Math.max(0, h - 10) * 1.5);
  }, 0);
const fmt = (n) => "₪" + Math.round(n).toLocaleString("en-US");

function SpeedCard({ stats, onReset }) {
  const ms = (v) => (v == null ? "–" : `${v} ms`);
  const color = stats?.median == null ? C.dim : stats.median < 100 ? C.ok : stats.median < 180 ? C.warn : C.bad;
  return (
    <View style={{ backgroundColor: C.card, borderRadius: 16, padding: 14, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="speedometer" size={20} color={color} />
        <Text style={{ color: C.text, fontSize: 16, fontWeight: "700", flex: 1 }}>מהירות תגובה</Text>
        <Pressable onPress={onReset}><Text style={{ color: C.accent }}>איפוס</Text></Pressable>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {[["אחרונה", stats?.last], ["חציון", stats?.median], ["90%", stats?.p90]].map(([label, v]) => (
          <View key={label} style={{ alignItems: "center", flex: 1 }}>
            <Text style={{ color: label === "חציון" ? color : C.text, fontSize: 20, fontWeight: "800" }}>{ms(v)}</Text>
            <Text style={{ color: C.dim, fontSize: 12 }}>{label}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: C.dim, fontSize: 12 }}>
        {stats?.count ? `${stats.count} נגיעות · ${stats.nodes} רכיבים במסך` : "נגעו בימים ובחודשים כמה פעמים, והמספרים יופיעו כאן"}
      </Text>
      {stats?.parts?.draw != null ? (
        <Text style={{ color: C.dim, fontSize: 12 }}>
          מתוך זה: הקוד של האפליקציה {stats.parts.code} ms · הדרך הלוך וחזור {stats.parts.way} ms · ציור {stats.parts.draw} ms
        </Text>
      ) : null}
    </View>
  );
}

export default function App() {
  const year = 2026;
  const all = useMemo(() => makeYear(year), []);
  const [month, setMonth] = useState(11);
  const [day, setDay] = useState(19);
  const [stats, setStats] = useState(null);

  // After each redraw, ask how long the last tap took.
  useEffect(() => {
    const id = setTimeout(() => api.perf().then(setStats, () => {}), 120);
    return () => clearTimeout(id);
  }, [month, day]);

  const days = new Date(year, month + 1, 0).getDate();
  const first = new Date(year, month, 1).getDay();
  const key = (d) => `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);

  let hours = 0, pay = 0, worked = 0;
  for (let d = 1; d <= days; d++) {
    const s = all[key(d)];
    if (!s) continue;
    worked++;
    hours += s.reduce((a, x) => a + x.hours, 0);
    pay += dayPay(s);
  }
  const chosen = all[key(day)] || [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}>
      <SpeedCard stats={stats} onReset={() => api.perf(true).then(() => setStats(null))} />

      <View style={{ backgroundColor: C.card, borderRadius: 16, padding: 12, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Pressable onPress={() => setMonth((m) => Math.max(0, m - 1))} style={{ padding: 8 }}><Icon name="chevron-forward" size={22} color={C.text} /></Pressable>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: "800" }}>{MONTHS[month]} {year}</Text>
          <Pressable onPress={() => setMonth((m) => Math.min(11, m + 1))} style={{ padding: 8 }}><Icon name="chevron-back" size={22} color={C.text} /></Pressable>
        </View>
        <View style={{ flexDirection: "row" }}>
          {DAYS.map((d) => <Text key={d} style={{ flex: 1, textAlign: "center", color: C.dim, fontSize: 12 }}>{d}</Text>)}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, w) => (
          <View key={w} style={{ flexDirection: "row", gap: 4 }}>
            {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
              const s = d ? all[key(d)] : null;
              const h = s ? s.reduce((a, x) => a + x.hours, 0) : 0;
              const sel = d === day;
              const sick = s && s.some((x) => x.type === "sick");
              return (
                <Pressable
                  key={i}
                  disabled={!d}
                  onPress={() => setDay(d)}
                  style={{ flex: 1, height: 58, borderRadius: 10, padding: 4, backgroundColor: sel ? C.accent : s ? C.card2 : "transparent", borderWidth: 1, borderColor: sick ? C.warn : "transparent" }}
                >
                  {d ? (
                    <>
                      <Text style={{ color: sel ? "#fff" : C.text, fontSize: 13, fontWeight: "700" }}>{d}</Text>
                      {s ? <Text style={{ color: sel ? "#fff" : C.ok, fontSize: 11 }}>{h}ש׳</Text> : null}
                      {s ? <Text style={{ color: sel ? "#fff" : C.dim, fontSize: 9 }}>{fmt(dayPay(s))}</Text> : null}
                    </>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        {[["שעות", hours.toFixed(1)], ["ימים", worked], ["ברוטו", fmt(pay)], ["נטו (משוער)", fmt(pay * 0.82)]].map(([l, v]) => (
          <View key={l} style={{ flex: 1, backgroundColor: C.card, borderRadius: 14, padding: 10, alignItems: "center" }}>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: "800" }}>{v}</Text>
            <Text style={{ color: C.dim, fontSize: 11 }}>{l}</Text>
          </View>
        ))}
      </View>

      <View style={{ backgroundColor: C.card, borderRadius: 16, padding: 14, gap: 8 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>{day} ב{MONTHS[month]}</Text>
        {chosen.length ? chosen.map((s, i) => (
          <View key={i} style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: C.text }}>{s.start} · {s.hours} שעות · {s.tag}{s.type === "sick" ? " · מחלה" : ""}</Text>
            <Text style={{ color: C.ok, fontWeight: "700" }}>{fmt(dayPay([s]))}</Text>
          </View>
        )) : <Text style={{ color: C.dim }}>אין משמרות ביום הזה</Text>}
      </View>

      <View style={{ backgroundColor: C.card, borderRadius: 16, padding: 14, gap: 6 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>כל המשמרות בחודש</Text>
        {cells.filter((d) => d && all[key(d)]).map((d) => (
          <Pressable key={d} onPress={() => setDay(d)} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderBottomWidth: 1, borderColor: C.card2 }}>
            <Text style={{ color: d === day ? C.accent : C.text }}>{d}/{month + 1} · {all[key(d)].map((s) => s.start).join(", ")}</Text>
            <Text style={{ color: C.dim }}>{all[key(d)].reduce((a, x) => a + x.hours, 0)} ש׳ · {fmt(dayPay(all[key(d)]))}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
