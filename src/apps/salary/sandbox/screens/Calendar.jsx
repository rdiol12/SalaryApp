// The salary app's calendar ("לוח"), running in the sandbox like any app
// built in בית. The main app sends the month grid, the chosen day's shift
// and its week, ready to draw (src/apps/salary/sandbox/screenData.js).
// Taps and swipes go back to the main app as actions:
//   calendarDay { date }, calendarMonth { offset }, calendarPickMonth,
//   openEditShift { date }, deleteShift { date } (the main app asks first).
import { View, Text, TouchableOpacity, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, api, Icon, SwipeRow, SwipeArea, AnimatedView } from "salaryapp";

const tap = () => api.haptic("selection");

function MonthCard({ d, C }) {
  const changeMonth = (offset) => {
    tap();
    api.action("calendarMonth", { offset });
  };
  return (
    <SwipeArea gesture="month" onSwipe={(dir) => changeMonth(dir === "left" ? 1 : -1)}>
      <AnimatedView
        entering="down"
        style={[styles.card, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}
      >
        {/* Sunday at the left, as the calendar always was. */}
        <View style={[styles.monthHeader, { direction: "ltr" }]}>
          <TouchableOpacity onPress={() => changeMonth(-1)} hitSlop={12} style={styles.arrow}>
            <Icon name="caret-back" size={14} color={C.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ alignItems: "center", flex: 1 }}
            onPress={() => {
              tap();
              api.action("calendarPickMonth");
            }}
          >
            <Text style={[styles.monthTitle, { color: C.text }]}>{d.month.title}</Text>
            <Text style={[styles.monthHint, { color: C.accent }]}>{d.month.hint}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => changeMonth(1)} hitSlop={12} style={styles.arrow}>
            <Icon name="caret-forward" size={14} color={C.accent} />
          </TouchableOpacity>
        </View>
        <View style={[styles.week, { direction: "ltr", marginBottom: 4 }]}>
          {d.weekdays.map((w) => (
            <View key={w} style={styles.cell}>
              <Text style={{ color: C.textSecondary, fontSize: 12 }}>{w}</Text>
            </View>
          ))}
        </View>
        {d.weeks.map((week) => (
          <View key={week[0].date} style={[styles.week, { direction: "ltr" }]}>
            {week.map((cell) => (
              <Day key={cell.date} cell={cell} C={C} />
            ))}
          </View>
        ))}
      </AnimatedView>
    </SwipeArea>
  );
}

function Day({ cell, C }) {
  const circle = [styles.dayCircle];
  if (cell.inCycle) circle.push({ borderWidth: 1, borderColor: C.accentLight });
  if (cell.today) circle.push({ borderWidth: 1, borderColor: C.accent });
  if (cell.selected) circle.push({ backgroundColor: C.accent });
  if (cell.outside) circle.push({ opacity: 0.5 });
  if (cell.custom) circle.push({ backgroundColor: cell.custom, borderColor: cell.custom });
  if (cell.custom && cell.selected) circle.push({ borderWidth: 2.5, borderColor: C.text });
  const color = cell.outside ? C.textPlaceholder : cell.selected || cell.custom ? "#fff" : C.text;
  return (
    <TouchableOpacity
      style={styles.cell}
      disabled={cell.outside}
      activeOpacity={0.7}
      onPress={() => {
        tap();
        api.action("calendarDay", { date: cell.date });
      }}
    >
      <View style={circle}>
        <Text style={{ fontSize: 13, fontWeight: "600", color }}>{cell.day}</Text>
      </View>
      <View style={[styles.dot, { backgroundColor: cell.dot || "transparent" }]} />
      {cell.hours ? <Text style={{ fontSize: 9, color: C.textMuted, marginTop: 1 }}>{cell.hours}</Text> : <View style={{ height: 11 }} />}
    </TouchableOpacity>
  );
}

