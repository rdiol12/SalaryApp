// The salary app's monthly summary ("חודשי"), running in the sandbox like
// any app built in בית. The main app works out every number with the same
// pay math as before (src/apps/salary/sandbox/monthlyData.js) and sends
// the cards ready to draw; this file is the layout and the charts.
import { useState } from "react";
import { View, Text, TouchableOpacity, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path, Circle, Rect, Line, G, Text as SvgText } from "react-native-svg";
import { useData, api, Icon, AnimatedView } from "salaryapp";

function Header({ icon, title, color, C }) {
  return (
    <View style={styles.sectionHeader}>
      <Icon name={icon} size={16} color={color || C.textSecondary} />
      <Text style={{ color: color || C.textSecondary, fontSize: 12, fontWeight: "600" }}>{title}</Text>
    </View>
  );
}

function Section({ C, children, shadow, style }) {
  return (
    <View style={[styles.section, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusLg }, shadow ? C.shadowSm : null, style]}>
      {children}
    </View>
  );
}

function NetCard({ card, C }) {
  return (
    <AnimatedView entering="up" style={[{ marginTop: 8, marginBottom: 16, borderRadius: C.radiusLg, overflow: "hidden" }, C.shadowLg]}>
      <LinearGradient colors={["rgba(62, 142, 208, 0.9)", "rgba(37, 117, 176, 0.9)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 24, alignItems: "center" }}>
        <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: "600", marginBottom: 4 }}>{card.label}</Text>
        <Text style={{ color: "#fff", fontSize: 40, fontWeight: "800", letterSpacing: -1 }}>{card.value}</Text>
        <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 4, textAlign: "center" }}>{card.sub}</Text>
        <View style={styles.quick}>
          {card.quick.map((q, i) => [
            i ? <View key={"d" + i} style={{ width: 1, height: 30, backgroundColor: "rgba(255,255,255,0.2)" }} /> : null,
            <View key={q.label} style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>{q.value}</Text>
              <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, marginTop: 2, fontWeight: "600" }}>{q.label}</Text>
            </View>,
          ])}
        </View>
      </LinearGradient>
    </AnimatedView>
  );
}

function GoalBar({ bar, C }) {
  return (
    <View style={{ marginVertical: 16 }}>
      <View style={[styles.between, { marginBottom: 10 }]}>
        <Text style={{ color: C.text, fontWeight: "600", fontSize: 14 }}>{bar.label}</Text>
        <Text style={{ color: bar.color, fontWeight: "700", fontSize: 14 }}>{bar.percent}</Text>
      </View>
      <View style={{ height: 14, backgroundColor: C.cardBgElevated, borderRadius: 7, overflow: "hidden", borderWidth: 1, borderColor: C.border, flexDirection: "row", direction: "ltr" }}>
        <View style={{ width: `${bar.progress * 100}%`, height: "100%", borderRadius: 7, backgroundColor: bar.color }} />
      </View>
      <View style={[styles.between, { marginTop: 6 }]}>
        <Text style={{ color: C.textSecondary, fontSize: 12 }}>{bar.current}</Text>
        <Text style={{ color: C.textMuted, fontSize: 12 }}>{bar.goal}</Text>
      </View>
    </View>
  );
}

function GoalRows({ rows, C }) {
  return rows.map((r) => (
    <View key={r.text} style={[styles.between, { marginTop: 6 }]}>
      <View style={[styles.start, { flex: 1 }]}>
        <Text style={{ color: C.textSecondary, fontSize: 12 }}>{r.text}</Text>
      </View>
      <Text style={{ color: r.color || C.accent, fontSize: 14, fontWeight: "700" }}>{r.value}</Text>
    </View>
  ));
}

function HoursCard({ card, C }) {
  return (
    <Section C={C} shadow>
      <Header icon="time-outline" title={card.title} C={C} />
      {card.bars.map((b) => (
        <GoalBar key={b.label} bar={b} C={C} />
      ))}
      <GoalRows rows={card.rows} C={C} />
    </Section>
  );
}

