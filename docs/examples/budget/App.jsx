import { useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, Modal } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, useStore, api, Stack, useNav, Icon, ProgressRing, BarChart, AnimatedView } from "salaryapp";
import _ from "lodash";

const KINDS = {
  "אוכל": { icon: "fast-food", color: "#FF9500" },
  "דלק": { icon: "car-sport", color: "#5856D6" },
  "בית": { icon: "home", color: "#34C759" },
  "בילוי": { icon: "musical-notes", color: "#FF2D55" },
  "אחר": { icon: "ellipsis-horizontal", color: "#8E8E93" },
};
const SEED = [
  { id: 1, kind: "אוכל", amount: 640, note: "סופר" },
  { id: 2, kind: "דלק", amount: 380, note: "" },
  { id: 3, kind: "בית", amount: 1450, note: "חשבונות" },
  { id: 4, kind: "בילוי", amount: 220, note: "סרט" },
  { id: 5, kind: "אוכל", amount: 210, note: "מסעדה" },
];

function Home() {
  const nav = useNav();
  const data = useData();
  const [items, setItems] = useStore("expenseList", SEED);
  const [adding, setAdding] = useState(false);
  const net = Math.max(1, Math.round(data.month.net));
  const spent = _.sumBy(items, "amount");
  const left = net - spent;
  const byKind = _.groupBy(items, "kind");
  const kinds = Object.keys(KINDS).filter((k) => byKind[k]);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 }}>
        <LinearGradient colors={["#FF9500", "#FF5E3A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ borderRadius: 28, padding: 20, flexDirection: "row", alignItems: "center", gap: 18, marginTop: 4 }}>
          <ProgressRing value={spent / net} size={118} strokeWidth={12} color="#fff" track="rgba(255,255,255,0.3)">
            <Text style={{ color: "#fff", fontSize: 24, fontWeight: "800" }}>{Math.round((spent / net) * 100)}%</Text>
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 15 }}>נשאר מהנטו</Text>
            <Text style={{ color: "#fff", fontSize: 34, fontWeight: "800" }}>₪{left.toLocaleString()}</Text>
            <Text style={{ color: "rgba(255,255,255,0.9)" }}>הוצאתי ₪{spent.toLocaleString()} מתוך ₪{net.toLocaleString()}</Text>
          </View>
        </LinearGradient>

        <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 16, gap: 8 }}>
          <Text style={{ fontSize: 17, fontWeight: "700" }}>לפי סוג</Text>
          <BarChart data={kinds.map((k) => ({ label: k, value: _.sumBy(byKind[k], "amount"), color: KINDS[k].color }))} height={140} />
        </View>

        {kinds.map((k) => {
          const sum = _.sumBy(byKind[k], "amount");
          return (
            <AnimatedView key={k} entering="up" layout>
              <Pressable onPress={() => nav.push("kind", { kind: k })}
                style={{ backgroundColor: "#fff", borderRadius: 18, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: KINDS[k].color, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={KINDS[k].icon} size={22} color="#fff" />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: 17, fontWeight: "700" }}>{k}</Text>
                    <Text style={{ fontSize: 17, fontWeight: "700" }}>₪{sum.toLocaleString()}</Text>
                  </View>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: "#F2F2F7", overflow: "hidden" }}>
                    <View style={{ height: 6, width: Math.min(100, (sum / net) * 100) + "%", backgroundColor: KINDS[k].color }} />
                  </View>
                </View>
              </Pressable>
            </AnimatedView>
          );
        })}
      </ScrollView>

      <Pressable onPress={() => setAdding(true)}
        style={{ position: "absolute", bottom: 28, left: 24, flexDirection: "row", gap: 6, backgroundColor: "#FF5E3A", borderRadius: 30, paddingHorizontal: 22, height: 58, alignItems: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10 }}>
        <Icon name="add" size={26} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "700" }}>הוצאה</Text>
      </Pressable>

      <AddExpense visible={adding} onClose={() => setAdding(false)}
        onAdd={(e) => { setItems([...items, e]); setAdding(false); api.haptic("success"); }} />
    </View>
  );
}

function AddExpense({ visible, onClose, onAdd }) {
  const [kind, setKind] = useState("אוכל");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const save = () => {
    const n = Number(amount);
    if (!n) return;
    onAdd({ id: Date.now(), kind, amount: n, note });
    setAmount("");
    setNote("");
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: "#F2F2F7", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 14 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", textAlign: "center" }}>הוצאה חדשה</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {Object.keys(KINDS).map((k) => (
              <Pressable key={k} onPress={() => setKind(k)}
                style={{ alignItems: "center", gap: 4, padding: 10, borderRadius: 16, width: 60, backgroundColor: kind === k ? KINDS[k].color : "#fff" }}>
                <Icon name={KINDS[k].icon} size={22} color={kind === k ? "#fff" : KINDS[k].color} />
                <Text style={{ fontSize: 12, color: kind === k ? "#fff" : "#3C3C43" }}>{k}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={amount} onChangeText={setAmount} placeholder="₪0" keyboardType="numeric"
            style={{ backgroundColor: "#fff", borderRadius: 16, padding: 16, fontSize: 32, fontWeight: "800", textAlign: "center" }} />
          <TextInput value={note} onChangeText={setNote} placeholder="על מה?"
            style={{ backgroundColor: "#fff", borderRadius: 16, padding: 14, fontSize: 17 }} />
          <Pressable onPress={save} style={{ backgroundColor: KINDS[kind].color, borderRadius: 16, padding: 16, alignItems: "center" }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>הוספה</Text>
          </Pressable>
          <Pressable onPress={onClose} style={{ alignSelf: "center", padding: 6 }}>
            <Text style={{ color: "#8E8E93", fontSize: 16 }}>ביטול</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function KindScreen({ params }) {
  const [items, setItems] = useStore("expenseList", SEED);
  const list = items.filter((e) => e.kind === params.kind);
  const k = KINDS[params.kind];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
      <View style={{ backgroundColor: k.color, borderRadius: 24, padding: 20, alignItems: "center", gap: 6 }}>
        <Icon name={k.icon} size={36} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 36, fontWeight: "800" }}>₪{_.sumBy(list, "amount").toLocaleString()}</Text>
        <Text style={{ color: "rgba(255,255,255,0.9)" }}>{list.length} הוצאות</Text>
      </View>
      {list.map((e) => (
        <AnimatedView key={e.id} layout style={{ backgroundColor: "#fff", borderRadius: 16, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ flex: 1, fontSize: 17 }}>{e.note || params.kind}</Text>
          <Text style={{ fontSize: 17, fontWeight: "700" }}>₪{e.amount}</Text>
          <Pressable onPress={() => setItems(items.filter((x) => x.id !== e.id))} hitSlop={10}>
            <Icon name="trash-outline" size={20} color="#FF3B30" />
          </Pressable>
        </AnimatedView>
      ))}
    </ScrollView>
  );
}

export default function App() {
  return (
    <Stack
      screens={{ home: Home, kind: KindScreen }}
      options={{ home: { title: "תקציב החודש" }, kind: { title: (p) => p.kind } }}
      tint="#FF5E3A"
    />
  );
}
