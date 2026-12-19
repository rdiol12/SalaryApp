import { View, Text } from "react-native";

export default function Bar({ label, value, height }) {
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 4 }}>
      <Text style={{ fontSize: 10, color: "#8E8E93" }}>₪{Math.round(value)}</Text>
      <View style={{ width: "70%", height: Math.max(4, height * 0.8), borderRadius: 6, backgroundColor: "#5856D6" }} />
      <Text style={{ fontSize: 11 }}>{label}</Text>
    </View>
  );
}