function GoalCard({ card, C }) {
  return (
    <AnimatedView entering="up">
      <Section C={C} shadow>
        <Header icon="flag-outline" title={card.title} C={C} />
        <GoalBar bar={card.bar} C={C} />
        <GoalRows rows={card.rows} C={C} />
        <View style={[styles.between, { marginTop: 6 }]}>
          {card.meta.map((m) => (
            <Text key={m} style={{ color: C.textMuted, fontSize: 11 }}>{m}</Text>
          ))}
        </View>
      </Section>
    </AnimatedView>
  );
}

function PredictorCard({ card, C }) {
  return (
    <AnimatedView entering="up" style={{ backgroundColor: C.green + "10", borderRadius: C.radiusLg, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: C.green + "25" }}>
      <View style={styles.between}>
        <View style={styles.start}>
          <Text style={{ color: C.green, fontSize: 12, fontWeight: "600", marginBottom: 2 }}>{card.label}</Text>
          <Text style={{ color: C.text, fontSize: 24, fontWeight: "800" }}>{card.value}</Text>
        </View>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.green + "20", justifyContent: "center", alignItems: "center" }}>
          <Icon name="trending-up" size={24} color={C.green} />
        </View>
      </View>
      <View style={{ marginTop: 10, backgroundColor: C.green + "25", paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, alignSelf: "flex-start" }}>
        <Text style={{ color: C.green, fontSize: 11, fontWeight: "700" }}>{card.badge}</Text>
      </View>
    </AnimatedView>
  );
}

function ComparisonCard({ card, C }) {
  return (
    <AnimatedView entering="up">
      <Section C={C}>
        <View style={[{ backgroundColor: C.cardBgElevated, borderRadius: C.radiusMd, padding: 12, marginTop: 4, borderWidth: 1, borderColor: C.border }, C.shadowSm]}>
          <View style={[styles.sectionHeader, { marginBottom: 12 }]}>
            <Icon name="stats-chart" size={16} color={C.textSecondary} />
            <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{card.title}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-around", alignItems: "center" }}>
            {card.items.map((it, i) => [
              i ? <View key={"d" + i} style={{ width: 1, height: 24, backgroundColor: C.border }} /> : null,
              <View key={it.label} style={{ alignItems: "center" }}>
                <Text style={{ color: C.textSecondary, fontSize: 11, marginBottom: 2 }}>{it.label}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, direction: "ltr" }}>
                  {it.icon ? <Icon name={it.icon} size={16} color={it.color} /> : null}
                  <Text style={{ fontSize: 18, fontWeight: "700", color: it.color }}>{it.value}</Text>
                </View>
              </View>,
            ])}
          </View>
          <Text style={{ marginTop: 10, color: C.textMuted, fontSize: 11, textAlign: "center" }}>{card.summary}</Text>
        </View>
      </Section>
    </AnimatedView>
  );
}

// ---- Charts, drawn here in SVG (the old screen used react-native-chart-kit) ----
const yLabel = (v) => {
  const n = Math.round(Number(v));
  return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
};
const PAD_L = 52;
const PAD_B = 26;

function axes(width, height, max, C) {
  const h = height - PAD_B - 10;
  return [0, 1, 2, 3].map((i) => {
    const y = 10 + (h * i) / 3;
    return (
      <G key={i}>
        <Line x1={PAD_L} x2={width - 8} y1={y} y2={y} stroke={C.textSecondary} strokeOpacity={0.2} strokeDasharray="5,8" />
        <SvgText x={PAD_L - 8} y={y + 4} fontSize={10} fill={C.textSecondary} textAnchor="end">
          {yLabel((max * (3 - i)) / 3)}
        </SvgText>
      </G>
    );
  });
}

