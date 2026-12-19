import { View, Text } from "react-native";
import { Icon } from "salaryapp";

// A white card with an icon and a title, used on every screen of this app.
export default function Card({ icon, title, color = "#5856D6", children }) {
  return (
    <View style={{ backgroundColor: "#fff", borderRadius: 22, padding: 16, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name={icon} size={18} color={color} />
        <Text style={{ fontSize: 16, fontWeight: "700" }}>{title}</Text>
      </View>
      {children}
    </View>
  );
}