function Legend({ d, C }) {
  return (
    <View style={styles.legend}>
      {d.legend.map((item) => (
        <View key={item.color + item.label} style={[styles.legendItem, { backgroundColor: C.glassBg, borderColor: C.glassBorder }]}>
          <View style={[styles.legendDot, { backgroundColor: item.color, shadowColor: item.color }]} />
          <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "500" }}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

function ShiftDetail({ d, C }) {
  const s = d.detail;
  const w = d.words;
  if (!s) return null;
  const edit = () => api.action("openEditShift", { date: s.date });
  const remove = () => api.action("deleteShift", { date: s.date });
  const items = [
    { label: w.type, value: s.type, icon: "bookmark-outline", color: C.accent },
    { label: w.rate, value: s.rate, icon: "flash-outline", color: C.orange },
    { label: s.third.label, value: s.third.value, icon: s.third.icon, color: C.green },
  ];
  return (
    <SwipeRow
      key={s.date}
      style={{ marginTop: 16, borderRadius: C.radiusLg, overflow: "hidden" }}
      actions={[{ key: "delete", label: w.delete, icon: "trash-outline", color: C.red }]}
      leftActions={[{ key: "edit", label: w.edit, icon: "create-outline", color: C.accent }]}
      onAction={(key) => (key === "edit" ? edit() : remove())}
    >
      <AnimatedView entering="down">
        <LinearGradient colors={[C.cardBg, C.cardBgElevated]} style={[styles.bigCard, { borderColor: C.border, borderRadius: C.radiusLg }]}>
          <View style={[styles.rowBetween, { marginBottom: 20 }]}>
            <View style={styles.rowGap12}>
              <View style={[styles.iconCircle, { backgroundColor: C.accentLight }]}>
                <Icon name="time" size={18} color={C.accent} />
              </View>
              <View style={styles.start}>
                <Text style={{ color: C.text, fontSize: 14, fontWeight: "800" }}>{w.shiftDetails}</Text>
                <Text style={{ color: C.textMuted, fontSize: 11, fontWeight: "600" }}>{s.subtitle}</Text>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity style={[styles.actionBtn, { backgroundColor: C.tint }]} onPress={edit}>
                <Icon name="create-outline" size={18} color={C.accent} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { backgroundColor: "rgba(217, 83, 79, 0.05)" }]} onPress={remove}>
                <Icon name="trash-outline" size={18} color={C.red} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.rowBetween, { backgroundColor: C.tint, padding: 14, borderRadius: C.radiusMd, marginBottom: 16 }]}>
            <View style={{ alignItems: "center" }}>
              <Text style={{ color: C.textSecondary, fontSize: 10, fontWeight: "700", marginBottom: 2 }}>{w.totalHours}</Text>
              <Text style={{ color: C.accent, fontSize: 22, fontWeight: "900", letterSpacing: -1 }}>{s.totalHours}</Text>
            </View>
            <View style={{ width: 1, height: 30, backgroundColor: C.tintStrong }} />
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }}>
              <TimeBit value={s.start} label={w.start} C={C} />
              <Icon name={d.words.arrow} size={14} color={C.textMuted} />
              <TimeBit value={s.end} label={w.end} C={C} />
            </View>
          </View>

          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 16, gap: 8 }}>
            {items.map((it) => (
              <View key={it.icon} style={[styles.detailItem, { backgroundColor: C.glassBg, borderColor: C.tint, borderRadius: C.radiusSm }]}>
                <View style={[styles.detailIcon, { backgroundColor: it.color + "10" }]}>
                  <Icon name={it.icon} size={16} color={it.color} />
                </View>
                <View style={styles.start}>
                  <Text style={{ color: C.textMuted, fontSize: 9, fontWeight: "600" }}>{it.label}</Text>
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: "700" }}>{it.value}</Text>
                </View>
              </View>
            ))}
          </View>

          {s.colorTag ? (
            <View style={[styles.colorTag, { backgroundColor: C.inputBg }]}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.colorTag.color }} />
              <Text style={{ fontSize: 12, fontWeight: "600", color: C.text }}>{s.colorTag.label}</Text>
            </View>
          ) : null}

          {s.overtime.length ? (
            <View style={{ marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.tintStrong }}>
              <View style={styles.start}>
                <Text style={{ color: C.textSecondary, fontSize: 11, fontWeight: "700", marginBottom: 8 }}>{w.overtime}</Text>
              </View>
              {s.overtime.map((b, i) => (
                <View key={i} style={[styles.rowBetween, { marginBottom: 6, paddingHorizontal: 4 }]}>
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>{b.hours}</Text>
                  <View style={[styles.start, { flex: 1, paddingHorizontal: 8 }]}>
                    <Text style={{ color: C.textMuted, fontSize: 11 }}>{b.label}</Text>
                  </View>
                  {b.value ? <Text style={{ color: C.accent, fontSize: 13, fontWeight: "700" }}>{b.value}</Text> : null}
                </View>
              ))}
            </View>
          ) : null}

          {s.notes ? (
            <View style={[styles.start, { marginTop: 12, padding: 10, backgroundColor: C.tint, borderRadius: C.radiusSm }]}>
              <Text style={{ color: C.textSecondary, fontSize: 10, fontWeight: "700", marginBottom: 2 }}>{w.notes}</Text>
              <Text style={{ color: C.text, fontSize: 12, fontStyle: "italic" }}>{s.notes}</Text>
            </View>
          ) : null}
        </LinearGradient>
      </AnimatedView>
    </SwipeRow>
  );
}