function LineChartSvg({ series, width, C }) {
  const height = 200;
  const max = Math.max(1, ...series.data);
  const h = height - PAD_B - 10;
  const step = series.data.length > 1 ? (width - PAD_L - 24) / (series.data.length - 1) : 0;
  const pts = series.data.map((v, i) => [PAD_L + 8 + i * step, 10 + h * (1 - v / max)]);
  // A smooth line through the points (like the old "bezier" chart).
  let d = pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  const area = pts.length ? `${d} L${pts[pts.length - 1][0]},${10 + h} L${pts[0][0]},${10 + h} Z` : "";
  return (
    <Svg width={width} height={height}>
      {axes(width, height, max, C)}
      <Path d={area} fill={C.accent} fillOpacity={0.12} />
      <Path d={d} fill="none" stroke={C.accent} strokeWidth={3} />
      {pts.map(([x, y], i) => (
        <G key={i}>
          <Circle cx={x} cy={y} r={3} fill={C.accent} stroke={C.accent} strokeWidth={1} />
          <SvgText x={x} y={height - 8} fontSize={10} fill={C.textSecondary} textAnchor="middle">
            {series.labels[i]}
          </SvgText>
        </G>
      ))}
    </Svg>
  );
}

function BarChartSvg({ series, width, C }) {
  const height = 200;
  const max = Math.max(1, ...series.data);
  const h = height - PAD_B - 10;
  const slot = (width - PAD_L - 8) / Math.max(series.data.length, 1);
  return (
    <Svg width={width} height={height}>
      {axes(width, height, max, C)}
      {series.data.map((v, i) => {
        const bh = (h * v) / max;
        const x = PAD_L + i * slot + slot * 0.25;
        return (
          <G key={i}>
            <Rect x={x} y={10 + h - bh} width={slot * 0.5} height={bh} fill={C.accent} fillOpacity={0.8} />
            <SvgText x={x + slot * 0.25} y={height - 8} fontSize={10} fill={C.textSecondary} textAnchor="middle">
              {series.labels[i]}
            </SvgText>
          </G>
        );
      })}
    </Svg>
  );
}

