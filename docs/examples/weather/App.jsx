import { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useStore, api, Icon, LineChart, AnimatedView } from "salaryapp";
import dayjs from "dayjs";

// Weather from open-meteo.com (free, no key). This app asks once for
// internet access; SalaryApp itself stays offline.
const CITIES = [
  { name: "תל אביב", lat: 32.08, lon: 34.78 },
  { name: "ירושלים", lat: 31.77, lon: 35.21 },
  { name: "חיפה", lat: 32.79, lon: 34.99 },
  { name: "אילת", lat: 29.56, lon: 34.95 },
];
// WMO weather codes, grouped.
const SKY = (code) =>
  code === 0 ? { text: "בהיר", icon: "sunny", sky: ["#2F80ED", "#56CCF2"] }
  : code <= 3 ? { text: "מעונן חלקית", icon: "partly-sunny", sky: ["#4B6CB7", "#7AA7E0"] }
  : code <= 48 ? { text: "ערפל", icon: "cloudy", sky: ["#606C88", "#9AA5B8"] }
  : code <= 67 || (code >= 80 && code <= 82) ? { text: "גשם", icon: "rainy", sky: ["#373B44", "#4286F4"] }
  : code <= 77 ? { text: "שלג", icon: "snow", sky: ["#83A4D4", "#B6FBFF"] }
  : { text: "סופות רעמים", icon: "thunderstorm", sky: ["#232526", "#414345"] };
const DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

export default function App() {
  const [city, setCity] = useStore("city", CITIES[0]);
  const [w, setW] = useState(null);
  const [err, setErr] = useState(null);

  const load = async (c) => {
    setErr(null);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}` +
        "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m" +
        "&hourly=temperature_2m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=7&timezone=auto";
      const r = await fetch(url);
      if (!r.ok) throw new Error("השרת ענה " + r.status);
      setW(await r.json());
    } catch (e) {
      setErr(e.message);
    }
  };
  useEffect(() => { load(city); }, [city.name]);

  const here = async () => {
    try {
      const p = await api.device.location();
      setCity({ name: "המיקום שלי", lat: p.latitude, lon: p.longitude });
    } catch (e) { api.alert(e.message); }
  };

  const sky = SKY(w ? w.current.weather_code : 0);
  const hours = w ? w.hourly.time.map((t, i) => ({ t, v: w.hourly.temperature_2m[i] })).filter((h) => dayjs(h.t).isAfter(dayjs().subtract(1, "hour"))).slice(0, 24).filter((_, i) => i % 3 === 0) : [];

  return (
    <LinearGradient colors={sky.sky} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: 58, paddingHorizontal: 18, paddingBottom: 40, gap: 16 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Pressable onPress={here} style={{ flexDirection: "row", gap: 4, alignItems: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.18)" }}>
            <Icon name="navigate" size={14} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "700" }}>כאן</Text>
          </Pressable>
          {CITIES.map((c) => (
            <Pressable key={c.name} onPress={() => setCity(c)} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: city.name === c.name ? "#fff" : "rgba(255,255,255,0.18)" }}>
              <Text style={{ color: city.name === c.name ? "#1C3D6E" : "#fff", fontWeight: "700" }}>{c.name}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {err ? (
          <View style={{ backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 20, padding: 18, gap: 10 }}>
            <Text style={{ color: "#fff", fontSize: 16 }}>אין מזג אוויר כרגע: {err}</Text>
            <Pressable onPress={() => load(city)} style={{ alignSelf: "flex-start", backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
              <Text style={{ color: "#1C3D6E", fontWeight: "800" }}>לנסות שוב</Text>
            </Pressable>
          </View>
        ) : !w ? (
          <ActivityIndicator color="#fff" size="large" style={{ marginTop: 80 }} />
        ) : (
          <AnimatedView entering="fade" style={{ gap: 16 }}>
            <View style={{ alignItems: "center", gap: 2, marginVertical: 10 }}>
              <Text style={{ color: "#fff", fontSize: 22, fontWeight: "700" }}>{city.name}</Text>
              <Text style={{ color: "#fff", fontSize: 96, fontWeight: "200", letterSpacing: -4 }}>{Math.round(w.current.temperature_2m)}°</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name={sky.icon} size={22} color="#fff" />
                <Text style={{ color: "#fff", fontSize: 18 }}>{sky.text}, מרגיש כמו {Math.round(w.current.apparent_temperature)}°</Text>
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: 10 }}>
              {[["water", "לחות", w.current.relative_humidity_2m + "%"], ["flag", "רוח", Math.round(w.current.wind_speed_10m) + " קמ״ש"]].map(([icon, label, v]) => (
                <View key={label} style={{ flex: 1, backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 18, padding: 14, gap: 4 }}>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}><Icon name={icon} size={14} color="#ffffffcc" /><Text style={{ color: "#ffffffcc" }}>{label}</Text></View>
                  <Text style={{ color: "#fff", fontSize: 22, fontWeight: "700" }}>{v}</Text>
                </View>
              ))}
            </View>

            <View style={{ backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 20, padding: 14, gap: 6 }}>
              <Text style={{ color: "#ffffffcc" }}>24 השעות הקרובות</Text>
              <LineChart data={hours.map((h) => ({ label: dayjs(h.t).format("HH"), value: h.v }))} color="#FFFFFF" height={130} />
            </View>

            <View style={{ backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 }}>
              {w.daily.time.map((d, i) => {
                const s = SKY(w.daily.weather_code[i]);
                const lo = Math.round(w.daily.temperature_2m_min[i]);
                const hi = Math.round(w.daily.temperature_2m_max[i]);
                return (
                  <View key={d} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: "rgba(255,255,255,0.15)" }}>
                    <Text style={{ color: "#fff", width: 44, fontWeight: "700" }}>{i ? DAYS[dayjs(d).day()] : "היום"}</Text>
                    <Icon name={s.icon} size={20} color="#fff" />
                    <Text style={{ color: "#ffffffaa", width: 34, textAlign: "center" }}>{lo}°</Text>
                    <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.2)" }}>
                      {/* Read right to left: cold on the right, warm on the left. */}
                      <LinearGradient colors={["#FFD166", "#8FD3FE"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                        style={{ position: "absolute", right: ((lo - 5) / 35) * 100 + "%", left: (1 - (hi - 5) / 35) * 100 + "%", top: 0, bottom: 0, borderRadius: 3 }} />
                    </View>
                    <Text style={{ color: "#fff", width: 34, textAlign: "center", fontWeight: "700" }}>{hi}°</Text>
                  </View>
                );
              })}
            </View>
          </AnimatedView>
        )}
      </ScrollView>
    </LinearGradient>
  );
}
