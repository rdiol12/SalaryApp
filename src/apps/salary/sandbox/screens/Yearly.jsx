// The salary app's yearly summary ("שנתי"), running in the sandbox like any
// app built in בית. The main app keeps the picked year and works out every
// number with the same math as before (src/apps/salary/sandbox/yearlyData.js);
// this file is the layout.
import { View, Text, TouchableOpacity, ScrollView } from "react-native";
import { useData, api, Icon, AnimatedView } from "salaryapp";

function Header({ icon, title, C, strong }) {
  return (
    <View style={styles.sectionHeader}>
      <Icon name={icon} size={16} color={C.textSecondary} />
      <Text style={strong ? { color: C.text, fontSize: 14, fontWeight: "700" } : { color: C.textSecondary, fontSize: 12, fontWeight: "600" }}>{title}</Text>
    </View>
  );
}

function Section({ C, children, shadow }) {
  return (
    <View style={[styles.section, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusLg }, shadow ? C.shadowSm : null]}>
      {children}
    </View>
  );
}

function YearCard({ d, C }) {
  return (
    <View style={{ borderRadius: C.radiusMd, overflow: "hidden", marginBottom: 12 }}>
      <View style={[styles.yearRow, { backgroundColor: C.glassBg }]}>
        {[
          <TouchableOpacity key="a" activeOpacity={0.6} hitSlop={12} onPress={() => api.action("yearlyYear", { offset: d.year.arrows[0].offset })}>
            <Icon name={d.year.arrows[0].icon} size={22} color={C.accent} />
          </TouchableOpacity>,
          <Text key="y" style={{ color: C.text, fontSize: 20, fontWeight: "700" }}>{d.year.label}</Text>,
          <TouchableOpacity key="b" activeOpacity={0.6} hitSlop={12} onPress={() => api.action("yearlyYear", { offset: d.year.arrows[1].offset })}>
            <Icon name={d.year.arrows[1].icon} size={22} color={C.accent} />
          </TouchableOpacity>,
        ]}
      </View>
    </View>
  );
}

function TotalCard({ card, C }) {
  return (
    <AnimatedView entering="up" style={[{ borderRadius: C.radiusLg, overflow: "hidden", marginBottom: 16 }, C.shadowLg]}>
      <View style={{ backgroundColor: C.glassBg, padding: 20, alignItems: "center", borderWidth: 1, borderColor: C.glassBorder, borderRadius: C.radiusLg }}>
        <Text style={{ color: C.textSecondary, fontSize: 12, marginBottom: 6 }}>{card.title}</Text>
        <Text style={{ color: C.accent, fontSize: 34, fontWeight: "800", letterSpacing: -0.5 }}>{card.net}</Text>
        <Text style={{ color: C.textMuted, fontSize: 11, marginBottom: 14 }}>{card.sub}</Text>
        {/* The grid keeps its old places: gross at the top left. */}
        <View style={[styles.grid, { borderTopColor: C.divider }]}>
          {card.stats.map((s) => (
            <View key={s.label} style={styles.statBox}>
              <Icon name={s.icon} size={16} color={C.accent} />
              <Text style={{ color: C.text, fontSize: 14, fontWeight: "700" }}>{s.value}</Text>
              <Text style={{ color: C.textSecondary, fontSize: 10 }}>{s.label}</Text>
            </View>
          ))}
        </View>
        {card.best ? (
          <View style={[styles.bestRow, { borderTopColor: C.divider }]}>
            <Icon name="trophy" size={16} color={C.yellow} />
            <Text style={{ color: C.yellow, fontSize: 12, fontWeight: "600" }}>{card.best}</Text>
          </View>
        ) : null}
      </View>
    </AnimatedView>
  );
}

function Row({ r, C }) {
  return (
    <View style={styles.row}>
      <Text style={{ color: r.bold ? C.text : C.textSecondary, fontSize: 12, flexShrink: 1, fontWeight: r.bold ? "800" : "400" }}>{r.label}</Text>
      <Text style={{ color: r.negative ? C.green : C.text, fontSize: 12, fontWeight: r.bold ? "800" : "600" }}>{r.value}</Text>
    </View>
  );
}

