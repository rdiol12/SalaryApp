// The salary app's shift list ("רשימה"), running in the sandbox like any
// app built in בית. The main app sends ready rows, words and colors
// (src/apps/salary/sandbox/screenData.js); this file is only the layout.
// A tap opens the shift, a swipe shows "delete" (the main app asks first).
import { View, Text, TouchableOpacity, ScrollView } from "react-native";
import { useData, api, Icon, SwipeRow, AnimatedView } from "salaryapp";

function HeaderRow({ d, C }) {
  const w = d.words;
  return (
    <View style={[styles.headerRow, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
      <View style={[styles.cellDate, { paddingVertical: 0 }]}>
        <Text style={[styles.headerCell, { color: C.textSecondary }]}>{w.day}</Text>
      </View>
      {[w.start, w.end, w.hours].concat(d.hoursOnly ? [] : [w.pay]).map((label) => (
        <View key={label} style={styles.cell0}>
          <Text style={[styles.headerCell, { color: C.textSecondary }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function Cell({ value, label, color, C }) {
  return (
    <View style={styles.cell}>
      <Text style={[styles.cellValue, { color: color || C.text }]}>{value}</Text>
      <Text style={[styles.cellLabel, { color: C.textSecondary }]}>{label}</Text>
    </View>
  );
}

function Row({ row, d, C }) {
  const w = d.words;
  return (
    <SwipeRow
      style={{ marginBottom: 10, borderRadius: C.radiusMd, overflow: "hidden" }}
      actions={[{ key: "delete", label: w.delete, icon: "trash-outline", color: C.red }]}
      onAction={() => api.action("deleteShift", { date: row.date })}
    >
      <AnimatedView entering="down">
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => api.action("openEditShift", { date: row.date })}
          style={[styles.rowCard, C.shadowSm, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}
        >
          <View style={[styles.strip, { backgroundColor: row.strip }]} />
          <View style={styles.cellDate}>
            <Text style={[styles.dateText, { color: C.text }]}>{row.dateText}</Text>
            <Text style={[styles.dayName, { color: C.textSecondary }]}>{row.dayName}</Text>
          </View>
          <Cell value={row.start} label={w.start} C={C} />
          <Cell value={row.end} label={w.end} C={C} />
          <Cell value={row.hours} label={w.hours} C={C} />
          {d.hoursOnly ? null : <Cell value={row.earned} label={w.pay} color={C.accent} C={C} />}
        </TouchableOpacity>
      </AnimatedView>
    </SwipeRow>
  );
}

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;
  const w = d.words;

  if (!d.rows.length) {
    return (
      <View style={[styles.empty, { backgroundColor: C.bg }]}>
        <Icon name="calendar-outline" size={48} color={C.textPlaceholder} />
        <Text style={[styles.emptyTitle, { color: C.textSecondary }]}>{w.emptyTitle}</Text>
        <Text style={[styles.emptySub, { color: C.textMuted }]}>{w.emptySub}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: d.bottomPad }}
      showsVerticalScrollIndicator={false}
    >
      {d.jobTitle ? (
        <View style={styles.start}>
          <Text style={[styles.jobTitle, { color: C.text }]}>{d.jobTitle}</Text>
        </View>
      ) : null}
      {d.hoursSummary ? (
        <View style={[styles.hoursSummary, { backgroundColor: C.accentLight, borderRadius: C.radiusMd }]}>
          <Text style={{ color: C.accentDark, fontSize: 18, fontWeight: "800" }}>{d.hoursSummary.value}</Text>
          <Text style={{ color: C.accentDark, fontSize: 12, fontWeight: "600" }}>{d.hoursSummary.label}</Text>
        </View>
      ) : null}
      <HeaderRow d={d} C={C} />
      {d.rows.map((row) => (
        <Row key={row.date} row={row} d={d} C={C} />
      ))}
    </ScrollView>
  );
}

// Rows follow the language: right to left in Hebrew, left to right in English.
const styles = {
  start: { alignItems: "flex-start", paddingHorizontal: 4, marginBottom: 8 },
  jobTitle: { fontSize: 14, fontWeight: "800" },
  hoursSummary: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  headerCell: { fontSize: 12, fontWeight: "600" },
  cell0: { flex: 1, alignItems: "center" },
  rowCard: { flexDirection: "row", alignItems: "center", borderWidth: 1, overflow: "hidden" },
  strip: { width: 5, alignSelf: "stretch", opacity: 0.85 },
  cellDate: { flex: 1.2, alignItems: "flex-start", paddingVertical: 10, paddingHorizontal: 14 },
  cell: { flex: 1, alignItems: "center", paddingVertical: 10 },
  dateText: { fontSize: 15, fontWeight: "700" },
  dayName: { fontSize: 11, marginTop: 2 },
  cellValue: { fontSize: 14, fontWeight: "600" },
  cellLabel: { fontSize: 10, marginTop: 2 },
  empty: { flex: 1, justifyContent: "center", alignItems: "center", gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: "600" },
  emptySub: { fontSize: 13, textAlign: "center", paddingHorizontal: 16 },
};
