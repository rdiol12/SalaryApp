import { useEffect, useState } from "react";
import { View, Text, TextInput, Pressable } from "react-native";
import { swift, kotlin, Icon } from "salaryapp";
import { isIOS, isAndroid } from "./Phone";
// Real SwiftUI on the iPhone, the same way Expo's docs show it.
import { Host as SHost, Form, Section, Toggle, Slider as SSlider, Gauge, Picker, Text as SText, Chart } from "@expo/ui/swift-ui";
import { tag, pickerStyle, gaugeStyle, frame, tint } from "@expo/ui/swift-ui/modifiers";
// Works on both: SwiftUI on the iPhone, Jetpack Compose on Android.
import { Host, Column, Text as UText, Switch as USwitch, Slider as USlider } from "@expo/ui";

const C = { card: "#0F2A25", card2: "#173A33", text: "#E8FFF8", dim: "#8EB8AD", ok: "#3EE0A8", bad: "#FF6B6B", accent: "#2EC4B6", ai: "#FF9AD5" };
const COLORS = { טורקיז: "#2EC4B6", סגול: "#B388FF", כתום: "#FFC15E" };
const err = (e) => String((e && e.message) || e);

const Card = ({ children }) => <View style={{ backgroundColor: C.card, borderRadius: 18, padding: 16, gap: 10 }}>{children}</View>;
const H = ({ children }) => <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{children}</Text>;
const Dim = ({ children, style }) => <Text style={[{ color: C.dim, fontSize: 13, lineHeight: 19 }, style]}>{children}</Text>;
const Mono = ({ children, color }) => <Text selectable style={{ color: color || C.ok, fontSize: 12, fontFamily: "Courier", textAlign: "left" }}>{children}</Text>;
const Btn = ({ title, onPress, color }) => (
  <Pressable onPress={onPress} style={{ backgroundColor: (color || C.accent) + "26", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 }}>
    <Text style={{ color: color || C.accent, fontWeight: "700", textAlign: "center" }}>{title}</Text>
  </Pressable>
);

/* SwiftUI views (Form, Toggle, Slider, Gauge, Picker, Swift Charts) inside the app's screen. */
function SwiftUiCard() {
  const [night, setNight] = useState(true);
  const [level, setLevel] = useState(62);
  const [color, setColor] = useState("טורקיז");
  const week = ["א", "ב", "ג", "ד", "ה", "ו", "ש"].map((d, i) => ({ x: d, y: Math.round((Math.sin(i + level / 20) + 1.4) * 4 * 10) / 10 }));
  if (isIOS()) {
    return (
      <SHost style={{ height: 560, borderRadius: 18, overflow: "hidden" }} colorScheme={night ? "dark" : "light"}>
        <Form>
          <Section title="SwiftUI">
            <Toggle isOn={night} onIsOnChange={setNight} label="מצב לילה" systemImage="moon.fill" />
            <SSlider value={level} min={0} max={100} step={1} onValueChange={setLevel} modifiers={[tint(COLORS[color])]} />
            <Gauge value={level} min={0} max={100} modifiers={[gaugeStyle("linearCapacity"), tint(COLORS[color])]} />
            <Picker label="צבע" selection={color} onSelectionChange={setColor} modifiers={[pickerStyle("segmented")]}>
              {Object.keys(COLORS).map((c) => <SText key={c} modifiers={[tag(c)]}>{c}</SText>)}
            </Picker>
          </Section>
          <Section title="Swift Charts">
            <Chart type="bar" data={week.map((p) => ({ ...p, color: COLORS[color] }))} barStyle={{ cornerRadius: 6 }} animate modifiers={[frame({ height: 200 })]} />
          </Section>
        </Form>
      </SHost>
    );
  }
  if (isAndroid()) {
    return (
      <Host style={{ height: 220 }}>
        <Column spacing={12}>
          <UText fontSize={18} fontWeight="bold">Jetpack Compose</UText>
          <USwitch value={night} onValueChange={setNight} label="מצב לילה" />
          <USlider value={level} min={0} max={100} onValueChange={setLevel} />
          <UText>{"רמה: " + Math.round(level)}</UText>
        </Column>
      </Host>
    );
  }
  return <Dim>SwiftUI ו־Jetpack Compose מופיעים בטלפון, לא בדפדפן.</Dim>;
}