function PieChartSvg({ pie, width, C }) {
  const height = 200;
  const r = 70;
  const cx = 10 + r + 10;
  const cy = height / 2;
  const total = pie.reduce((s, p) => s + p.count, 0) || 1;
  let a = -Math.PI / 2;
  const slices = pie.map((p) => {
    const a2 = a + (p.count / total) * Math.PI * 2;
    const large = a2 - a > Math.PI ? 1 : 0;
    const d =
      pie.length === 1
        ? `M${cx},${cy - r} A${r},${r} 0 1 1 ${cx - 0.01},${cy - r} Z`
        : `M${cx},${cy} L${cx + r * Math.cos(a)},${cy + r * Math.sin(a)} A${r},${r} 0 ${large} 1 ${cx + r * Math.cos(a2)},${cy + r * Math.sin(a2)} Z`;
    a = a2;
    return <Path key={p.name} d={d} fill={p.color} />;
  });
  return (
    <View style={{ flexDirection: "row", alignItems: "center", direction: "ltr" }}>
      <Svg width={cx + r + 10} height={height}>{slices}</Svg>
      <View style={{ gap: 10, paddingStart: 8 }}>
        {pie.map((p) => (
          <View key={p.name} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.color }} />
            <Text style={{ color: C.textSecondary, fontSize: 11 }}>{`${p.count} ${p.name}`}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function ChartsCard({ card, width, C }) {
  const title = (text) => (
    <View style={styles.start}>
      <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "600", marginTop: 6, marginBottom: 6 }}>{text}</Text>
    </View>
  );
  return (
    <Section C={C} style={{ overflow: "hidden" }}>
      <Header icon="pulse-outline" title={card.title} C={C} />
      <Section C={C} style={{ overflow: "hidden" }}>
        {title(card.lineTitle)}
        <View style={{ marginBottom: 12, direction: "ltr" }}>
          <LineChartSvg series={card.line} width={width} C={C} />
        </View>
        {title(card.barTitle)}
        <View style={{ marginBottom: 12, direction: "ltr" }}>
          <BarChartSvg series={card.bar} width={width} C={C} />
        </View>
        {title(card.pieTitle)}
        {card.pie.length ? (
          <PieChartSvg pie={card.pie} width={width} C={C} />
        ) : (
          <Text style={{ color: C.textMuted, fontSize: 12, textAlign: "center", paddingVertical: 12 }}>{card.empty}</Text>
        )}
      </Section>
    </Section>
  );
}

function DetailRow({ row, C, bold }) {
  const color = row.kind === "negative" ? C.red : row.kind === "positive" ? C.green : row.kind === "accent" ? C.accent : C.text;
  return (
    <View style={[styles.between, { paddingVertical: 8 }]}>
      <Text style={{ color: bold ? C.text : C.textSecondary, fontSize: 14, fontWeight: bold ? "700" : "400", flexShrink: 1 }}>{row.label}</Text>
      <Text style={{ color, fontSize: bold ? 16 : 14, fontWeight: bold ? "700" : "600" }}>{row.value}</Text>
    </View>
  );
}

function PayslipCard({ card, d, C }) {
  return (
    <Section C={C}>
      <Header icon="document-text-outline" title={card.title} C={C} />
      {card.rows.map((r, i) =>
        r.divider ? <View key={"div" + i} style={{ height: 1, backgroundColor: C.divider, marginVertical: 4 }} /> : <DetailRow key={r.label + i} row={r} C={C} />,
      )}
      {card.tax ? (
        <View style={{ backgroundColor: C.cardBgElevated, borderRadius: C.radiusMd, padding: 12, marginTop: 8, borderWidth: 1, borderColor: C.border }}>
          <View style={[styles.sectionHeader, { marginBottom: 8 }]}>
            <Icon name="receipt-outline" size={16} color={C.textSecondary} />
            <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{card.tax.title}</Text>
          </View>
          <View style={{ height: 8, backgroundColor: C.border, borderRadius: 4, overflow: "hidden", flexDirection: "row", direction: "ltr" }}>
            <View style={{ width: `${card.tax.progress * 100}%`, height: "100%", backgroundColor: C.accent, borderRadius: 4 }} />
          </View>
          <View style={[styles.start, { marginTop: 6 }]}>
            <Text style={{ color: C.textMuted, fontSize: 11 }}>{card.tax.footer}</Text>
          </View>
        </View>
      ) : null}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => api.action("openPayslip")}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 12, paddingVertical: 10, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.accent, backgroundColor: C.accentLight, gap: 8 }}
      >
        <Icon name="receipt-outline" size={16} color={C.accent} />
        <Text style={{ color: C.accent, fontSize: 13, fontWeight: "700" }}>{d.words.payslipButton}</Text>
      </TouchableOpacity>
    </Section>
  );
}

function EmployerCard({ card, C }) {
  return (
    <Section C={C}>
      <Header icon="shield-checkmark-outline" title={card.title} color={C.accent} C={C} />
      {card.rows.map((r) => (
        <DetailRow key={r.label} row={r} C={C} />
      ))}
      <View style={{ height: 1, backgroundColor: C.accentLight, marginVertical: 4 }} />
      <DetailRow row={{ ...card.total, kind: "accent" }} C={C} bold />
    </Section>
  );
}

// Header always visible; tap it to show or hide the detailed rows.
function Collapsible({ header, warning, rows, card, C, style }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      <TouchableOpacity activeOpacity={0.7} onPress={() => setOpen(!open)}>
        {header}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
          <Text style={{ color: C.accent, fontSize: 12, fontWeight: "600" }}>{open ? card.hide : card.show}</Text>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={14} color={C.accent} />
        </View>
      </TouchableOpacity>
      {warning ? (
        <View style={[styles.start, { backgroundColor: C.redLight, borderRadius: C.radiusSm, padding: 8, marginVertical: 4 }]}>
          <Text style={{ color: C.red, fontSize: 12, fontWeight: "600" }}>{warning}</Text>
        </View>
      ) : null}
      {open ? (
        <AnimatedView entering="fade" style={{ marginTop: 6 }}>
          {rows.map((r, i) =>
            r.text ? (
              <View key={"m" + i} style={styles.start}>
                <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 2, marginBottom: 4 }}>{r.text}</Text>
              </View>
            ) : (
              <View key={r.label + i} style={[styles.between, { paddingVertical: 4 }]}>
                <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: r.bold ? "800" : "400" }}>{r.label}</Text>
                <Text style={{ color: r.negative ? C.red : C.text, fontSize: 12, fontWeight: r.bold ? "800" : "600" }}>{r.value}</Text>
              </View>
            ),
          )}
        </AnimatedView>
      ) : null}
    </View>
  );
}

