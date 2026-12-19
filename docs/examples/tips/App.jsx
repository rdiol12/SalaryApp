import { useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from "react-native";
import { useData, useStore, api } from "salaryapp";
import Stat from "./Stat";

export default function App() {
  const data = useData();
  const [tips, setTips] = useStore("tips", [120, 80, 150]);
  const [amount, setAmount] = useState("");
  const total = tips.reduce((a, b) => a + b, 0);

  const add = () => {
    const n = Number(amount);
    if (!n) return;
    setTips([...tips, n]);
    setAmount("");
    api.haptic("success");
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>💰 הטיפים שלי</Text>
      <View style={styles.row}>
        <Stat label="טיפים החודש" value={"₪" + total} color="#34C759" />
        <Stat label="נטו + טיפים" value={"₪" + Math.round(data.month.net + total).toLocaleString()} color="#007AFF" />
      </View>
      <View style={styles.row}>
        <TextInput style={styles.input} value={amount} onChangeText={setAmount} placeholder="סכום" keyboardType="numeric" />
        <Pressable style={styles.button} onPress={add}>
          <Text style={styles.buttonText}>הוספה</Text>
        </Pressable>
      </View>
      {tips.slice().reverse().map((tip, i) => (
        <View key={i} style={styles.item}>
          <Text style={styles.itemText}>₪{tip}</Text>
          <Text style={styles.itemSub}>טיפ {tips.length - i}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 12 },
  title: { fontSize: 28, fontWeight: "800", marginTop: 24 },
  row: { flexDirection: "row", gap: 10 },
  input: { flex: 1, flexBasis: 0, minWidth: 0, backgroundColor: "#fff", borderRadius: 14, padding: 14, fontSize: 17 },
  button: { backgroundColor: "#34C759", borderRadius: 14, paddingHorizontal: 22, justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 17, fontWeight: "700" },
  item: { backgroundColor: "#fff", borderRadius: 14, padding: 14, flexDirection: "row", justifyContent: "space-between" },
  itemText: { fontSize: 18, fontWeight: "700" },
  itemSub: { color: "#8E8E93" },
});