/* CryptoKit: hashes, sealing with a key, signatures. */
function CryptoCard({ onError }) {
  const [text, setText] = useState("משמרת 12.5 שעות, 640 ₪");
  const [hash, setHash] = useState(null);
  const [box, setBox] = useState(null);
  const [opened, setOpened] = useState(null);
  const [sig, setSig] = useState(null);
  const run = (f) => () => f().catch((e) => onError(err(e)));
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Icon name="lock-closed" size={20} color={C.ok} />
        <H>CryptoKit</H>
      </View>
      <Dim>ספרייה של Apple שקיימת רק ב־Swift. SalaryApp מקמפלת אותה פעם אחת, והאפליקציה קוראת לה בשם.</Dim>
      <TextInput value={text} onChangeText={setText} style={{ backgroundColor: C.card2, color: C.text, borderRadius: 12, padding: 12, fontSize: 15 }} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Btn title="SHA-256" onPress={run(async () => setHash((await swift.crypto.sha256(text)).hex))} />
        <Btn title="הצפנה (AES-GCM)" onPress={run(async () => { setOpened(null); setBox(await swift.crypto.seal(text)); })} />
        {box && <Btn title="פתיחה" color={C.ok} onPress={run(async () => setOpened((await swift.crypto.open(box.sealed, box.key)).text))} />}
        <Btn
          title="חתימה (Ed25519)"
          onPress={run(async () => {
            const k = await swift.crypto.signingKey();
            const { signature } = await swift.crypto.sign(k.privateKey, text);
            const good = await swift.crypto.verify(k.publicKey, text, signature);
            const bad = await swift.crypto.verify(k.publicKey, text + "!", signature);
            setSig({ signature, good: good.valid, bad: bad.valid });
          })}
        />
      </View>
      {hash && <Mono>{hash}</Mono>}
      {box && <Mono color={C.dim}>{box.sealed}</Mono>}
      {opened != null && <Dim style={{ color: C.text }}>נפתח: {opened}</Dim>}
      {sig && (
        <Dim style={{ color: C.text }}>
          חתימה תקינה: {sig.good ? "כן" : "לא"} · אחרי שינוי של תו אחד: {sig.bad ? "כן" : "לא"}
        </Dim>
      )}
    </Card>
  );
}

/* Apple Intelligence (Foundation Models): a language model on the phone, no network. */
function AiCard({ onError }) {
  const [status, setStatus] = useState(null);
  const [prompt, setPrompt] = useState("תן לי שלושה רעיונות קצרים לחסוך מהמשכורת החודש");
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { swift.ai.status().then(setStatus, () => setStatus({ available: false, reason: "build" })); }, []);
  const ask = async () => {
    setBusy(true);
    try {
      setAnswer((await swift.ai.respond(prompt, "Answer in Hebrew, short and practical.")).text);
    } catch (e) {
      onError(err(e));
    }
    setBusy(false);
  };
  const reason = !status ? "בודק…" : status.available ? "זמין בטלפון הזה" : status.reason === "iPhoneOnly" ? "רק באייפון" : status.reason === "needsIOS26" ? "צריך iOS 26" : "לא זמין כאן (" + status.reason + ")";
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Icon name="sparkles" size={20} color={C.ai} />
        <H>Apple Intelligence</H>
      </View>
      <Dim>מודל שפה שרץ בתוך הטלפון (Foundation Models, Swift בלבד). בלי אינטרנט.</Dim>
      <Dim style={{ color: status && status.available ? C.ok : C.dim }}>{reason}</Dim>
      <TextInput value={prompt} onChangeText={setPrompt} multiline style={{ backgroundColor: C.card2, color: C.text, borderRadius: 12, padding: 12, fontSize: 15, minHeight: 60 }} />
      <Btn title={busy ? "חושב…" : "שאל"} color={C.ai} onPress={ask} />
      {answer && <Text style={{ color: C.text, fontSize: 15, lineHeight: 22 }}>{answer}</Text>}
    </Card>
  );
}

