import { useState } from "react";
import { View, Text, Pressable, ScrollView, Modal, TextInput, Image } from "react-native";
import { db, useQuery, api, Icon, AnimatedView, BarChart } from "salaryapp";
import dayjs from "dayjs";
import _ from "lodash";

// Work expenses with a photo of each receipt, ready to send to the boss
// for a refund, as a table file. Kept in the app's own SQLite database,
// so thousands of receipts are fine.
const C = { bg: "#F7F7F5", ink: "#1A1A1A", soft: "#77756F", line: "#E8E6E1", accent: "#0066FF", paid: "#14A44D" };
const KINDS = {
  travel: { name: "נסיעות", icon: "bus", color: "#0066FF" },
  food: { name: "ארוחות", icon: "fast-food", color: "#FF8A00" },
  gear: { name: "ציוד", icon: "construct", color: "#8B5CF6" },
  other: { name: "אחר", icon: "pricetag", color: "#77756F" },
};
db.exec(`CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY, kind TEXT, amount REAL, note TEXT, date TEXT, photo TEXT, refunded INTEGER DEFAULT 0)`);
if (!db.get("SELECT id FROM receipts LIMIT 1")) {
  db.transaction(() => {
    [["travel", 42, "מונית לפגישה", "2026-12-16", 0], ["food", 68, "ארוחה במשמרת כפולה", "2026-12-14", 0],
     ["gear", 129, "נעלי עבודה", "2026-12-09", 1], ["travel", 23.5, "רב-קו", "2026-12-03", 1]]
      .forEach((r) => db.run("INSERT INTO receipts (kind, amount, note, date, refunded) VALUES (?, ?, ?, ?, ?)", r));
  });
}

