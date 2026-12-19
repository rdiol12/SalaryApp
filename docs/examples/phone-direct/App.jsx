import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, TextInput, Switch, ActivityIndicator } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, useNav, Icon, ProgressRing, AnimatedView, LineChart, NativeView, objc, java } from "salaryapp";
import { phone, isIOS, isAndroid, SUGGESTED, watchMotion, makeNativeView } from "./Phone";
import { SwiftScreen } from "./Swift";

// "ישר לטלפון": calls the phone's own code (Objective-C on iPhone, Java on
// Android) by name, with no plugin and nothing compiled. The first call asks
// once for "direct phone access".

const C = { bg: "#071A17", card: "#0F2A25", card2: "#173A33", line: "#22493F", text: "#E8FFF8", dim: "#8EB8AD", ok: "#3EE0A8", warn: "#FFC15E", bad: "#FF6B6B", accent: "#2EC4B6" };

const why = (msg) => {
  const m = String(msg || "");
  if (/new version|גרסה חדשה|runtime bridge|NativePlugins/i.test(m)) return "הגרסה המותקנת של SalaryApp עוד לא יודעת לקרוא לקוד של הטלפון. צריך בנייה חדשה אחת.";
  if (/אין גישה ישירה|no direct phone access/i.test(m)) return "לא אישרתם לאפליקציה גישה ישירה לטלפון. אפשר להפעיל ב\"האפליקציות שלי\" ← האפליקציה ← הרשאות.";
  if (/רק בטלפון|only works on a phone/i.test(m)) return "זה עובד רק באייפון או באנדרואיד, לא בדפדפן.";
  return null;
};

const Screen = ({ children }) => (
  <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}>{children}</ScrollView>
);
const Card = ({ children, style }) => <View style={[{ backgroundColor: C.card, borderRadius: 18, padding: 16, gap: 10 }, style]}>{children}</View>;
const H = ({ children }) => <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{children}</Text>;
const Dim = ({ children, style }) => <Text style={[{ color: C.dim, fontSize: 14, lineHeight: 20 }, style]}>{children}</Text>;
const Code = ({ children }) => <Text style={{ color: C.ok, fontSize: 12, fontFamily: "Courier", textAlign: "left" }}>{children}</Text>;