/* Android: Kotlin functions packed into SalaryApp, by name. */
function KotlinCard({ onError }) {
  const [pkg, setPkg] = useState("kotlin.text");
  const [query, setQuery] = useState("repeat");
  const [found, setFound] = useState(null);
  const [out, setOut] = useState("");
  const run = (job) => () => job().catch((e) => onError(err(e)));
  const search = run(async () => setFound(await kotlin.find(query, { package: pkg, limit: 25 })));
  const demo = run(async () => {
    const twice = await kotlin.fn("kotlin.text.StringsKt", "repeat", "ab", 3);
    const padded = await kotlin.fn("kotlin.text.StringsKt", "padStart", "7", 3, "0");
    // A suspend function: delay(ms) from kotlinx.coroutines.
    const t0 = Date.now();
    await kotlin.suspend("kotlinx.coroutines.DelayKt", "delay", 300);
    setOut(`repeat: ${twice}\npadStart: ${padded}\nsuspend delay: ${Date.now() - t0} ms`);
  });
  return (
    <Card>
      <H>כל פונקציית Kotlin, לפי השם</H>
      <Dim>הטלפון עצמו מוצא את הפונקציה וקורא לה. שום דבר לא עובר קומפילציה.</Dim>
      <Btn title="3 קריאות לדוגמה" onPress={demo} />
      {out ? <Mono>{out}</Mono> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={pkg} onChangeText={setPkg} placeholder="חבילה" placeholderTextColor={C.dim} autoCapitalize="none" style={{ flex: 1, backgroundColor: C.card2, color: C.text, borderRadius: 10, padding: 10, textAlign: "left" }} />
        <TextInput value={query} onChangeText={setQuery} placeholder="מה לחפש" placeholderTextColor={C.dim} autoCapitalize="none" style={{ flex: 1, backgroundColor: C.card2, color: C.text, borderRadius: 10, padding: 10, textAlign: "left" }} />
      </View>
      <Btn title="חפש פונקציות" onPress={search} />
      {found ? <Dim>{found.length ? `נמצאו ${found.length}` : "לא נמצא כלום"}</Dim> : null}
      {(found || []).slice(0, 25).map((f, i) => (
        <View key={i} style={{ backgroundColor: C.card2, borderRadius: 10, padding: 8, gap: 2 }}>
          <Mono color={C.text}>{f.signature}</Mono>
          <Mono color={C.dim}>{f.class}</Mono>
        </View>
      ))}
    </Card>
  );
}

/* Any Swift function by its name, with nothing compiled: find it, say what goes in and out, call it. */
function AnyFnCard({ onError }) {
  const [lib, setLib] = useState("CryptoKit");
  const [query, setQuery] = useState("SHA256");
  const [found, setFound] = useState(null);
  const [out, setOut] = useState("");
  const run = (job) => () => job().catch((e) => onError(err(e)));
  const search = run(async () => setFound(await swift.find(query, { framework: lib, limit: 25 })));
  const demo = run(async () => {
    // swift.auto: plain values. The function's own name says what each one is.
    const upper = await swift.auto("$sSS10uppercasedSSyF", { self: "shalom" }); // String.uppercased()
    const count = await swift.auto("$sSS5countSivg", { self: "שלום לכולם" }); // String.count
    // swift.fn: the app describes the call. max<T: Comparable>(T, T) -> T is generic:
    // its values go by address, then the type and its proof of being Comparable.
    const biggest = await swift.fn("$ss3maxyxx_xtSLRzlF", {
      args: [swift.value("Int", 3, "indirect"), swift.value("Int", 9, "indirect"), swift.meta("Int"), swift.witness("Int", "Comparable")],
      returns: { type: "Int", pass: "indirect" },
    });
    // An async function: Task.sleep(nanoseconds:). The answer comes when Swift is done.
    const t0 = Date.now();
    await swift.fn("$sScTss5NeverORszABRs_rlE5sleep11nanosecondsys6UInt64V_tYaKFZ", { args: [300000000] });
    const slept = Date.now() - t0;
    const size = await swift.type("[String: Int]");
    setOut(`uppercased: ${upper}\ncount: ${count}\nmax(3, 9): ${biggest}\nasync sleep: ${slept} ms\n[String: Int]: ${size ? size.size + " bytes" : "?"}`);
  });
  if (isAndroid()) return <KotlinCard onError={onError} />;
  if (!isIOS()) return <Card><H>כל פונקציית Swift</H><Dim>רק בטלפון: חיפוש וקריאה לפונקציות Swift (באייפון) או Kotlin (באנדרואיד) לפי השם שלהן.</Dim></Card>;
  return (
    <Card>
      <H>כל פונקציית Swift, לפי השם</H>
      <Dim>האייפון עצמו מוצא את הפונקציה וקורא לה. שום דבר לא עובר קומפילציה.</Dim>
      <Btn title="4 קריאות לדוגמה" onPress={demo} />
      {out ? <Mono>{out}</Mono> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={lib} onChangeText={setLib} placeholder="ספרייה" placeholderTextColor={C.dim} autoCapitalize="none" style={{ flex: 1, backgroundColor: C.card2, color: C.text, borderRadius: 10, padding: 10, textAlign: "left" }} />
        <TextInput value={query} onChangeText={setQuery} placeholder="מה לחפש" placeholderTextColor={C.dim} autoCapitalize="none" style={{ flex: 1, backgroundColor: C.card2, color: C.text, borderRadius: 10, padding: 10, textAlign: "left" }} />
      </View>
      <Btn title="חפש פונקציות" onPress={search} />
      {found ? <Dim>{found.length ? `נמצאו ${found.length}` : "לא נמצא כלום"}</Dim> : null}
      {(found || []).slice(0, 25).map((f) => (
        <View key={f.symbol} style={{ backgroundColor: C.card2, borderRadius: 10, padding: 8, gap: 2 }}>
          <Mono color={C.text}>{f.name}</Mono>
          <Mono color={C.dim}>{f.symbol}</Mono>
        </View>
      ))}
    </Card>
  );
}

export function SwiftScreen({ Screen, ErrorBox }) {
  const [error, setError] = useState(null);
  return (
    <Screen>
      <ErrorBox error={error} />
      <SwiftUiCard />
      <CryptoCard onError={setError} />
      <AnyFnCard onError={setError} />
      <AiCard onError={setError} />
    </Screen>
  );
}
