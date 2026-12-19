import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, TextInput, Switch, ActivityIndicator } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, useNav, Icon, ProgressRing, LineChart, BarChart, AnimatedView } from "salaryapp";
import { LabProvider, useLab, C, explain, JS_BENCH, fmtMs, fmtUptime } from "./Lab";

// "מעבדה נייטיב": runs compiled Swift (iPhone) or Kotlin (Android) code that
// was loaded from a file while SalaryApp is running, with no new build.
// Needs the native-lab plugin: "האפליקציות שלי" ← "תוספים".

const Card = ({ children, style }) => <View style={[{ backgroundColor: C.card, borderRadius: 18, padding: 16, gap: 10 }, style]}>{children}</View>;
const H = ({ children }) => <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{children}</Text>;
const Dim = ({ children, style }) => <Text style={[{ color: C.dim, fontSize: 14, lineHeight: 20 }, style]}>{children}</Text>;
const Screen = ({ children }) => (
  <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}>{children}</ScrollView>
);

function ErrorCard({ error }) {
  if (!error) return null;
  return (
    <Card style={{ backgroundColor: "#2B1622", borderWidth: 1, borderColor: "#5A2533" }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Icon name="warning" size={20} color={C.bad} />
        <H>התוסף לא נטען</H>
      </View>
      {explain(error) && <Text style={{ color: C.text, fontSize: 15, lineHeight: 21 }}>{explain(error)}</Text>}
      <Dim style={{ fontSize: 12, textAlign: "left" }}>{error}</Dim>
    </Card>
  );
}

/* ---------- Home ---------- */
const TILES = [
  { to: "monitor", icon: "pulse", title: "מוניטור חי", text: "סוללה, חום, זיכרון ודיסק, כל 2 שניות", color: C.ok },
  { to: "bench", icon: "speedometer", title: "מבחן מהירות", text: "קוד מקומפל מול JavaScript", color: C.swift },
  { to: "tools", icon: "flashlight", title: "כלים", text: "פנס, רטט ו־SHA-256", color: C.warn },
  { to: "log", icon: "list", title: "יומן קריאות", text: "כל קריאה לתוסף, עם זמן", color: C.accent },
];

function Home() {
  const nav = useNav();
  const { call, status } = useLab();
  const [sys, setSys] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const probe = async () => {
    setBusy(true); setErr(null);
    try { setSys(await call("system")); } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  };
  useEffect(() => { probe(); }, []);

  const lang = sys ? sys.language : null;
  return (
    <Screen>
      <LinearGradient colors={lang === "Kotlin" ? ["#4B2A9E", "#A97BFF"] : ["#B23A1A", "#FA7343"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ borderRadius: 22, padding: 20, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name={lang === "Kotlin" ? "logo-android" : "logo-apple"} size={28} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800", flex: 1 }}>
            {busy ? "טוען את התוסף…" : sys ? `${lang} רץ בתוך SalaryApp` : "התוסף לא רץ"}
          </Text>
          {busy && <ActivityIndicator color="#fff" />}
        </View>
        <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 15, lineHeight: 21 }}>
          {sys
            ? `${sys.model} · ${sys.system} ${sys.version} · ${sys.processors} ליבות · ${Number(sys.memoryGB).toFixed(1)} GB`
            : "קוד מקומפל שנטען מקובץ, בלי בנייה חדשה של SalaryApp."}
        </Text>
        {status.state === "ok" && status.firstMs != null && (
          <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 13 }}>טעינה וקריאה ראשונה: {fmtMs(status.firstMs)}</Text>
        )}
      </LinearGradient>

      <ErrorCard error={err} />
      {err && (
        <Pressable onPress={probe} style={{ alignSelf: "flex-start", flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: C.card2, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 }}>
          <Icon name="refresh" size={16} color={C.text} />
          <Text style={{ color: C.text, fontSize: 15 }}>לנסות שוב</Text>
        </Pressable>
      )}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {TILES.map((t, i) => (
          <AnimatedView key={t.to} entering="fade" delay={i * 60} style={{ width: "47%", flexGrow: 1 }}>
            <Pressable onPress={() => nav.push(t.to)} style={{ backgroundColor: C.card, borderRadius: 18, padding: 16, gap: 8, minHeight: 128 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.color + "22", alignItems: "center", justifyContent: "center" }}>
                <Icon name={t.icon} size={22} color={t.color} />
              </View>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>{t.title}</Text>
              <Dim style={{ fontSize: 13 }}>{t.text}</Dim>
            </Pressable>
          </AnimatedView>
        ))}
      </View>

      <Card>
        <H>איך זה עובד</H>
        <Dim>1. הקובץ native-lab.salaryplugin נבנה ב־GitHub (Swift לאייפון, Kotlin לאנדרואיד).</Dim>
        <Dim>2. מוסיפים אותו ב"תוספים". SalaryApp שומר אותו ובודק שהוא חתום כמו SalaryApp.</Dim>
        <Dim>3. האפליקציה הזאת קוראת לו עם api.plugin("native-lab", ...), והקוד רץ מקומפל על הטלפון.</Dim>
      </Card>
    </Screen>
  );
}

