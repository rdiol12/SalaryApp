import { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useStore, api, Icon, DrawPad } from "salaryapp";

// Draw with a finger. Strokes are kept, so the drawing is there next time.
const INKS = ["#1C1C1E", "#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#007AFF", "#AF52DE"];
const SIZES = [3, 7, 14];

export default function App() {
  const [strokes, setStrokes] = useStore("strokes", []);
  const [ink, setInk] = useState(INKS[5]);
  const [size, setSize] = useState(7);
  const [paper, setPaper] = useStore("paper", "#FFFDF7");
  // The phone draws the line under the finger; the app gets it when it's done.
  const shown = (c) => (c === "#1C1C1E" && paper === "#1C1C1E" ? "#FFFFFF" : c);

  return (
    <View style={{ flex: 1, backgroundColor: "#E9E6DF", paddingTop: 54 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingBottom: 10, gap: 14 }}>
        <Text style={{ flex: 1, fontSize: 24, fontWeight: "900", color: "#1C1C1E" }}>ציור</Text>
        <Pressable onPress={() => { setStrokes(strokes.slice(0, -1)); api.haptic("light"); }} hitSlop={8}><Icon name="arrow-undo" size={24} color="#1C1C1E" /></Pressable>
        <Pressable onPress={() => setPaper(paper === "#FFFDF7" ? "#1C1C1E" : "#FFFDF7")} hitSlop={8}><Icon name="contrast" size={24} color="#1C1C1E" /></Pressable>
        <Pressable onPress={() => { setStrokes([]); api.haptic("warning"); }} hitSlop={8}><Icon name="trash-outline" size={24} color="#FF3B30" /></Pressable>
      </View>

      <View style={{ flex: 1, marginHorizontal: 12, borderRadius: 24, overflow: "hidden", backgroundColor: paper }}>
        <DrawPad style={{ flex: 1 }} strokes={strokes.map((s) => ({ ...s, c: shown(s.c) }))} color={shown(ink)} width={size}
          onStroke={(s) => setStrokes([...strokes, { ...s, c: ink }])} />
        {!strokes.length ? (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <Icon name="brush" size={40} color="#C7C2B8" />
            <Text style={{ color: "#A8A397", marginTop: 8 }}>מציירים עם האצבע</Text>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: 14, paddingBottom: 30 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {INKS.map((c) => (
            <Pressable key={c} onPress={() => setInk(c)}
              style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c, borderWidth: ink === c ? 3 : 0, borderColor: "#FFFFFF", transform: [{ scale: ink === c ? 1.15 : 1 }] }} />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 2, backgroundColor: "#FFFFFF", borderRadius: 18, padding: 3 }}>
          {SIZES.map((w) => (
            <Pressable key={w} onPress={() => setSize(w)} style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: size === w ? "#E9E6DF" : "transparent" }}>
              <View style={{ width: w + 2, height: w + 2, borderRadius: w, backgroundColor: ink }} />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