function ErrorBox({ error }) {
  if (!error) return null;
  return (
    <Card style={{ backgroundColor: "#2B1A1C", borderWidth: 1, borderColor: "#5A2A2E" }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Icon name="warning" size={20} color={C.bad} />
        <H>לא הצלחתי לקרוא לטלפון</H>
      </View>
      {why(error) && <Text style={{ color: C.text, fontSize: 15, lineHeight: 21 }}>{why(error)}</Text>}
      <Dim style={{ fontSize: 12, textAlign: "left" }}>{error}</Dim>
    </Card>
  );
}

const err = (e) => String((e && e.message) || e);
const fmtUptime = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d} ימים ${h} שע׳` : `${h} שע׳ ${m} דק׳`;
};
const THERM = { nominal: ["רגיל", C.ok], fair: ["חמים", C.warn], serious: ["חם", "#FF8A47"], critical: ["חם מאוד", C.bad], unknown: ["לא ידוע", C.dim] };

/* ---------------- Home: live from the phone's own code ---------------- */
function Home() {
  const nav = useNav();
  const [info, setInfo] = useState(null);
  const [disk, setDisk] = useState(null);
  const [error, setError] = useState(null);
  const [ms, setMs] = useState(null);

  useEffect(() => {
    let stop = false;
    const read = async () => {
      const p = phone();
      if (!p) { setError("זה עובד רק בטלפון"); return; }
      const t0 = Date.now();
      try {
        const [i, d] = await Promise.all([p.info(), disk ? Promise.resolve(disk) : p.disk().catch(() => null)]);
        if (stop) return;
        setInfo(i); if (d) setDisk(d); setMs(Date.now() - t0); setError(null);
      } catch (e) { if (!stop) setError(err(e)); }
    };
    read();
    const t = setInterval(read, 3000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  const lang = isIOS() ? "Objective-C" : isAndroid() ? "Java" : "—";
  const used = disk && disk.totalGB ? 1 - disk.freeGB / disk.totalGB : 0;
  const [thText, thColor] = THERM[(info && info.thermal) || "unknown"] || THERM.unknown;
  return (
    <Screen>
      <LinearGradient colors={["#0B5E55", "#2EC4B6"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 20, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name={isAndroid() ? "logo-android" : "logo-apple"} size={26} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800", flex: 1 }}>{info ? info.model : "ישר לטלפון"}</Text>
          {!info && !error && <ActivityIndicator color="#fff" />}
        </View>
        <Text style={{ color: "rgba(255,255,255,0.9)", fontSize: 15, lineHeight: 21 }}>
          {info ? `${info.system} ${info.version} · ${info.cores} ליבות · ${info.memoryGB.toFixed(1)} GB${info.screen ? " · " + info.screen : ""}` : "קוד של הטלפון עצמו, נקרא לפי שם. בלי קומפילציה ובלי תוסף."}
        </Text>
        {ms != null && <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 13 }}>{lang} · כל הנתונים נקראו ב־{ms} מ״ש · מתעדכן כל 3 שניות</Text>}
      </LinearGradient>

      <ErrorBox error={error} />

      {info && (
        <AnimatedView entering="fade" style={{ gap: 14 }}>
          <Card style={{ flexDirection: "row", justifyContent: "space-around", paddingVertical: 20 }}>
            {[
              { v: info.battery >= 0 ? info.battery : 0, c: info.battery < 0.2 ? C.bad : C.ok, icon: info.charging ? "flash" : "battery-half", label: info.battery >= 0 ? `${Math.round(info.battery * 100)}%` : "?", sub: info.batteryText },
              { v: used, c: C.accent, icon: "server", label: `${Math.round(used * 100)}%`, sub: disk ? `${disk.freeGB.toFixed(1)} GB פנויים` : "דיסק" },
              { v: info.brightness ?? 0, c: C.warn, icon: "sunny", label: info.brightness != null ? `${Math.round(info.brightness * 100)}%` : "אוטו׳", sub: "בהירות" },
            ].map((g) => (
              <View key={g.sub} style={{ alignItems: "center", gap: 6 }}>
                <ProgressRing value={g.v} size={92} strokeWidth={10} color={g.c} track={C.line}>
                  <Icon name={g.icon} size={16} color={g.c} />
                  <Text style={{ color: C.text, fontSize: 16, fontWeight: "800" }}>{g.label}</Text>
                </ProgressRing>
                <Dim style={{ fontSize: 13 }}>{g.sub}</Dim>
              </View>
            ))}
          </Card>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Card style={{ flex: 1 }}>
              <Dim>חום</Dim>
              <Text style={{ color: thColor, fontSize: 20, fontWeight: "800" }}>{thText}</Text>
            </Card>
            <Card style={{ flex: 1 }}>
              <Dim>חיסכון בסוללה</Dim>
              <Text style={{ color: info.lowPower ? C.warn : C.text, fontSize: 20, fontWeight: "800" }}>{info.lowPower ? "פועל" : "כבוי"}</Text>
            </Card>
            <Card style={{ flex: 1 }}>
              <Dim>דלוק כבר</Dim>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: "800" }}>{fmtUptime(info.uptime)}</Text>
            </Card>
          </View>
        </AnimatedView>
      )}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {[
          { to: "controls", icon: "flashlight", title: "שליטה", text: "פנס, בהירות, רטט, מסך דלוק", color: C.warn },
          { to: "live", icon: "pulse", title: "הטלפון מדבר", text: "חיישן תנועה ותצוגה של הטלפון, עם קריאות חזרה", color: "#B388FF" },
          { to: "explorer", icon: "search", title: "חוקר", text: "כל מחלקה של הטלפון, וכל מה שהיא יודעת", color: C.accent },
          { to: "swift", icon: "logo-apple", title: "Swift", text: "SwiftUI, Swift Charts, CryptoKit ו־Apple Intelligence", color: "#FF9AD5" },
        ].map((t) => (
          <Pressable key={t.to} onPress={() => nav.push(t.to)} style={{ width: "47%", flexGrow: 1, backgroundColor: C.card, borderRadius: 18, padding: 16, gap: 8 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.color + "22", alignItems: "center", justifyContent: "center" }}>
              <Icon name={t.icon} size={22} color={t.color} />
            </View>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>{t.title}</Text>
            <Dim style={{ fontSize: 13 }}>{t.text}</Dim>
          </Pressable>
        ))}
      </View>

      <Card>
        <H>הקוד שעושה את זה</H>
        <Code>{isAndroid()
          ? 'const ctx = await java.context();\nconst bm = await ctx.getSystemService("batterymanager");\nawait bm.getIntProperty(4); // %'
          : "const dev = await objc.UIDevice.currentDevice();\nawait dev.setBatteryMonitoringEnabled(true);\nawait dev.batteryLevel(); // 0.73"}</Code>
        <Dim style={{ fontSize: 13 }}>שם במקום קו תחתון הוא נקודתיים ב־Objective-C: setTorchModeOnWithLevel_error_ הוא setTorchModeOnWithLevel:error:</Dim>
      </Card>
    </Screen>
  );
}

/* ---------------- Controls ---------------- */
function Controls() {
  const [error, setError] = useState(null);
  const [torch, setTorch] = useState(false);
  const [level, setLevel] = useState(1);
  const [bright, setBright] = useState(null);
  const [awake, setAwake] = useState(false);
  const [last, setLast] = useState(null);
  const run = (f) => async (...a) => { try { setError(null); await f(...a); } catch (e) { setError(err(e)); } };
  const p = phone();

  const setTorchTo = run(async (on, lv = level) => { await p.torch(on, lv); setTorch(on); setLevel(lv); });
  const setBrightTo = run(async (v) => { await p.setBrightness(v); setBright(v); });
  const buzz = run(async (s) => { await p.haptic(s); setLast(s); });
  const awakeTo = run(async (v) => { await p.keepAwake(v); setAwake(v); });

  useEffect(() => () => { if (p) { p.torch(false, 1).catch(() => {}); p.keepAwake(false).catch(() => {}); } }, []);
  if (!p) return <Screen><ErrorBox error="זה עובד רק בטלפון" /></Screen>;

  const Seg = ({ items, value, onPick, color }) => (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {items.map(([v, label]) => (
        <Pressable key={label} onPress={() => onPick(v)} style={{ flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: "center", backgroundColor: value === v ? color : C.card2 }}>
          <Text style={{ color: value === v ? "#04201B" : C.text, fontWeight: "700" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <Screen>
      <ErrorBox error={error} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name={torch ? "flashlight" : "flashlight-outline"} size={26} color={torch ? C.warn : C.dim} />
          <View style={{ flex: 1 }}>
            <H>פנס</H>
            <Dim style={{ fontSize: 13 }}>{isAndroid() ? "CameraManager.setTorchMode" : "AVCaptureDevice setTorchModeOnWithLevel:error:"}</Dim>
          </View>
          <Switch value={torch} onValueChange={(v) => setTorchTo(v)} />
        </View>
        {isIOS() && <Seg items={[[0.1, "10%"], [0.4, "40%"], [0.7, "70%"], [1, "100%"]]} value={torch ? level : null} onPick={(lv) => setTorchTo(true, lv)} color={C.warn} />}
      </Card>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="sunny" size={24} color={C.warn} />
          <View style={{ flex: 1 }}>
            <H>בהירות מסך</H>
            <Dim style={{ fontSize: 13 }}>{isAndroid() ? "Window.setAttributes(screenBrightness)" : "UIScreen setBrightness:"}</Dim>
          </View>
        </View>
        <Seg items={[[0.05, "5%"], [0.3, "30%"], [0.6, "60%"], [1, "100%"]]} value={bright} onPick={setBrightTo} color={C.warn} />
      </Card>

      <Card>
        <H>רטט</H>
        <Dim style={{ fontSize: 13 }}>{isAndroid() ? "Vibrator + VibrationEffect" : "UIImpactFeedbackGenerator / UINotificationFeedbackGenerator"}</Dim>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[["light", "קל"], ["medium", "בינוני"], ["heavy", "חזק"], ["success", "הצלחה"], ["warning", "אזהרה"], ["error", "שגיאה"]].map(([s, l]) => (
            <Pressable key={s} onPress={() => buzz(s)} style={{ width: "31%", flexGrow: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: last === s ? C.accent : C.card2 }}>
              <Text style={{ color: C.text, fontWeight: "700" }}>{l}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon name="phone-portrait" size={24} color={C.accent} />
        <View style={{ flex: 1 }}>
          <H>המסך לא נכבה</H>
          <Dim style={{ fontSize: 13 }}>{isAndroid() ? "FLAG_KEEP_SCREEN_ON" : "UIApplication setIdleTimerDisabled:"}</Dim>
        </View>
        <Switch value={awake} onValueChange={awakeTo} />
      </Card>
    </Screen>
  );
}

/* ---------------- Live: the phone calls the app back ---------------- */
function Live() {
  const [error, setError] = useState(null);
  const [motion, setMotion] = useState(null);
  const [hist, setHist] = useState([]);
  const [view, setView] = useState(null);
  const [events, setEvents] = useState([]);

  useEffect(() => {
    let stop = null;
    let gone = false;
    watchMotion((s) => {
      if (gone) return;
      setMotion(s);
      setHist((h) => [...h.slice(-19), Math.sqrt(s.x * s.x + s.y * s.y + s.z * s.z)]);
    }).then((f) => { if (gone) f(); else stop = f; }, (e) => setError(err(e)));
    makeNativeView((text) => !gone && setEvents((l) => [text, ...l].slice(0, 5))).then((v) => !gone && setView(v), (e) => setError(err(e)));
    return () => { gone = true; if (stop) stop(); };
  }, []);

  const tilt = motion ? { x: Math.max(-1, Math.min(1, motion.x)), y: Math.max(-1, Math.min(1, motion.y)) } : { x: 0, y: 0 };
  return (
    <Screen>
      <ErrorBox error={error} />
      <Card>
        <H>חיישן תנועה</H>
        <Dim style={{ fontSize: 13 }}>{isAndroid() ? "SensorEventListener, דרך java.proxy" : "CMMotionManager עם block, דרך objc.block"}: הטלפון קורא לאפליקציה כ־10 פעמים בשנייה.</Dim>
        <View style={{ height: 170, borderRadius: 14, backgroundColor: C.card2, alignItems: "center", justifyContent: "center" }}>
          <View style={{ position: "absolute", width: 1, height: "100%", backgroundColor: C.line }} />
          <View style={{ position: "absolute", height: 1, width: "100%", backgroundColor: C.line }} />
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "#B388FF", transform: [{ translateX: tilt.x * 120 }, { translateY: -tilt.y * 70 }] }} />
        </View>
        {motion && <Code>{`x ${motion.x.toFixed(2)}  y ${motion.y.toFixed(2)}  z ${motion.z.toFixed(2)}  (g)`}</Code>}
        {hist.length > 2 && <LineChart data={hist.map((v, i) => ({ label: i % 5 === 0 ? String(i) : "", value: Math.round(v * 100) / 100 }))} color="#B388FF" height={110} />}
      </Card>
      <Card>
        <H>{isAndroid() ? "לוח שנה של אנדרואיד" : "מפה של Apple"}</H>
        <Dim style={{ fontSize: 13 }}>{isAndroid() ? "android.widget.CalendarView, עם מאזין לבחירת יום" : "MKMapView מ־MapKit, עם נעץ ו־delegate שמספר כשהמפה זזה"}</Dim>
        {view ? <NativeView object={view} style={{ height: 320, borderRadius: 14, overflow: "hidden" }} /> : <ActivityIndicator color={C.text} />}
        {events.map((e, i) => <Dim key={i} style={{ fontSize: 13, opacity: 1 - i * 0.15 }}>{e}</Dim>)}
      </Card>
    </Screen>
  );
}

/* ---------------- Swift-only parts of iOS (see Swift.jsx) ---------------- */
const Swift = () => <SwiftScreen Screen={Screen} ErrorBox={ErrorBox} />;

/* ---------------- Explorer: any class, any method ---------------- */
function Explorer() {
  const nav = useNav();
  const [name, setName] = useState(isAndroid() ? "android.os.Build" : "UIDevice");
  const list = SUGGESTED[isAndroid() ? "android" : "ios"];
  return (
    <Screen>
      <Dim>כותבים שם של מחלקה ורואים את כל מה שהיא יודעת לעשות. פעולה בלי פרמטרים אפשר להריץ בלחיצה, ואם היא מחזירה אובייקט ממשיכים לחקור אותו.</Dim>
      <Card>
        <TextInput value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} placeholder="שם מחלקה" placeholderTextColor={C.dim}
          style={{ color: C.text, fontSize: 17, backgroundColor: C.card2, borderRadius: 12, padding: 12, textAlign: "left" }} />
        <Pressable onPress={() => name.trim() && nav.push("cls", { name: name.trim() })} style={{ backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, alignItems: "center" }}>
          <Text style={{ color: "#04201B", fontSize: 16, fontWeight: "800" }}>לחקור</Text>
        </Pressable>
      </Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {list.map((c) => (
          <Pressable key={c} onPress={() => nav.push("cls", { name: c })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: C.card2 }}>
            <Text style={{ color: C.text, fontSize: 14 }}>{c.replace(/^(android|java)\./, "")}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

// A method that can run with a tap: no arguments.
const noArgs = (m) => (isAndroid() ? /\(\)/.test(m) : !m.includes(":"));
const methodName = (m) => (isAndroid() ? m.slice(0, m.indexOf("(")) : m);

function Value({ value, onOpen }) {
  if (value && value.__isHandle) {
    return (
      <Pressable onPress={() => onOpen(value)} style={{ backgroundColor: C.card2, borderRadius: 12, padding: 12, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="cube" size={16} color={C.accent} />
          <Text style={{ color: C.accent, fontSize: 15, fontWeight: "700", flex: 1 }}>{value.className}</Text>
          <Icon name="chevron-back" size={16} color={C.dim} />
        </View>
        {!!value.description && <Dim style={{ fontSize: 12, textAlign: "left" }} numberOfLines={3}>{value.description}</Dim>}
      </Pressable>
    );
  }
  if (Array.isArray(value)) {
    return <View style={{ gap: 6 }}>{value.slice(0, 30).map((v, i) => <Value key={i} value={v} onOpen={onOpen} />)}</View>;
  }
  return <Code>{value === undefined ? "" : JSON.stringify(value, null, 2)}</Code>;
}

function Browser({ subject, isClass, title }) {
  const nav = useNav();
  const [info, setInfo] = useState(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    subject.methods().then(setInfo, (e) => setError(err(e)));
  }, []);

  const run = async (m) => {
    setBusy(m); setError(null);
    const t0 = Date.now();
    try {
      const v = await subject.call(isAndroid() ? methodName(m) : m);
      setResult({ m, v, ms: Date.now() - t0 });
    } catch (e) { setError(err(e)); }
    setBusy(null);
  };

  const groups = useMemo(() => {
    if (!info) return [];
    const f = (arr) => arr.filter((m) => !q || m.toLowerCase().includes(q.toLowerCase()));
    return isClass
      ? [["פעולות של המחלקה", f(info.classMethods), true], ["פעולות של אובייקט", f(info.instanceMethods), false], ["מאפיינים", f(info.properties), false]]
      : [["פעולות", f(info.instanceMethods), true], ["מאפיינים", f(info.properties), false]];
  }, [info, q]);

  return (
    <Screen>
      <ErrorBox error={error} />
      {info && <Dim>{title} יורש מ־{info.superclass || "—"} · {info.classMethods.length + info.instanceMethods.length} פעולות</Dim>}
      {result && (
        <AnimatedView entering="fade">
          <Card style={{ borderWidth: 1, borderColor: C.accent }}>
            <Dim style={{ fontSize: 13, textAlign: "left" }}>{result.m} · {result.ms} מ״ש</Dim>
            <Value value={result.v} onOpen={(h) => nav.push("obj", { handle: h })} />
          </Card>
        </AnimatedView>
      )}
      <TextInput value={q} onChangeText={setQ} autoCapitalize="none" placeholder="חיפוש" placeholderTextColor={C.dim}
        style={{ color: C.text, fontSize: 16, backgroundColor: C.card, borderRadius: 12, padding: 12, textAlign: "left" }} />
      {!info && !error && <ActivityIndicator color={C.text} />}
      {groups.map(([label, items, callable]) => items.length > 0 && (
        <Card key={label} style={{ gap: 2 }}>
          <H>{label} ({items.length})</H>
          {items.slice(0, 150).map((m) => {
            const can = callable && noArgs(m) && !/^(init|dealloc|release|retain|autorelease|new|alloc|copy|mutableCopy|wait|notify)/.test(methodName(m));
            return (
              <Pressable key={m} disabled={!can || !!busy} onPress={() => run(m)}
                style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7, borderTopWidth: 1, borderTopColor: C.line, gap: 8 }}>
                {busy === m ? <ActivityIndicator size="small" color={C.accent} /> : <Icon name={can ? "play-circle" : "ellipse-outline"} size={16} color={can ? C.accent : C.line} />}
                <Text style={{ color: can ? C.text : C.dim, fontSize: 13, fontFamily: "Courier", flex: 1, textAlign: "left" }} numberOfLines={2}>{m}</Text>
              </Pressable>
            );
          })}
          {items.length > 150 && <Dim style={{ fontSize: 12 }}>ועוד {items.length - 150}… חפשו כדי לצמצם</Dim>}
        </Card>
      ))}
    </Screen>
  );
}

function ClassScreen({ params }) {
  const bridge = isAndroid() ? java : objc;
  return <Browser subject={bridge.cls(params.name)} isClass title={params.name} />;
}
function ObjectScreen({ params }) {
  return <Browser subject={params.handle} isClass={false} title={params.handle.className} />;
}

export default function App() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 44 }}>
      <Stack
        screens={{ home: Home, controls: Controls, live: Live, swift: Swift, explorer: Explorer, cls: ClassScreen, obj: ObjectScreen }}
        tint={C.accent}
        titleStyle={{ color: C.text }}
        backLabel="חזרה"
        options={{
          home: { title: "ישר לטלפון" },
          controls: { title: "שליטה" },
          live: { title: "הטלפון מדבר" },
          swift: { title: "Swift" },
          explorer: { title: "חוקר" },
          cls: { title: (p) => p.name.replace(/^(android|java)\./, "") },
          obj: { title: (p) => p.handle.className },
        }}
      />
    </View>
  );
}