function TaxRefundCard({ card, C }) {
  return (
    <Section C={C} shadow>
      <View style={[styles.sectionHeader, { marginBottom: 10 }]}>
        <Icon name="receipt-outline" size={16} color={C.textSecondary} />
        <Text style={{ color: C.text, fontSize: 14, fontWeight: "700" }}>{card.title}</Text>
      </View>
      <View style={{ borderRadius: C.radiusMd, paddingVertical: 14, alignItems: "center", marginBottom: 10, backgroundColor: card.hero.bg }}>
        <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "600" }}>{card.hero.label}</Text>
        <Text style={{ color: card.hero.color, fontSize: 28, fontWeight: "900", marginVertical: 2 }}>{card.hero.value}</Text>
        <Text style={{ color: C.textMuted, fontSize: 11 }}>{card.hero.sub}</Text>
      </View>
      {card.rows.map((r) => <Row key={r.label} r={r} C={C} />)}
      <View style={{ height: 1, backgroundColor: C.divider, marginVertical: 8 }} />
      {card.rows2.map((r) => <Row key={r.label} r={r} C={C} />)}
      <Text style={{ color: C.textMuted, fontSize: 10, marginTop: 10, lineHeight: 15 }}>{card.note}</Text>
    </Section>
  );
}

function NetByMonthCard({ card, C }) {
  return (
    <Section C={C}>
      <Header icon="bar-chart-outline" title={card.title} C={C} />
      {card.rows.map((r) => (
        <View key={r.key} style={styles.barRow}>
          <View style={{ width: 55, alignItems: "flex-start" }}>
            <Text style={{ color: r.current ? C.accent : C.textSecondary, fontSize: 12, fontWeight: r.current ? "700" : "500" }}>{r.label}</Text>
          </View>
          {/* Bars grow from the left, as they did before. */}
          <View style={{ flex: 1, height: 16, backgroundColor: C.cardBgElevated, borderRadius: 4, overflow: "hidden", flexDirection: "row", direction: "ltr" }}>
            {r.width > 0 ? <View style={{ width: `${r.width}%`, height: "100%", borderRadius: 4, backgroundColor: C.accent }} /> : null}
          </View>
          <View style={{ width: 70, alignItems: "flex-end" }}>
            <Text style={{ color: r.hasData ? C.textSecondary : C.textPlaceholder, fontSize: 11, fontWeight: "500" }}>{r.amount}</Text>
          </View>
        </View>
      ))}
    </Section>
  );
}

function MonthDetailsCard({ card, C }) {
  return (
    <Section C={C}>
      <Header icon="list-outline" title={card.title} C={C} />
      {card.months.map((m) => (
        <View key={m.month} style={{ backgroundColor: C.cardBgElevated, borderRadius: C.radiusMd, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border }}>
          <View style={[styles.between, { marginBottom: 10 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{m.title}</Text>
              <TouchableOpacity style={{ padding: 10 }} onPress={() => api.action("yearlyShare", { month: m.month })}>
                <Icon name="share-social-outline" size={18} color={C.accent} />
              </TouchableOpacity>
            </View>
            <Text style={{ color: C.accent, fontSize: 16, fontWeight: "700" }}>{m.net}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
            {m.stats.map((s) => (
              <View key={s.label} style={{ alignItems: "center", gap: 2 }}>
                <Text style={{ color: s.color || C.text, fontSize: 12, fontWeight: "600" }}>{s.value}</Text>
                <Text style={{ color: C.textMuted, fontSize: 10 }}>{s.label}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
      {card.empty ? (
        <View style={{ alignItems: "center", paddingVertical: 30, gap: 8 }}>
          <Icon name="file-tray-outline" size={40} color={C.textPlaceholder} />
          <Text style={{ color: C.textMuted, fontSize: 13 }}>{card.empty}</Text>
        </View>
      ) : null}
    </Section>
  );
}

const CARDS = {
  total: TotalCard,
  taxRefund: TaxRefundCard,
  netByMonth: NetByMonthCard,
  monthDetails: MonthDetailsCard,
};

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg, padding: 16 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: d.bottomPad }}>
      {d.sections.map((id) => {
        if (id === "year") return <YearCard key={id} d={d} C={C} />;
        const Card = CARDS[id];
        const card = d.cards[id];
        return Card && card ? <Card key={id} card={card} C={C} /> : null;
      })}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// Rows follow the language: right to left in Hebrew, left to right in English.
const styles = {
  section: { padding: 16, marginBottom: 12, borderWidth: 1 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  yearRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", paddingVertical: 10, gap: 24, direction: "ltr" },
  grid: { flexDirection: "row", flexWrap: "wrap", width: "100%", borderTopWidth: 1, paddingTop: 12, direction: "ltr" },
  statBox: { width: "50%", alignItems: "center", paddingVertical: 8, gap: 4 },
  bestRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, paddingTop: 12, borderTopWidth: 1 },
  barRow: { flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, gap: 8 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
};
