import { useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, Modal, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, useStore, api, Stack, useNav, Icon, LineChart, AnimatedView } from "salaryapp";
import dayjs from "dayjs";
import Stat from "./Stat";

const SEED = [
  { id: 1, amount: 120, date: "2026-12-02", note: "ערב שישי" },
  { id: 2, amount: 80, date: "2026-12-05", note: "" },
  { id: 3, amount: 150, date: "2026-12-09", note: "אירוע" },
  { id: 4, amount: 95, date: "2026-12-12", note: "" },
  { id: 5, amount: 210, date: "2026-12-16", note: "חג" },
];

function Home() {
  const nav = useNav();
  const data = useData();
  const [tips, setTips] = useStore("tipList", SEED);
  const [adding, setAdding] = useState(false);
  const total = tips.reduce((a, t) => a + t.amount, 0);
  const avg = tips.length ? Math.round(total / tips.length) : 0;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
        <LinearGradient colors={["#34C759", "#0E9F6E"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroTop}>
            <Text style={styles.heroTitle}>הטיפים שלי</Text>
            <Icon name="sparkles" size={24} color="#fff" />
          </View>
          <Text style={styles.heroLabel}>טיפים החודש</Text>
          <Text style={styles.heroBig}>₪{total.toLocaleString()}</Text>
          <Text style={styles.heroSub}>נטו + טיפים: ₪{Math.round(data.month.net + total).toLocaleString()}</Text>
        </LinearGradient>

        <View style={styles.row}>
          <Stat icon="cash-outline" label="ממוצע לטיפ" value={"₪" + avg} color="#34C759" />
          <Stat icon="receipt-outline" label="טיפים" value={String(tips.length)} color="#007AFF" />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>מגמה</Text>
          <LineChart data={tips.slice(-7).map((t) => ({ label: dayjs(t.date).format("D/M"), value: t.amount }))} color="#34C759" height={150} />
        </View>

        <Text style={styles.section}>אחרונים</Text>
        {tips.slice().reverse().map((t) => (
          <AnimatedView key={t.id} entering="up" layout>
            <Pressable style={styles.item} onPress={() => nav.push("tip", { id: t.id })}>
              <View style={styles.itemIcon}><Icon name="wallet" size={20} color="#34C759" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemText}>₪{t.amount}</Text>
                <Text style={styles.itemSub}>{dayjs(t.date).format("DD/MM")}{t.note ? " · " + t.note : ""}</Text>
              </View>
              <Icon name="chevron-back" size={18} color="#C7C7CC" />
            </Pressable>
          </AnimatedView>
        ))}
      </ScrollView>

      <Pressable style={styles.fab} onPress={() => setAdding(true)}>
        <Icon name="add" size={32} color="#fff" />
      </Pressable>

      <AddTip visible={adding} onClose={() => setAdding(false)} onAdd={(tip) => { setTips([...tips, tip]); setAdding(false); api.haptic("success"); }} />
    </View>
  );
}

function AddTip({ visible, onClose, onAdd }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const save = () => {
    const n = Number(amount);
    if (!n) return;
    onAdd({ id: Date.now(), amount: n, note, date: dayjs().format("YYYY-MM-DD") });
    setAmount("");
    setNote("");
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetBack}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>טיפ חדש</Text>
          <TextInput style={styles.amount} value={amount} onChangeText={setAmount} placeholder="₪0" keyboardType="numeric" />
          <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="הערה (לא חובה)" />
          <Pressable style={styles.save} onPress={save}>
            <Icon name="checkmark" size={22} color="#fff" />
            <Text style={styles.saveText}>שמירה</Text>
          </Pressable>
          <Pressable onPress={onClose} style={{ alignSelf: "center", padding: 8 }}>
            <Text style={{ color: "#8E8E93", fontSize: 16 }}>ביטול</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function TipScreen({ params }) {
  const nav = useNav();
  const [tips, setTips] = useStore("tipList", SEED);
  const tip = tips.find((t) => t.id === params.id);
  if (!tip) return null;
  const share = Math.round((tip.amount / Math.max(1, tips.reduce((a, t) => a + t.amount, 0))) * 100);
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
      <View style={[styles.card, { alignItems: "center", gap: 6, paddingVertical: 28 }]}>
        <View style={[styles.itemIcon, { width: 64, height: 64, borderRadius: 32 }]}><Icon name="wallet" size={32} color="#34C759" /></View>
        <Text style={{ fontSize: 44, fontWeight: "800" }}>₪{tip.amount}</Text>
        <Text style={styles.itemSub}>{dayjs(tip.date).format("DD/MM/YYYY")}</Text>
        {tip.note ? <Text style={{ fontSize: 17 }}>{tip.note}</Text> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.itemSub}>חלק מכל הטיפים החודש</Text>
        <View style={styles.track}><View style={[styles.fill, { width: share + "%" }]} /></View>
        <Text style={{ fontWeight: "700" }}>{share}%</Text>
      </View>
      <Pressable style={[styles.save, { backgroundColor: "#FF3B30" }]} onPress={() => { setTips(tips.filter((t) => t.id !== tip.id)); nav.back(); }}>
        <Icon name="trash-outline" size={20} color="#fff" />
        <Text style={styles.saveText}>מחיקה</Text>
      </Pressable>
    </ScrollView>
  );
}

export default function App() {
  return (
    <Stack
      screens={{ home: Home, tip: TipScreen }}
      options={{ home: { header: false }, tip: { title: "פרטי הטיפ" } }}
      tint="#0E9F6E"
    />
  );
}

const styles = StyleSheet.create({
  hero: { margin: 16, marginTop: 52, borderRadius: 28, padding: 22, gap: 4 },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  heroTitle: { color: "#fff", fontSize: 24, fontWeight: "800" },
  heroLabel: { color: "rgba(255,255,255,0.85)", fontSize: 15 },
  heroBig: { color: "#fff", fontSize: 46, fontWeight: "800" },
  heroSub: { color: "rgba(255,255,255,0.9)", fontSize: 15 },
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16 },
  card: { backgroundColor: "#fff", borderRadius: 20, padding: 16, gap: 10, marginHorizontal: 16, marginTop: 12 },
  cardTitle: { fontSize: 17, fontWeight: "700" },
  section: { fontSize: 20, fontWeight: "800", marginHorizontal: 20, marginTop: 20, marginBottom: 4 },
  item: { backgroundColor: "#fff", borderRadius: 18, padding: 14, marginHorizontal: 16, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 12 },
  itemIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#E8F8EE", alignItems: "center", justifyContent: "center" },
  itemText: { fontSize: 18, fontWeight: "700" },
  itemSub: { color: "#8E8E93", fontSize: 14 },
  fab: { position: "absolute", bottom: 28, left: 24, width: 64, height: 64, borderRadius: 32, backgroundColor: "#0E9F6E", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  sheetBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#F2F2F7", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 12 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: "#C7C7CC" },
  sheetTitle: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  amount: { backgroundColor: "#fff", borderRadius: 16, padding: 16, fontSize: 34, fontWeight: "800", textAlign: "center" },
  input: { backgroundColor: "#fff", borderRadius: 16, padding: 14, fontSize: 17 },
  save: { flexDirection: "row", gap: 8, backgroundColor: "#0E9F6E", borderRadius: 16, padding: 16, alignItems: "center", justifyContent: "center" },
  saveText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  track: { height: 10, borderRadius: 5, backgroundColor: "#E5E5EA", overflow: "hidden" },
  fill: { height: 10, borderRadius: 5, backgroundColor: "#34C759" },
});
