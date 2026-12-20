// The salary app's payslip simulation, running in the sandbox like any app
// built in בית. The main app works out every number with the same pay math
// as before (src/apps/salary/sandbox/payslipData.js) and keeps the full
// payslip page, the PDF, Excel and PocketFlow; this file is the layout.
import { useState } from "react";
import { View, Text, TouchableOpacity, TextInput } from "react-native";
import { useData, api, Icon, BottomSheet, SheetHeader } from "salaryapp";

const act = (name, args) => api.action(name, args || {});
const hasAmount = (s) => /\d/.test(String(s || "")) && Number(String(s).replace(/[^\d.]/g, "")) > 0;

function Section({ s, C }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[{ backgroundColor: C.cardBg, borderRadius: C.radiusMd, marginTop: 12 }, C.shadowSm]}>
      <TouchableOpacity style={styles.sectionHeader} onPress={() => setOpen(!open)} activeOpacity={0.7} accessibilityRole="button">
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: C.accentLight, alignItems: "center", justifyContent: "center" }}>
          <Icon name={s.icon} size={16} color={C.accent} />
        </View>
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: "700" }}>{s.title}</Text>
          {s.subtitle ? <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 1 }}>{s.subtitle}</Text> : null}
        </View>
        {s.total ? <Text style={{ color: s.totalColor || C.accent, fontSize: 15, fontWeight: "800" }}>{s.total}</Text> : null}
        <Icon name={open ? "chevron-up" : "chevron-down"} size={18} color={C.textMuted} />
      </TouchableOpacity>
      {open ? (
        <View style={{ borderTopWidth: 1, borderTopColor: C.divider, paddingHorizontal: 14, paddingBottom: 6 }}>
          {s.kind === "table" ? <Table s={s} C={C} /> : null}
          {s.kind === "deductions"
            ? s.rows.map((r) => (
                <View key={r.label} style={[styles.tableRow, { borderBottomColor: C.divider }]}>
                  <View style={{ flex: 3, paddingHorizontal: 6, paddingVertical: 6, alignItems: "flex-start" }}>
                    <Text style={{ color: C.text, fontSize: 12 }}>{r.label}</Text>
                    {r.note ? <Text style={{ color: C.textSecondary, fontSize: 10, marginTop: 2 }}>{r.note}</Text> : null}
                  </View>
                  <View style={{ flex: 1.5, paddingHorizontal: 6, paddingVertical: 6, alignItems: "flex-end" }}>
                    <Text style={{ color: C.red, fontSize: 12, fontWeight: "700" }}>{r.amount}</Text>
                  </View>
                </View>
              ))
            : null}
          {s.kind === "pairs" || s.kind === "info"
            ? s.rows.map((r) => (
                <View key={r.label} style={[styles.pair, { borderBottomColor: C.divider }]}>
                  <Text style={{ color: C.textSecondary, fontSize: 13 }}>{r.label}</Text>
                  <Text style={s.kind === "info" ? { color: C.text, fontSize: 13, fontWeight: "600" } : { color: C.textSecondary, fontSize: 13, fontWeight: "600" }}>{r.value}</Text>
                </View>
              ))
            : null}
        </View>
      ) : null}
    </View>
  );
}

function Table({ s, C }) {
  const head = { color: C.textSecondary, fontSize: 10, fontWeight: "700" };
  const cell = (flex, align, child, key) => (
    <View key={key} style={{ flex, paddingHorizontal: 6, paddingVertical: 6, alignItems: align }}>{child}</View>
  );
  return (
    <View>
      <View style={[styles.tableRow, { borderBottomColor: C.divider, backgroundColor: C.tint }]}>
        {cell(2.5, "center", <Text style={head}>{s.head[0]}</Text>, "a")}
        {cell(1.5, "center", <Text style={head}>{s.head[1]}</Text>, "b")}
        {cell(1.5, "center", <Text style={head}>{s.head[2]}</Text>, "c")}
        {cell(1.5, "center", <Text style={head}>{s.head[3]}</Text>, "d")}
      </View>
      {s.rows.map((r, i) => (
        <View key={i} style={[styles.tableRow, { borderBottomColor: C.divider }]}>
          {cell(2.5, "flex-start", <Text style={{ color: C.text, fontSize: 12 }}>{r.label}</Text>, "a")}
          {cell(1.5, "center", <Text style={{ color: C.textSecondary, fontSize: 11 }}>{r.qty}</Text>, "b")}
          {cell(1.5, "center", <Text style={{ color: C.textSecondary, fontSize: 11 }}>{r.rate}</Text>, "c")}
          {cell(1.5, "flex-end", <Text style={{ color: C.accent, fontSize: 12, fontWeight: "700" }}>{r.amount}</Text>, "d")}
        </View>
      ))}
    </View>
  );
}