function TimeBit({ value, label, C }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: "800" }}>{value}</Text>
      <Text style={{ color: C.textMuted, fontSize: 9, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

function WeekCard({ d, C }) {
  const wk = d.week;
  return (
    <AnimatedView entering="down" style={[{ marginTop: 16 }, C.shadowMd]}>
      <LinearGradient colors={[C.cardBg, C.cardBgElevated]} style={[styles.bigCard, { borderColor: C.border, borderRadius: C.radiusLg }]}>
        <View style={[styles.rowBetween, { marginBottom: 20 }]}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: "800" }}>{wk.title}</Text>
          <Text style={{ color: C.textMuted, fontSize: 12, fontWeight: "600" }}>{wk.range}</Text>
        </View>

        <View style={[styles.rowBetween, { backgroundColor: C.tint, padding: 12, borderRadius: C.radiusMd, marginBottom: 16 }]}>
          {wk.main.map((m, i) => [
            i ? <View key={"d" + i} style={{ width: 1, height: 24, backgroundColor: C.tintStrong }} /> : null,
            <View key={m.label} style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ color: C.accent, fontSize: 20, fontWeight: "800", letterSpacing: -0.5 }}>{m.value}</Text>
              <Text style={{ color: C.textSecondary, fontSize: 11, marginTop: 2, fontWeight: "600" }}>{m.label}</Text>
            </View>,
          ])}
        </View>

        <View style={{ flexDirection: "row", justifyContent: "space-around", paddingTop: 8 }}>
          {wk.secondary.map((m) => (
            <View key={m.label} style={{ alignItems: "center" }}>
              <Text style={{ color: C.text, fontSize: 14, fontWeight: "700" }}>{m.value}</Text>
              <Text style={{ color: C.textMuted, fontSize: 10, marginTop: 1 }}>{m.label}</Text>
            </View>
          ))}
        </View>

        {wk.minimum ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 }}>
            <Icon name={wk.minimum.met ? "checkmark-circle" : "alert-circle"} size={14} color={wk.minimum.met ? C.green : C.red} />
            <View style={[styles.start, { flex: 1 }]}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: wk.minimum.met ? C.green : C.red }}>{wk.minimum.text}</Text>
            </View>
          </View>
        ) : null}

        {wk.types.length ? (
          <View style={{ marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.tintStrong }}>
            <View style={styles.start}>
              <Text style={[styles.smallTitle, { color: C.textMuted }]}>{wk.typesTitle}</Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {wk.types.map((x) => (
                <View key={x.key} style={[styles.chip, { backgroundColor: C.tint }]}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: x.color }} />
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>{x.text}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {wk.days.length ? (
          <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.tintStrong }}>
            <View style={styles.start}>
              <Text style={[styles.smallTitle, { color: C.textMuted }]}>{wk.daysTitle}</Text>
            </View>
            {wk.days.map((day) => (
              <View key={day.date} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 5, gap: 8 }}>
                <View style={[styles.start, { width: 50 }]}>
                  <Text style={{ color: C.textSecondary, fontSize: 11, fontWeight: "600" }}>{day.shortDate}</Text>
                </View>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: day.color }} />
                <View style={[styles.start, { flex: 1 }]}>
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>{day.type}</Text>
                </View>
                <Text style={{ color: C.accent, fontSize: 12, fontWeight: "700" }}>{day.hours}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {wk.breakText ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.tintStrong }}>
            <Icon name="pause-circle-outline" size={14} color={C.textMuted} />
            <Text style={{ color: C.textMuted, fontSize: 11, fontWeight: "500" }}>{wk.breakText}</Text>
          </View>
        ) : null}
      </LinearGradient>
    </AnimatedView>
  );
}

const PARTS = { calendar: MonthCard, legend: Legend, shiftDetail: ShiftDetail, week: WeekCard };

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;
  return (
    <ScrollView
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ marginTop: 8, paddingHorizontal: 12, paddingBottom: d.bottomPad }}
    >
      {d.sections.map((id) => {
        const Part = PARTS[id];
        return Part ? <Part key={id} d={d} C={C} /> : null;
      })}
    </ScrollView>
  );
}

// Rows follow the language (right to left in Hebrew), except the month
// grid, which keeps Sunday at the left like the calendar always did.
const styles = {
  card: {
    borderWidth: 1,
    overflow: "hidden",
    paddingBottom: 10,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  monthHeader: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 10, marginTop: 4 },
  arrow: { padding: 10 },
  monthTitle: { fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  monthHint: { fontSize: 10, fontWeight: "600", marginTop: 2 },
  week: { flexDirection: "row", justifyContent: "space-around", marginVertical: 1, paddingHorizontal: 6 },
  cell: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 2 },
  dayCircle: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 2 },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 12, gap: 16, rowGap: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  legendDot: { width: 8, height: 8, borderRadius: 4, shadowOpacity: 0.5, shadowRadius: 4 },
  bigCard: { borderWidth: 1, padding: 16, overflow: "hidden" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowGap12: { flexDirection: "row", alignItems: "center", gap: 12 },
  start: { alignItems: "flex-start" },
  iconCircle: { width: 36, height: 36, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  actionBtn: { width: 34, height: 34, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  detailItem: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderWidth: 1 },
  detailIcon: { width: 28, height: 28, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  colorTag: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, marginTop: -6, marginBottom: 14, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  smallTitle: { fontSize: 11, fontWeight: "700", marginBottom: 8 },
  chip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, gap: 6 },
};