function AllJobsCard({ card, C }) {
  const head = (name, net, meta, big) => (
    <>
      <View style={styles.between}>
        <Text style={{ color: C.text, fontSize: 14, fontWeight: "800" }}>{name}</Text>
        <Text style={{ color: big ? C.green : C.accent, fontSize: big ? 20 : 16, fontWeight: big ? "900" : "800" }}>{net}</Text>
      </View>
      <View style={styles.start}>
        <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 2, marginBottom: 4 }}>{meta}</Text>
      </View>
    </>
  );
  return (
    <View style={[styles.section, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusLg, marginHorizontal: 16, marginBottom: 16 }, C.shadowSm]}>
      <View style={[styles.sectionHeader, { marginBottom: 10 }]}>
        <Icon name="layers-outline" size={16} color={C.textSecondary} />
        <Text style={{ color: C.text, fontSize: 14, fontWeight: "700" }}>{card.title}</Text>
      </View>
      {card.jobs.map((j) => (
        <Collapsible
          key={j.id}
          C={C}
          card={card}
          style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.divider }}
          header={head(j.name, j.net, j.meta)}
          warning={j.warning}
          rows={[{ text: j.taxLabel }, ...j.rows]}
        />
      ))}
      <Collapsible C={C} card={card} style={{ paddingTop: 12 }} header={head(card.total.label, card.total.net, card.total.meta, true)} rows={card.total.rows} />
      <View style={styles.start}>
        <Text style={{ color: C.textMuted, fontSize: 10, marginTop: 10 }}>{card.note}</Text>
      </View>
    </View>
  );
}

const CARDS = {
  net: NetCard,
  hours: HoursCard,
  allJobs: AllJobsCard,
  predictor: PredictorCard,
  comparison: ComparisonCard,
  goal: GoalCard,
  charts: ChartsCard,
  payslip: PayslipCard,
  employer: EmployerCard,
};

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;

  if (d.mode === "empty") {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.bg, padding: 16 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 8, paddingBottom: d.bottomPad }}>
        <Icon name="analytics-outline" size={48} color={C.textPlaceholder} />
        <Text style={{ color: C.textSecondary, fontSize: 16, fontWeight: "600" }}>{d.empty.title}</Text>
        <Text style={{ color: C.textMuted, fontSize: 13 }}>{d.empty.sub}</Text>
        {d.cards.allJobs ? (
          <View style={{ alignSelf: "stretch", marginTop: 16 }}>
            <AllJobsCard card={d.cards.allJobs} C={C} />
          </View>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg, padding: 16 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: d.bottomPad }}>
      <View style={styles.start}>
        <Text style={{ color: C.text, fontSize: 20, fontWeight: "700", marginBottom: 16 }}>{d.title}</Text>
      </View>
      {d.sections.map((id) => {
        const Card = CARDS[id];
        const card = d.cards[id];
        return Card && card ? <Card key={id} card={card} d={d} width={d.chartWidth} C={C} /> : null;
      })}
      {d.mode === "month" ? <View style={{ height: 40 }} /> : null}
    </ScrollView>
  );
}

// Rows follow the language: right to left in Hebrew, left to right in English.
const styles = {
  section: { padding: 16, marginBottom: 12, borderWidth: 1 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  quick: { flexDirection: "row", marginTop: 20, width: "100%", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.2)", paddingTop: 16, alignItems: "center" },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  start: { alignItems: "flex-start" },
};
