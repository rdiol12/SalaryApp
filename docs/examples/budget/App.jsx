import { useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView } from "react-native";
import { useData, useStore, api } from "salaryapp";
import _ from "lodash";

const KINDS = ["אוכל", "דלק", "בית", "בילוי", "אחר"];
const COLORS = { "אוכל": "#FF9500", "דלק": "#5856D6", "בית": "#34C759", "בילוי": "#FF2D55", "אחר": "#8E8E93" };

export default function App() {
  const data = useData();
  const [items, setItems] = useStore("expenses", [
    { kind: "אוכל", amount: 640 }, { kind: "דלק", amount: 380 }, { kind: "בית", amount: 1450 }, { kind: "בילוי", amount: 220 },
  ]);
  const [kind, setKind] = useState("אוכל");
  const [amount, setAmount] = useState("");
  const net = Math.round(data.month.net);
  const spent = _.sumBy(items, "amount");
  const left = net - spent;
  const byKind = _.groupBy(items, "kind");

  const add = () => {
    const n = Number(amount);
    if (!n) return;
    setItems([...items, { kind, amount: n }]);
    setAmount("");
    api.haptic("light");
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
      <Text style={{ fontSize: 28, fontWeight: "800", marginTop: 24 }}>📊 תקציב החודש</Text>
      <View style={{ backgroundColor: "#fff", borderRadius: 18, padding: 18, gap: 6 }}>
        <Text style={{ color: "#8E8E93" }}>נשאר מהמשכורת</Text>
        <Text style={{ fontSize: 36, fontWeight: "800", color: left >= 0 ? "#34C759" : "#FF3B30" }}>₪{left.toLocaleString()}</Text>
        <View style={{ height: 12, borderRadius: 6, backgroundColor: "#F2F2F7", flexDirection: "row", overflow: "hidden" }}>
          {KINDS.filter((k) => byKind[k]).map((k) => (
            <View key={k} style={{ width: (100 * _.sumBy(byKind[k], "amount")) / Math.max(net, spent) + "%", backgroundColor: COLORS[k] }} />
          ))}
        </View>
        <Text style={{ color: "#8E8E93" }}>הוצאות ₪{spent.toLocaleString()} מתוך נטו ₪{net.toLocaleString()}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {KINDS.map((k) => (
          <Pressable key={k} onPress={() => setKind(k)}
            style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: kind === k ? COLORS[k] : "#fff" }}>
            <Text style={{ color: kind === k ? "#fff" : "#000", fontWeight: "600" }}>{k}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <TextInput value={amount} onChangeText={setAmount} placeholder="סכום" keyboardType="numeric"
          style={{ flex: 1, flexBasis: 0, minWidth: 0, backgroundColor: "#fff", borderRadius: 14, padding: 14, fontSize: 17 }} />
        <Pressable onPress={add} style={{ backgroundColor: COLORS[kind], borderRadius: 14, paddingHorizontal: 22, justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 17 }}>הוספה</Text>
        </Pressable>
      </View>
      {KINDS.filter((k) => byKind[k]).map((k) => (
        <View key={k} style={{ backgroundColor: "#fff", borderRadius: 14, padding: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS[k] }} />
            <Text style={{ fontSize: 16, fontWeight: "600" }}>{k}</Text>
          </View>
          <Text style={{ fontSize: 16, fontWeight: "700" }}>₪{_.sumBy(byKind[k], "amount").toLocaleString()}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
