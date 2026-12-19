import { View, Text } from "react-native";

export default function Stat({ label, value, color }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 4 }}>
      <Text style={{ color: "#8E8E93", fontSize: 13 }}>{label}</Text>
      <Text style={{ color, fontSize: 24, fontWeight: "800" }}>{value}</Text>
    </View>
  );
}