function Pocket({ p, C, k }) {
  const [amount, setAmount] = useState(p.amount);
  const ok = hasAmount(amount);
  return (
    <View style={{ marginTop: 12, padding: 14, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.border, backgroundColor: C.cardBg }}>
      <View style={{ alignItems: "flex-start" }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: C.text }}>{p.title}</Text>
        <Text style={{ fontSize: 12, color: C.textSecondary, marginTop: 4, lineHeight: 17 }}>{p.hint}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }}>
        <TextInput
          key={"amount" + k}
          defaultValue={p.amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder={p.placeholder}
          placeholderTextColor={C.textPlaceholder}
          accessibilityLabel={p.a11y}
          style={{ flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.text, direction: "ltr" }}
        />
        <TouchableOpacity
          style={{ backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11, opacity: ok ? 1 : 0.4 }}
          onPress={() => ok && act("payslipPocket", { amount })}
          disabled={!ok}
          activeOpacity={0.7}
        >
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>{p.send}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;
  const h = d.hero;
  const W = d.words;
  return (
    <BottomSheet visible={d.visible} onClose={() => act("payslipClose")} backgroundColor={C.bg} handleColor="rgba(255,255,255,0.5)" handleBackground={C.accent} padding={16}>
      <SheetHeader>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, backgroundColor: C.accent }}>
          <TouchableOpacity onPress={() => act("payslipClose")} activeOpacity={0.7}>
            <Icon name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{W.title}</Text>
            <Icon name="document-text-outline" size={18} color="#fff" />
          </View>
          <TouchableOpacity onPress={() => act("payslipShare")} activeOpacity={0.7}>
            <Icon name="share-outline" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      </SheetHeader>

      {/* The numbers that matter; tap for the full payslip, hold to share it. */}
      <TouchableOpacity activeOpacity={0.95} onPress={() => act("payslipOpen")} onLongPress={() => act("payslipShare")} delayLongPress={600}>
        <View style={[{ backgroundColor: C.cardBg, borderRadius: C.radiusLg, paddingVertical: 22, paddingHorizontal: 18, alignItems: "center" }, C.shadowMd]}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: "800" }}>{h.month}</Text>
          <Text style={{ color: C.textMuted, fontSize: 12, marginTop: 2 }}>{h.period}</Text>
          <Text style={{ color: C.accentDark, fontSize: 13, fontWeight: "700", marginTop: 18 }}>{h.netLabel}</Text>
          <Text style={{ color: C.accent, fontSize: 42, fontWeight: "900", letterSpacing: -0.5 }}>{h.net}</Text>
          <View style={{ flexDirection: "row", alignSelf: "stretch", marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.divider }}>
            <View style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ color: C.textSecondary, fontSize: 12 }}>{h.gross.label}</Text>
              <Text style={{ color: C.text, fontSize: 17, fontWeight: "800", marginTop: 2 }}>{h.gross.value}</Text>
            </View>
            <View style={{ width: 1, backgroundColor: C.divider }} />
            <View style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ color: C.textSecondary, fontSize: 12 }}>{h.deductions.label}</Text>
              <Text style={{ color: C.red, fontSize: 17, fontWeight: "800", marginTop: 2 }}>{h.deductions.value}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
            {h.badges.map((b) => (
              <View key={b.label} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: b.color + "40", backgroundColor: b.color + "15" }}>
                <Icon name={b.icon} size={14} color={b.color} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: b.color }}>{b.value}</Text>
                <Text style={{ fontSize: 11, color: C.textSecondary }}>{b.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </TouchableOpacity>

      {/* Collapsed by default; the total is always shown. */}
      {d.sections.map((s) => <Section key={s.id + d.openKey} s={s} C={C} />)}

      <View style={{ alignItems: "flex-start", marginTop: 22, marginBottom: 8, marginHorizontal: 4 }}>
        <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "700" }}>{W.actions}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <TouchableOpacity style={[styles.action, { borderRadius: C.radiusMd, borderColor: C.accent, backgroundColor: C.cardBg }]} onPress={() => act("payslipOpen")} activeOpacity={0.7}>
          <Icon name="document-text-outline" size={18} color={C.accent} />
          <Text style={{ color: C.accent, fontSize: 15, fontWeight: "600" }}>{W.full}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.action, { borderRadius: C.radiusMd, borderColor: C.accent, backgroundColor: C.cardBg }]} onPress={() => act("payslipExcel")} activeOpacity={0.7}>
          <Icon name="grid-outline" size={18} color={C.accent} />
          <Text style={{ color: C.accent, fontSize: 15, fontWeight: "600" }}>{W.excel}</Text>
        </TouchableOpacity>
      </View>
      {d.pocket ? <Pocket key={"p" + d.openKey} p={d.pocket} C={C} k={d.openKey} /> : null}
      <Text style={{ textAlign: "center", color: C.textMuted, fontSize: 11, marginTop: 20 }}>{W.disclaimer}</Text>
    </BottomSheet>
  );
}

// Rows follow the language: right to left in Hebrew, left to right in English.
const styles = {
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, alignItems: "center", minHeight: 34 },
  pair: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1 },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderWidth: 1 },
};