/* ---------- Live monitor ---------- */
const THERMAL = { nominal: ["רגיל", C.ok], fair: ["חמים", C.warn], serious: ["חם", "#FF8A47"], critical: ["חם מאוד", C.bad], unknown: ["לא ידוע", C.dim] };

function Gauge({ value, color, label, sub, icon }) {
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 6 }}>
      <ProgressRing value={value} size={96} strokeWidth={10} color={color} track={C.line}>
        <Icon name={icon} size={18} color={color} />
        <Text style={{ color: C.text, fontSize: 16, fontWeight: "800" }}>{label}</Text>
      </ProgressRing>
      <Dim style={{ fontSize: 13, textAlign: "center" }}>{sub}</Dim>
    </View>
  );
}

function Monitor() {
  const { call } = useLab();
  const [sys, setSys] = useState(null);
  const [hist, setHist] = useState([]);
  const [err, setErr] = useState(null);
  const [live, setLive] = useState(true);
  const tick = useRef(0);

  useEffect(() => {
    if (!live) return;
    let stop = false;
    const read = async () => {
      try {
        const s = await call("system");
        if (stop) return;
        setSys(s); setErr(null);
        tick.current += 1;
        setHist((h) => [...h, { label: String(tick.current * 2), mem: s.appMemoryMB, bat: Math.max(0, s.battery) * 100 }].slice(-12));
      } catch (e) { if (!stop) setErr(String(e.message || e)); }
    };
    read();
    const t = setInterval(read, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [live]);

  if (!sys) return <Screen>{err ? <ErrorCard error={err} /> : <ActivityIndicator color={C.text} style={{ marginTop: 40 }} />}</Screen>;

  const bat = sys.battery >= 0 ? sys.battery : 0;
  const used = sys.disk && sys.disk.totalGB ? 1 - sys.disk.freeGB / sys.disk.totalGB : 0;
  const [thermText, thermColor] = THERMAL[sys.thermal] || THERMAL.unknown;
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: live ? C.ok : C.dim }} />
        <Dim style={{ flex: 1 }}>{live ? "מתעדכן כל 2 שניות מתוך הקוד המקומפל" : "מושהה"}</Dim>
        <Switch value={live} onValueChange={setLive} />
      </View>
      <ErrorCard error={err} />

      <Card style={{ flexDirection: "row", paddingVertical: 20 }}>
        <Gauge value={bat} color={bat < 0.2 ? C.bad : C.ok} icon={sys.charging ? "flash" : "battery-half"} label={sys.battery >= 0 ? `${Math.round(bat * 100)}%` : "?"} sub={sys.charging ? "בטעינה" : "סוללה"} />
        <Gauge value={used} color={used > 0.9 ? C.bad : C.accent} icon="server" label={`${Math.round(used * 100)}%`} sub={sys.disk ? `${sys.disk.freeGB.toFixed(1)} GB פנויים` : "דיסק"} />
        <Gauge value={sys.activeProcessors / Math.max(1, sys.processors)} color={C.swift} icon="hardware-chip" label={`${sys.activeProcessors}/${sys.processors}`} sub="ליבות פעילות" />
      </Card>

      <View style={{ flexDirection: "row", gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Dim>חום</Dim>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <Icon name="thermometer" size={20} color={thermColor} />
            <Text style={{ color: thermColor, fontSize: 20, fontWeight: "800" }}>{thermText}</Text>
          </View>
        </Card>
        <Card style={{ flex: 1 }}>
          <Dim>חיסכון בסוללה</Dim>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <Icon name={sys.lowPower ? "leaf" : "leaf-outline"} size={20} color={sys.lowPower ? C.warn : C.dim} />
            <Text style={{ color: C.text, fontSize: 20, fontWeight: "800" }}>{sys.lowPower ? "פועל" : "כבוי"}</Text>
          </View>
        </Card>
      </View>

      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <H>הזיכרון של SalaryApp</H>
          <Text style={{ color: C.kotlin, fontSize: 17, fontWeight: "800" }}>{Math.round(sys.appMemoryMB)} MB</Text>
        </View>
        {hist.length > 1 ? <LineChart data={hist.map((p) => ({ label: p.label, value: Math.round(p.mem) }))} color={C.kotlin} height={150} /> : <Dim>אוסף נתונים…</Dim>}
        <Dim style={{ fontSize: 12 }}>שניות מאז שנכנסתם למסך</Dim>
      </Card>

      <Card>
        <H>המכשיר</H>
        {[
          ["דגם", sys.model],
          ["מערכת", `${sys.system} ${sys.version}`],
          ["זיכרון כולל", `${Number(sys.memoryGB).toFixed(1)} GB`],
          ["דלוק כבר", fmtUptime(sys.uptime)],
          ["בהירות מסך", sys.brightness != null ? `${Math.round(sys.brightness * 100)}%` : "—"],
          ["שפת התוסף", sys.language],
        ].map(([k, v]) => (
          <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.line }}>
            <Dim>{k}</Dim>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: "600" }}>{String(v)}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

/* ---------- Benchmark ---------- */
const TESTS = [
  { id: "primes", n: 3000000, title: "מספרים ראשוניים", text: "כמה ראשוניים יש עד 3 מיליון (נפת ארטוסתנס)" },
  { id: "matrix", n: 180, title: "כפל מטריצות", text: "שתי מטריצות 180×180" },
  { id: "mandelbrot", n: 300, title: "מנדלברוט", text: "300×300 נקודות, עד 200 צעדים לנקודה" },
];

function Bench() {
  const { call } = useLab();
  const [res, setRes] = useState({});
  const [running, setRunning] = useState(null);
  const [err, setErr] = useState(null);

  const runOne = async (t) => {
    setRunning(t.id);
    await new Promise((r) => setTimeout(r, 30));
    const t0 = Date.now();
    const jsResult = JS_BENCH[t.id](t.n);
    const jsMs = Date.now() - t0;
    let native = null;
    try { native = await call("bench", { test: t.id, n: t.n }); setErr(null); }
    catch (e) { setErr(String(e.message || e)); }
    setRes((r) => ({ ...r, [t.id]: { jsMs, jsResult, nativeMs: native ? native.ms : null, nativeResult: native ? native.result : null } }));
  };
  const runAll = async () => { for (const t of TESTS) await runOne(t); setRunning(null); };

  const done = TESTS.filter((t) => res[t.id] && res[t.id].nativeMs != null);
  return (
    <Screen>
      <Dim>אותו חישוב בדיוק רץ פעמיים: פעם ב־JavaScript ופעם בקוד המקומפל מהתוסף. התוצאות צריכות להיות זהות, רק הזמן שונה.</Dim>
      <Pressable onPress={runAll} disabled={!!running}
        style={{ flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: C.swift, borderRadius: 16, paddingVertical: 15, opacity: running ? 0.6 : 1 }}>
        {running ? <ActivityIndicator color="#fff" /> : <Icon name="play" size={18} color="#fff" />}
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "800" }}>{running ? "מריץ…" : "להריץ את כל המבחנים"}</Text>
      </Pressable>
      <ErrorCard error={err} />

      {done.length > 0 && (
        <Card>
          <H>זמן (מ״ש), נמוך יותר עדיף</H>
          <BarChart height={170} format={(v) => String(Math.round(v))}
            data={done.flatMap((t) => [
              { label: `${t.title.split(" ")[0]} JS`, value: res[t.id].jsMs, color: C.js },
              { label: "נייטיב", value: res[t.id].nativeMs, color: C.swift },
            ])} />
        </Card>
      )}

      {TESTS.map((t) => {
        const r = res[t.id];
        const speed = r && r.nativeMs ? r.jsMs / Math.max(r.nativeMs, 0.01) : null;
        const same = r && r.nativeResult != null && Math.abs(r.nativeResult - r.jsResult) < 1e-6 * Math.max(1, Math.abs(r.jsResult));
        return (
          <Card key={t.id}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <H>{t.title}</H>
                <Dim style={{ fontSize: 13 }}>{t.text}</Dim>
              </View>
              {running === t.id ? <ActivityIndicator color={C.text} /> : speed && (
                <Text style={{ color: speed >= 1 ? C.ok : C.warn, fontSize: 22, fontWeight: "900" }}>×{speed.toFixed(1)}</Text>
              )}
            </View>
            {r && (
              <View style={{ gap: 4 }}>
                <Dim>JavaScript: {fmtMs(r.jsMs)}</Dim>
                <Dim>נייטיב: {r.nativeMs != null ? fmtMs(r.nativeMs) : "לא רץ"}</Dim>
                {r.nativeResult != null && (
                  <Text style={{ color: same ? C.ok : C.bad, fontSize: 13 }}>{same ? "✓ אותה תוצאה בשני המקרים" : `✗ תוצאה שונה: ${r.jsResult} מול ${r.nativeResult}`}</Text>
                )}
              </View>
            )}
            {!running && (
              <Pressable onPress={async () => { await runOne(t); setRunning(null); }} style={{ alignSelf: "flex-start" }}>
                <Text style={{ color: C.accent, fontSize: 15 }}>{r ? "להריץ שוב" : "להריץ"}</Text>
              </Pressable>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}

/* ---------- Tools ---------- */
const HAPTICS = [
  ["light", "קל"], ["medium", "בינוני"], ["heavy", "חזק"], ["success", "הצלחה"], ["warning", "אזהרה"], ["error", "שגיאה"],
];

function Tools() {
  const { call } = useLab();
  const [torch, setTorch] = useState(false);
  const [level, setLevel] = useState(1);
  const [text, setText] = useState("SalaryApp");
  const [rounds, setRounds] = useState(1);
  const [hash, setHash] = useState(null);
  const [err, setErr] = useState(null);
  const [lastHaptic, setLastHaptic] = useState(null);

  const safe = (f) => async (...a) => { try { setErr(null); await f(...a); } catch (e) { setErr(String(e.message || e)); } };
  const setTorchTo = safe(async (on, lv = level) => {
    const r = await call("torch", { on, level: lv });
    if (r && r.ok === false) throw new Error(r.error);
    setTorch(on); setLevel(lv);
  });
  const buzz = safe(async (style) => { await call("haptic", { style }); setLastHaptic(style); });
  const doHash = safe(async () => setHash(await call("hash", { text, rounds })));

  useEffect(() => () => { if (torch) call("torch", { on: false }).catch(() => {}); }, [torch]);

  return (
    <Screen>
      <ErrorCard error={err} />

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name={torch ? "flashlight" : "flashlight-outline"} size={26} color={torch ? C.warn : C.dim} />
          <View style={{ flex: 1 }}>
            <H>פנס</H>
            <Dim style={{ fontSize: 13 }}>AVCaptureDevice באייפון, CameraManager באנדרואיד</Dim>
          </View>
          <Switch value={torch} onValueChange={(v) => setTorchTo(v)} />
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[0.25, 0.5, 0.75, 1].map((lv) => (
            <Pressable key={lv} onPress={() => setTorchTo(true, lv)}
              style={{ flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: torch && level === lv ? C.warn : C.card2 }}>
              <Text style={{ color: torch && level === lv ? "#1A1200" : C.text, fontWeight: "700" }}>{Math.round(lv * 100)}%</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <H>רטט</H>
        <Dim style={{ fontSize: 13 }}>מנוע הרטט של הטלפון, ישר מהקוד המקומפל</Dim>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {HAPTICS.map(([style, label]) => (
            <Pressable key={style} onPress={() => buzz(style)}
              style={{ width: "31%", flexGrow: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: lastHaptic === style ? C.accent : C.card2 }}>
              <Text style={{ color: C.text, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <H>SHA-256</H>
        <Dim style={{ fontSize: 13 }}>CryptoKit באייפון, MessageDigest באנדרואיד. אפשר לגבב שוב ושוב כדי למדוד מהירות.</Dim>
        <TextInput value={text} onChangeText={setText} autoCapitalize="none" placeholder="טקסט לגיבוב" placeholderTextColor={C.dim}
          style={{ color: C.text, fontSize: 16, backgroundColor: C.card2, borderRadius: 12, padding: 12, textAlign: "left" }} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[1, 1000, 100000].map((n) => (
            <Pressable key={n} onPress={() => setRounds(n)}
              style={{ flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: rounds === n ? C.accent : C.card2 }}>
              <Text style={{ color: C.text, fontWeight: "700" }}>{n === 1 ? "פעם אחת" : `${n.toLocaleString()} פעמים`}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={doHash} style={{ backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, alignItems: "center" }}>
          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>לחשב</Text>
        </Pressable>
        {hash && (
          <AnimatedView entering="fade" style={{ gap: 4 }}>
            <Text selectable style={{ color: C.ok, fontSize: 13, fontFamily: "Courier", textAlign: "left" }}>{hash.hex}</Text>
            <Dim style={{ fontSize: 13 }}>{hash.rounds.toLocaleString()} גיבובים ב־{fmtMs(hash.ms)}</Dim>
          </AnimatedView>
        )}
      </Card>
    </Screen>
  );
}

/* ---------- Log ---------- */
function Log() {
  const { log, clearLog } = useLab();
  const ok = log.filter((l) => l.ok).length;
  const avg = ok ? log.filter((l) => l.ok).reduce((s, l) => s + l.ms, 0) / ok : 0;
  return (
    <Screen>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Card style={{ flex: 1 }}><Dim>קריאות</Dim><Text style={{ color: C.text, fontSize: 24, fontWeight: "800" }}>{log.length}</Text></Card>
        <Card style={{ flex: 1 }}><Dim>הצליחו</Dim><Text style={{ color: C.ok, fontSize: 24, fontWeight: "800" }}>{ok}</Text></Card>
        <Card style={{ flex: 1 }}><Dim>ממוצע</Dim><Text style={{ color: C.text, fontSize: 24, fontWeight: "800" }}>{Math.round(avg)}</Text><Dim style={{ fontSize: 12 }}>מ״ש</Dim></Card>
      </View>
      {log.length === 0 && <Dim>עוד לא היו קריאות לתוסף.</Dim>}
      {log.map((l) => (
        <View key={l.id} style={{ backgroundColor: C.card, borderRadius: 14, padding: 12, gap: 4, borderRightWidth: 4, borderRightColor: l.ok ? C.ok : C.bad }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: "700" }}>{l.method}</Text>
            <Dim style={{ fontSize: 13 }}>{new Date(l.at).toLocaleTimeString("he-IL")} · {fmtMs(l.ms)}</Dim>
          </View>
          <Text style={{ color: C.dim, fontSize: 12, textAlign: "left" }} numberOfLines={2}>{l.summary}</Text>
        </View>
      ))}
    </Screen>
  );
}

export default function App() {
  return (
    <LabProvider>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 44 }}>
        <Stack
          screens={{ home: Home, monitor: Monitor, bench: Bench, tools: Tools, log: Log }}
          tint={C.accent}
          titleStyle={{ color: C.text }}
          backLabel="חזרה"
          options={{
            home: { title: "מעבדה נייטיב" },
            monitor: { title: "מוניטור חי" },
            bench: { title: "מבחן מהירות" },
            tools: { title: "כלים" },
            log: { title: "יומן קריאות", right: LogClear },
          }}
        />
      </View>
    </LabProvider>
  );
}

function LogClear() {
  const { clearLog, log } = useLab();
  if (!log.length) return null;
  return (
    <Pressable onPress={clearLog} hitSlop={10}>
      <Icon name="trash-outline" size={22} color={C.bad} />
    </Pressable>
  );
}
