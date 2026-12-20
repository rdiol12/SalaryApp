import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Modal, Dimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useStore, api, Icon, AnimatedView, TouchArea, Follow } from "salaryapp";

// A game: drag the wallet to catch coins and bills. Tax bills take a life.
const { width: W, height: H } = Dimensions.get("window");
const FIELD = H - 150;
const WALLET = 86;
const KINDS = [
  { kind: "coin", value: 10, icon: "ellipse", color: "#FFC93C", size: 30, odds: 0.55 },
  { kind: "bill", value: 50, icon: "cash", color: "#3DDC97", size: 36, odds: 0.22 },
  { kind: "bonus", value: 200, icon: "diamond", color: "#7CC6FE", size: 34, odds: 0.05 },
  { kind: "tax", value: 0, icon: "skull", color: "#FF5A5F", size: 34, odds: 0.18 },
];
const pick = () => {
  let r = Math.random();
  for (const k of KINDS) { if ((r -= k.odds) <= 0) return k; }
  return KINDS[0];
};

export default function App() {
  const [best, setBest] = useStore("best", 0);
  const [state, setState] = useState("ready"); // ready | play | over
  const [items, setItems] = useState([]);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [pop, setPop] = useState(null);
  const g = useRef({ x: W / 2, items: [], score: 0, lives: 3, t: 0, id: 0 });

  const start = () => {
    g.current = { x: W / 2, items: [], score: 0, lives: 3, t: 0, id: 0 };
    setScore(0); setLives(3); setItems([]); setState("play");
    api.haptic("medium");
  };

  useEffect(() => {
    if (state !== "play") return;
    const timer = setInterval(() => {
      const s = g.current;
      s.t += 1;
      const speed = 5 + s.t / 120; // it gets faster
      if (s.t % Math.max(8, 22 - Math.floor(s.t / 150)) === 0) {
        const k = pick();
        s.items.push({ ...k, id: ++s.id, x: 20 + Math.random() * (W - 60), y: -40, spin: Math.random() * 360 });
      }
      const keep = [];
      for (const it of s.items) {
        it.y += speed * (it.kind === "bonus" ? 1.4 : 1);
        it.spin += 6;
        const caught = it.y > FIELD - 70 && it.y < FIELD - 20 && Math.abs(it.x + it.size / 2 - s.x) < WALLET / 2 + 6;
        if (caught) {
          if (it.kind === "tax") { s.lives -= 1; api.haptic("error"); setPop({ id: it.id, text: "מס!", color: "#FF5A5F", x: it.x }); }
          else { s.score += it.value; api.haptic(it.kind === "bonus" ? "success" : "light"); setPop({ id: it.id, text: "+₪" + it.value, color: it.color, x: it.x }); }
        } else if (it.y < FIELD) keep.push(it);
      }
      s.items = keep;
      setItems(keep.map((i) => ({ ...i })));
      setScore(s.score);
      setLives(s.lives);
      if (s.lives <= 0) {
        setState("over");
        if (s.score > best) { setBest(s.score); api.notify("שיא חדש!", "תפסת ₪" + s.score); }
      }
    }, 40);
    return () => clearInterval(timer);
  }, [state]);

  // The phone moves the wallet with the finger; the game only needs to know where it is.
  const move = (p) => { g.current.x = p.x; };

  return (
    <LinearGradient colors={["#1B1464", "#3A1C71", "#6A3093"]} style={{ flex: 1 }}>
      <View style={{ paddingTop: 58, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View>
          <Text style={{ color: "#C9B8FF", fontSize: 13 }}>נתפס</Text>
          <Text style={{ color: "#fff", fontSize: 34, fontWeight: "900", fontVariant: ["tabular-nums"] }}>₪{score}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {[0, 1, 2].map((i) => <Icon key={i} name={i < lives ? "heart" : "heart-outline"} size={24} color="#FF5A5F" />)}
        </View>
      </View>

      <TouchArea style={{ flex: 1 }} startX={W / 2} every={30} onMove={move}>
        {items.map((it) => (
          <View key={it.id} style={{ position: "absolute", left: it.x, top: it.y, transform: [{ rotate: it.spin + "deg" }] }}>
            {it.kind === "coin" ? (
              <View style={{ width: it.size, height: it.size, borderRadius: it.size / 2, backgroundColor: it.color, borderWidth: 3, borderColor: "#E0A100", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#8A5A00", fontWeight: "900", fontSize: 14 }}>₪</Text>
              </View>
            ) : <Icon name={it.icon} size={it.size} color={it.color} />}
          </View>
        ))}
        {pop ? (
          <AnimatedView key={pop.id} entering="up" style={{ position: "absolute", left: Math.min(pop.x, W - 80), top: FIELD - 140 }}>
            <Text style={{ color: pop.color, fontSize: 24, fontWeight: "900" }}>{pop.text}</Text>
          </AnimatedView>
        ) : null}
        <Follow axis="x" offsetX={-WALLET / 2} style={{ top: FIELD - 64, width: WALLET, height: 52, borderRadius: 16, backgroundColor: "#FFB547", alignItems: "center", justifyContent: "center", borderBottomWidth: 6, borderColor: "#C77A1F" }}>
          <Icon name="wallet" size={30} color="#3A1C71" />
        </Follow>
      </TouchArea>

      <Modal visible={state !== "play"} transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: "rgba(20,8,50,0.7)", alignItems: "center", justifyContent: "center", padding: 30 }}>
          <AnimatedView entering="zoom" style={{ backgroundColor: "#fff", borderRadius: 30, padding: 26, alignItems: "center", gap: 10, alignSelf: "stretch" }}>
            <Icon name={state === "over" ? "trophy" : "game-controller"} size={48} color="#6A3093" />
            <Text style={{ fontSize: 26, fontWeight: "900", color: "#1B1464" }}>{state === "over" ? "נגמר!" : "תופסים משכורת"}</Text>
            <Text style={{ color: "#5B5580", textAlign: "center", lineHeight: 21 }}>
              {state === "over" ? `תפסת ₪${score}. השיא שלך: ₪${Math.max(best, score)}` : "גוררים את הארנק. מטבע ₪10, שטר ₪50, יהלום ₪200. גולגולת היא מס, ולוקחת לב."}
            </Text>
            <Pressable onPress={start} style={{ marginTop: 8, backgroundColor: "#6A3093", borderRadius: 18, paddingVertical: 15, alignSelf: "stretch", alignItems: "center" }}>
              <Text style={{ color: "#fff", fontSize: 19, fontWeight: "800" }}>{state === "over" ? "עוד פעם" : "משחקים"}</Text>
            </Pressable>
          </AnimatedView>
        </View>
      </Modal>
    </LinearGradient>
  );
}
