import { View, Text } from "react-native";
import { Icon } from "salaryapp";

export default function Stat({ icon, label, value, color }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#fff", borderRadius: 20, padding: 16, gap: 6 }}>
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: color + "22", alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <Text style={{ color: "#8E8E93", fontSize: 14 }}>{label}</Text>
      <Text style={{ fontSize: 24, fontWeight: "800", color }}>{value}</Text>
    </View>
  );
}
