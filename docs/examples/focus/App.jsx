import { useEffect, useState } from "react";
import { View, Text, Pressable } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useStore, api, Icon, AnimatedView } from "salaryapp";
import dayjs from "dayjs";

// Work in focused blocks with short breaks. The phone reminds you when a
// block ends, even if the app is closed.
const MODES = {
  focus: { name: "ריכוז", min: 25, color: "#FF6B4A", bg: "#2B1712" },
  short: { name: "הפסקה", min: 5, color: "#3DD6A4", bg: "#0F2620" },
  long: { name: "הפסקה ארוכה", min: 15, color: "#6FA8FF", bg: "#111C30" },
};

function Ring({ value, color, size = 280 }) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  // 60 small dots around the ring, one per "minute tick".
  return (
    <Svg width={size} height={size}>
      {Array.from({ length: 60 }, (_, i) => {
        const a = (i / 60) * 2 * Math.PI - Math.PI / 2;
        return <Circle key={i} cx={size / 2 + (r - 22) * Math.cos(a)} cy={size / 2 + (r - 22) * Math.sin(a)} r={i % 5 ? 1.2 : 2.2} fill={i / 60 < value ? color : "#FFFFFF33"} />;
      })}
      <Circle cx={size / 2} cy={size / 2} r={r} stroke="#FFFFFF14" strokeWidth={8} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={8} fill="none" strokeLinecap="round"
        strokeDasharray={c + " " + c} strokeDashoffset={c * (1 - value)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </Svg>
  );
}

export default function App() {
  const [mode, setMode] = useState("focus");
  const [endsAt, setEndsAt] = useStore("endsAt", null);
  const [runMode, setRunMode] = useStore("runMode", "focus");
  const [log, setLog] = useStore("log", {});
  const [now, setNow] = useState(Date.now());
  const m = MODES[endsAt ? runMode : mode];
  const total = m.min * 60;
  const left = endsAt ? Math.max(0, Math.round((endsAt - now) / 1000)) : total;
  const today = dayjs().format("YYYY-MM-DD");
  const blocks = log[today] || 0;

  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [endsAt]);
  useEffect(() => {
    if (endsAt && left === 0) {
      if (runMode === "focus") setLog({ ...log, [today]: blocks + 1 });
      setEndsAt(null);
      api.haptic("success");
      setMode(runMode === "focus" ? ((blocks + 1) % 4 === 0 ? "long" : "short") : "focus");
    }
  }, [left]);

  const start = () => {
    setRunMode(mode);
    setEndsAt(Date.now() + total * 1000);
    setNow(Date.now());
    api.notify(mode === "focus" ? "סיימת בלוק ריכוז" : "ההפסקה נגמרה", mode === "focus" ? "זמן להפסקה קצרה" : "חוזרים לעבודה", total);
    api.haptic("medium");
  };
  const stop = () => { setEndsAt(null); api.haptic("light"); };

  return (
    <View style={{ flex: 1, backgroundColor: m.bg, paddingTop: 60, paddingHorizontal: 22, gap: 26 }}>
      <View style={{ flexDirection: "row", backgroundColor: "#FFFFFF12", borderRadius: 16, padding: 4 }}>
        {Object.entries(MODES).map(([k, v]) => (
          <Pressable key={k} disabled={!!endsAt} onPress={() => setMode(k)}
            style={{ flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: (endsAt ? runMode : mode) === k ? "#FFFFFF1F" : "transparent" }}>
            <Text style={{ color: (endsAt ? runMode : mode) === k ? "#fff" : "#FFFFFF88", fontWeight: "700" }}>{v.name}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ alignItems: "center", justifyContent: "center" }}>
        <Ring value={1 - left / total} color={m.color} />
        <View style={{ position: "absolute", alignItems: "center" }}>
          <Text style={{ color: "#fff", fontSize: 68, fontWeight: "200", fontVariant: ["tabular-nums"] }}>
            {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
          </Text>
          <Text style={{ color: m.color, fontSize: 16, fontWeight: "700" }}>{endsAt ? (runMode === "focus" ? "מתרכזים" : "נחים") : m.name}</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", justifyContent: "center", gap: 18 }}>
        <Pressable onPress={endsAt ? stop : start}
          style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: m.color, alignItems: "center", justifyContent: "center" }}>
          <Icon name={endsAt ? "stop" : "play"} size={36} color={m.bg} />
        </Pressable>
      </View>

      <View style={{ alignItems: "center", gap: 10 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[0, 1, 2, 3].map((i) => (
            <AnimatedView key={i + "-" + (i < blocks % 4)} entering="zoom"
              style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i < blocks % 4 || (blocks && blocks % 4 === 0) ? m.color : "#FFFFFF22" }} />
          ))}
        </View>
        <Text style={{ color: "#FFFFFFAA" }}>{blocks ? `${blocks} בלוקים היום, ${blocks * 25} דקות של ריכוז` : "אחרי ארבעה בלוקים: הפסקה ארוכה"}</Text>
      </View>
    </View>
  );
}