export default function App() {
  const [draft, setDraft] = useState(null);
  const [show, setShow] = useState("open");
  const shown = useQuery(`SELECT * FROM receipts ${show === "open" ? "WHERE refunded = 0" : ""} ORDER BY date DESC, id DESC`);
  const open = useQuery("SELECT * FROM receipts WHERE refunded = 0");
  const owed = _.sumBy(open, "amount");
  const sums = useQuery("SELECT kind, SUM(amount) AS total FROM receipts GROUP BY kind");
  const byKind = Object.keys(KINDS).map((k) => ({ label: KINDS[k].name, value: (sums.find((r) => r.kind === k) || {}).total || 0, color: KINDS[k].color }));

  const snap = async () => {
    try {
      const photo = await api.device.takePhoto();
      setDraft({ kind: "travel", amount: "", note: "", photo: photo ? photo.uri : null });
    } catch (e) {
      setDraft({ kind: "travel", amount: "", note: "", photo: null }); // no camera: add it without a photo
    }
  };
  const save = () => {
    const amount = Number(draft.amount);
    if (!amount) return;
    db.run("INSERT INTO receipts (kind, amount, note, photo, date) VALUES (?, ?, ?, ?, ?)",
      [draft.kind, amount, draft.note, draft.photo, dayjs().format("YYYY-MM-DD")]);
    setDraft(null);
    api.haptic("success");
  };
  const exportFile = () => {
    const rows = [["תאריך", "סוג", "פירוט", "סכום"], ...open.map((r) => [r.date, KINDS[r.kind].name, r.note, r.amount])];
    api.saveFile(`הוצאות-${dayjs().format("YYYY-MM")}.csv`, "\uFEFF" + rows.map((r) => r.join(",")).join("\n"));
  };
  const toggle = (id) => { db.run("UPDATE receipts SET refunded = 1 - refunded WHERE id = ?", [id]); api.haptic("light"); };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: 58, paddingHorizontal: 18, paddingBottom: 130, gap: 16 }}>
        <Text style={{ color: C.ink, fontSize: 28, fontWeight: "900" }}>קבלות</Text>

        <View style={{ backgroundColor: "#fff", borderRadius: 24, padding: 18, gap: 4, borderWidth: 1, borderColor: C.line }}>
          <Text style={{ color: C.soft }}>מגיע לי החזר</Text>
          <Text style={{ color: C.ink, fontSize: 40, fontWeight: "900", fontVariant: ["tabular-nums"] }}>₪{owed.toLocaleString()}</Text>
          <Text style={{ color: C.soft, fontSize: 13 }}>{open.length} קבלות מחכות</Text>
          <BarChart data={byKind} height={110} format={(v) => "₪" + Math.round(v)} />
          <Pressable onPress={exportFile} style={{ marginTop: 6, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 14, backgroundColor: C.bg }}>
            <Icon name="document-text-outline" size={18} color={C.accent} />
            <Text style={{ color: C.accent, fontWeight: "800" }}>קובץ לבקשת החזר</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          {[["open", "מחכות להחזר"], ["all", "הכול"]].map(([k, label]) => (
            <Pressable key={k} onPress={() => setShow(k)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: show === k ? C.ink : "#fff", borderWidth: 1, borderColor: show === k ? C.ink : C.line }}>
              <Text style={{ color: show === k ? "#fff" : C.ink, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {shown.map((r) => (
            <AnimatedView key={r.id} layout entering="fade" style={{ width: "47.5%" }}>
              <Pressable onLongPress={() => toggle(r.id)} onPress={() => toggle(r.id)}
                style={{ backgroundColor: "#fff", borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: C.line, opacity: r.refunded ? 0.55 : 1 }}>
                {r.photo ? (
                  <Image source={{ uri: r.photo }} style={{ width: "100%", aspectRatio: 1.2 }} />
                ) : (
                  <View style={{ width: "100%", aspectRatio: 1.2, backgroundColor: KINDS[r.kind].color + "14", alignItems: "center", justifyContent: "center", gap: 6 }}>
                    <Icon name={KINDS[r.kind].icon} size={34} color={KINDS[r.kind].color} />
                    <View style={{ width: 54, gap: 4 }}>
                      {[1, 0.7, 0.85].map((w, i) => <View key={i} style={{ height: 3, width: w * 54, borderRadius: 2, backgroundColor: KINDS[r.kind].color + "40" }} />)}
                    </View>
                  </View>
                )}
                <View style={{ padding: 12, gap: 2 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ color: C.ink, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] }}>₪{r.amount}</Text>
                    {r.refunded ? <Icon name="checkmark-circle" size={18} color={C.paid} /> : null}
                  </View>
                  <Text style={{ color: C.ink, fontSize: 13 }} numberOfLines={1}>{r.note || KINDS[r.kind].name}</Text>
                  <Text style={{ color: C.soft, fontSize: 12 }}>{dayjs(r.date).format("D/M")}</Text>
                </View>
              </Pressable>
            </AnimatedView>
          ))}
        </View>
        <Text style={{ color: C.soft, fontSize: 13, textAlign: "center" }}>נגיעה בקבלה מסמנת שקיבלתי עליה החזר</Text>
      </ScrollView>

      <Pressable onPress={snap} style={{ position: "absolute", bottom: 30, alignSelf: "center", flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: C.ink, paddingHorizontal: 26, height: 62, borderRadius: 31, elevation: 8, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } }}>
        <Icon name="camera" size={24} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "800" }}>צילום קבלה</Text>
      </Pressable>

      <Modal visible={!!draft} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" }}>
          {draft ? (
            <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, paddingBottom: 36, gap: 14 }}>
              <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
                {draft.photo ? <Image source={{ uri: draft.photo }} style={{ width: 70, height: 90, borderRadius: 12 }} /> : (
                  <View style={{ width: 70, height: 90, borderRadius: 12, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }}><Icon name="receipt-outline" size={28} color={C.soft} /></View>
                )}
                <TextInput value={draft.amount} onChangeText={(v) => setDraft({ ...draft, amount: v })} placeholder="₪0" keyboardType="decimal-pad" autoFocus
                  style={{ flex: 1, fontSize: 40, fontWeight: "900", color: C.ink }} />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {Object.entries(KINDS).map(([k, v]) => (
                  <Pressable key={k} onPress={() => setDraft({ ...draft, kind: k })}
                    style={{ flex: 1, alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 14, backgroundColor: draft.kind === k ? v.color : C.bg }}>
                    <Icon name={v.icon} size={20} color={draft.kind === k ? "#fff" : v.color} />
                    <Text style={{ fontSize: 12, fontWeight: "700", color: draft.kind === k ? "#fff" : C.ink }}>{v.name}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput value={draft.note} onChangeText={(v) => setDraft({ ...draft, note: v })} placeholder="על מה?"
                style={{ backgroundColor: C.bg, borderRadius: 14, padding: 14, fontSize: 16 }} />
              <Pressable onPress={save} style={{ backgroundColor: C.ink, borderRadius: 16, paddingVertical: 15, alignItems: "center" }}>
                <Text style={{ color: "#fff", fontSize: 17, fontWeight: "800" }}>שמירת הקבלה</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
