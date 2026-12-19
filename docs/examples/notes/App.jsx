import { useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView } from "react-native";
import { db, useQuery, Stack, useNav, Icon, AnimatedView, api } from "salaryapp";
import dayjs from "dayjs";

// Notes in the app's own database: search, pin, color, and they save as you type.
const COLORS = ["#FFFFFF", "#FFF4B8", "#D8F5E3", "#DDEBFF", "#FFE0EC", "#EDE3FF"];
db.exec(`CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY, title TEXT, body TEXT, color TEXT, pinned INTEGER DEFAULT 0, updated INTEGER)`);
if (!db.get("SELECT id FROM notes LIMIT 1")) {
  const now = Date.now();
  [["רשימת קניות", "חלב, לחם, עגבניות, קפה, ביצים", "#FFF4B8", 1],
   ["רעיון לטיול", "צפון בסוף השבוע: כנרת בבוקר, ארוחה בראש פינה, שקיעה ברמת הגולן.", "#D8F5E3", 0],
   ["ספרים לקרוא", "1. סאפיינס\n2. האיש שטעה באשתו\n3. מלכות שמיים", "#DDEBFF", 0],
   ["קוד לשער", "4512#", "#FFE0EC", 1],
   ["מתכון פנקייק", "כוס קמח, כוס חלב, ביצה, כף סוכר, קורט מלח. לערבב ולטגן במחבת חמה.", "#FFFFFF", 0]]
    .forEach(([t, b, c, p], i) => db.run("INSERT INTO notes (title, body, color, pinned, updated) VALUES (?, ?, ?, ?, ?)", [t, b, c, p, now - i * 3600e3 * 7]));
}

function List() {
  const nav = useNav();
  const [q, setQ] = useState("");
  const like = "%" + q.trim() + "%";
  const notes = useQuery("SELECT * FROM notes WHERE title LIKE ? OR body LIKE ? ORDER BY pinned DESC, updated DESC", [like, like]);
  const count = useQuery("SELECT COUNT(*) AS n FROM notes")[0].n;
  const add = () => {
    const { lastId } = db.run("INSERT INTO notes (title, body, color, updated) VALUES ('', '', '#FFFFFF', ?)", [Date.now()]);
    nav.push("edit", { id: lastId });
  };
  const cols = [notes.filter((_, i) => i % 2 === 0), notes.filter((_, i) => i % 2 === 1)];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 14 }}>
        <Text style={{ color: "#8A8A8E" }}>{count} פתקים</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#ECECEF", borderRadius: 14, paddingHorizontal: 12 }}>
          <Icon name="search" size={18} color="#8A8A8E" />
          <TextInput value={q} onChangeText={setQ} placeholder="חיפוש בפתקים" style={{ flex: 1, paddingVertical: 11, fontSize: 16 }} />
        </View>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
          {cols.map((col, c) => (
            <View key={c} style={{ flex: 1, gap: 12 }}>
              {col.map((n) => (
                <AnimatedView key={n.id} layout entering="fade">
                  <Pressable onPress={() => nav.push("edit", { id: n.id })}
                    style={{ backgroundColor: n.color, borderRadius: 18, padding: 14, gap: 6, borderWidth: n.color === "#FFFFFF" ? 1 : 0, borderColor: "#E5E5EA" }}>
                    <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                      <Text style={{ flex: 1, fontSize: 16, fontWeight: "800", color: "#1C1C1E" }} numberOfLines={2}>{n.title || "בלי כותרת"}</Text>
                      {n.pinned ? <Icon name="pin" size={14} color="#1C1C1E" /> : null}
                    </View>
                    <Text style={{ color: "#3A3A3C", fontSize: 14, lineHeight: 20 }} numberOfLines={7}>{n.body}</Text>
                    <Text style={{ color: "#8A8A8E", fontSize: 11 }}>{dayjs(n.updated).format("D/M HH:mm")}</Text>
                  </Pressable>
                </AnimatedView>
              ))}
            </View>
          ))}
        </View>
        {!notes.length ? <Text style={{ textAlign: "center", color: "#8A8A8E", marginTop: 40 }}>אין פתק עם "{q}"</Text> : null}
      </ScrollView>
      <Pressable onPress={add} style={{ position: "absolute", bottom: 30, left: 24, width: 62, height: 62, borderRadius: 31, backgroundColor: "#1C1C1E", alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10 }}>
        <Icon name="create" size={26} color="#FFD60A" />
      </Pressable>
    </View>
  );
}

function Edit({ params }) {
  const nav = useNav();
  const note = useQuery("SELECT * FROM notes WHERE id = ?", [params.id])[0];
  if (!note) return null;
  const set = (field, value) => db.run(`UPDATE notes SET ${field} = ?, updated = ? WHERE id = ?`, [value, Date.now(), note.id]);
  return (
    <View style={{ flex: 1, backgroundColor: note.color }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
        <TextInput value={note.title} onChangeText={(v) => set("title", v)} placeholder="כותרת" style={{ fontSize: 26, fontWeight: "900", color: "#1C1C1E" }} />
        <TextInput value={note.body} onChangeText={(v) => set("body", v)} placeholder="מה רוצים לזכור?" multiline
          style={{ fontSize: 17, lineHeight: 26, color: "#1C1C1E", minHeight: 300, textAlignVertical: "top" }} />
      </ScrollView>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 16, paddingBottom: 30, borderTopWidth: 1, borderColor: "#00000012" }}>
        {COLORS.map((c) => (
          <Pressable key={c} onPress={() => set("color", c)}
            style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: note.color === c ? 3 : 1, borderColor: note.color === c ? "#1C1C1E" : "#D1D1D6" }} />
        ))}
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => { set("pinned", note.pinned ? 0 : 1); api.haptic("light"); }} hitSlop={8}>
          <Icon name={note.pinned ? "pin" : "pin-outline"} size={22} color="#1C1C1E" />
        </Pressable>
        <Pressable onPress={() => api.share(note.title + "\n" + note.body)} hitSlop={8}>
          <Icon name="share-outline" size={22} color="#1C1C1E" />
        </Pressable>
        <Pressable onPress={() => { db.run("DELETE FROM notes WHERE id = ?", [note.id]); nav.back(); }} hitSlop={8}>
          <Icon name="trash-outline" size={22} color="#FF3B30" />
        </Pressable>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <Stack screens={{ list: List, edit: Edit }} options={{ list: { title: "פתקים" }, edit: { title: "" } }}
      tint="#1C1C1E" headerStyle={{ paddingTop: 52 }} />
  );
}
