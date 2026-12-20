// The salary app's first-launch welcome, running in the sandbox like any app
// built in בית. The main app keeps the answers and builds the first config
// from them (src/apps/salary/sandbox/onboardingForm.js), and reads a backup
// file when asked; this file is the layout.
import { View, Text, TouchableOpacity, TextInput, ScrollView, ActivityIndicator } from "react-native";
import { useData, api, Icon, AnimatedView } from "salaryapp";

const act = (name, args) => api.action(name, args || {});
const change = (op) => act("onboarding", op);

function PrimaryButton({ label, onPress, C }) {
  return (
    <TouchableOpacity
      style={[{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.accent, borderRadius: C.radiusMd, paddingVertical: 16, paddingHorizontal: 40, alignSelf: "stretch" }, C.shadowMd]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Text style={{ fontSize: 17, fontWeight: "800", color: "#fff" }}>{label}</Text>
      <Icon name="arrow-back" size={18} color="#fff" />
    </TouchableOpacity>
  );
}

function Choice({ options, onPick, C }) {
  return (
    <View style={{ flexDirection: "row", gap: 8, alignSelf: "stretch" }}>
      {options.map((o) => (
        <TouchableOpacity
          key={o.key}
          style={{ flex: 1, alignItems: "center", paddingVertical: 12, borderRadius: C.radiusSm, borderWidth: 1, borderColor: o.active ? C.accent : C.border, backgroundColor: o.active ? C.accent : C.inputBg }}
          onPress={() => onPick(o)}
          activeOpacity={0.7}
        >
          <Text style={{ fontSize: 15, fontWeight: "700", color: o.active ? "#fff" : C.textSecondary }}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Field({ label, value, field, placeholder, numeric, C, rtl }) {
  return (
    <View style={{ alignSelf: "stretch", marginBottom: 16, alignItems: "flex-start" }}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: C.textSecondary, marginBottom: 6 }}>{label}</Text>
      <TextInput
        style={{ alignSelf: "stretch", backgroundColor: C.inputBg, borderRadius: C.radiusSm, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text, textAlign: rtl ? "right" : "left", writingDirection: rtl ? "rtl" : "ltr" }}
        value={value}
        onChangeText={(v) => change({ op: "field", key: field, value: v })}
        placeholder={placeholder}
        placeholderTextColor={C.textMuted}
        keyboardType={numeric ? "numeric" : "default"}
      />
    </View>
  );
}

function StepHead({ icon, title, sub, C }) {
  return (
    <View style={{ alignItems: "center", alignSelf: "stretch" }}>
      <View style={{ marginBottom: 16 }}>
        <Icon name={icon} size={48} color={C.accent} />
      </View>
      <Text style={{ fontSize: 22, fontWeight: "800", color: C.text, textAlign: "center", marginBottom: 8 }}>{title}</Text>
      <Text style={{ fontSize: 14, color: C.textSecondary, textAlign: "center", marginBottom: 28 }}>{sub}</Text>
    </View>
  );
}

function Step({ d, C }) {
  const W = d.words;
  const V = d.values;
  switch (d.step) {
    case 0:
      return (
        <View style={{ alignItems: "center" }}>
          <View style={[{ width: 130, height: 130, borderRadius: 65, backgroundColor: C.accent, justifyContent: "center", alignItems: "center", marginBottom: 32 }, C.shadowLg]}>
            <Icon name="time" size={64} color="#fff" />
          </View>
          <Text style={{ fontSize: 26, fontWeight: "900", color: C.text, textAlign: "center", marginBottom: 12 }}>{W.welcome}</Text>
          <Text style={{ fontSize: 16, color: C.textSecondary, textAlign: "center", marginBottom: 24 }}>{W.welcomeSub}</Text>
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 32, direction: "ltr" }}>
            {d.languages.map((l) => (
              <TouchableOpacity
                key={l.key}
                style={{ paddingVertical: 8, paddingHorizontal: 18, borderRadius: 20, borderWidth: 1, borderColor: l.active ? C.accent : C.border, backgroundColor: l.active ? C.accentLight : C.cardBg }}
                onPress={() => act("onboardingLanguage", { language: l.key })}
                accessibilityRole="radio"
                accessibilityState={{ selected: l.active }}
              >
                <Text style={{ fontSize: 15, fontWeight: "600", color: l.active ? C.accent : C.textSecondary }}>{l.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <PrimaryButton label={W.start} onPress={() => change({ op: "next" })} C={C} />
        </View>
      );
    case 1:
      return (
        <View style={{ alignItems: "center" }}>
          <StepHead icon="person-circle-outline" title={W.profileTitle} sub={W.profileSub} C={C} />
          <Field label={W.name} value={V.userName} field="userName" placeholder={W.namePlaceholder} C={C} />
          <View style={{ alignSelf: "stretch", marginBottom: 16, alignItems: "flex-start" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: C.textSecondary, marginBottom: 6 }}>{W.employment}</Text>
            <Choice options={d.employment} onPick={(o) => change({ op: "employment", value: o.key })} C={C} />
          </View>
          {d.global ? (
            <Field key="monthly" label={W.monthly} value={V.monthlySalary} field="monthlySalary" placeholder={W.monthlyPlaceholder} numeric C={C} rtl={d.rtl} />
          ) : (
            <Field key="hourly" label={W.hourly} value={V.hourlyRate} field="hourlyRate" placeholder={W.hourlyPlaceholder} numeric C={C} rtl={d.rtl} />
          )}
          <Field label={W.travel} value={V.travelDaily} field="travelDaily" placeholder="0" numeric C={C} rtl={d.rtl} />
        </View>
      );
    case 2:
      return (
        <View style={{ alignItems: "center" }}>
          <StepHead icon="calendar-outline" title={W.cycleTitle} sub={W.cycleSub} C={C} />
          <View style={{ alignSelf: "stretch", marginBottom: 16 }}>
            <Choice options={d.cycle} onPick={(o) => change({ op: "cycle", value: o.value })} C={C} />
          </View>
          {!d.endOfMonth ? (
            <View style={{ flexDirection: "row", gap: 12, alignSelf: "stretch", marginBottom: 16 }}>
              <View style={{ flex: 1, alignItems: "flex-start" }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: C.textSecondary, marginBottom: 6 }}>{W.startDay}</Text>
                <TextInput
                  style={{ alignSelf: "stretch", backgroundColor: C.inputBg, borderRadius: C.radiusSm, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text, textAlign: "center" }}
                  value={V.salaryStartDay}
                  onChangeText={(v) => change({ op: "field", key: "salaryStartDay", value: v })}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ justifyContent: "flex-end", paddingBottom: 14 }}>
                <Text style={{ fontSize: 18, color: C.textMuted }}>—</Text>
              </View>
              <View style={{ flex: 1, alignItems: "flex-start" }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: C.textSecondary, marginBottom: 6 }}>{W.endDay}</Text>
                <View style={{ alignSelf: "stretch", backgroundColor: C.inputBg, borderRadius: C.radiusSm, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12, alignItems: "center" }}>
                  <Text style={{ fontSize: 16, color: C.text }}>{V.endDay}</Text>
                </View>
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, backgroundColor: C.accentLight, borderRadius: C.radiusSm, padding: 12, alignSelf: "stretch" }}>
            <Icon name="information-circle-outline" size={16} color={C.accent} />
            <Text style={{ flex: 1, fontSize: 13, color: C.accent, lineHeight: 20 }}>{W.cycleHelp}</Text>
          </View>
        </View>
      );
    case 3:
      return (
        <View style={{ alignItems: "center" }}>
          <StepHead icon="cloud-download-outline" title={W.restoreTitle} sub={W.restoreSub} C={C} />
          {d.restoring ? (
            <ActivityIndicator size="large" color={C.accent} style={{ marginTop: 32 }} />
          ) : (
            <View style={{ alignSelf: "stretch", gap: 14, marginTop: 24 }}>
              <TouchableOpacity
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: C.accentLight, borderWidth: 1.5, borderColor: C.accent, borderRadius: C.radiusMd, paddingVertical: 16 }}
                onPress={() => act("onboardingRestore")}
                activeOpacity={0.85}
              >
                <Icon name="folder-open-outline" size={22} color={C.accent} />
                <Text style={{ fontSize: 16, fontWeight: "700", color: C.accent }}>{W.restoreYes}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.border, borderRadius: C.radiusMd, paddingVertical: 16 }}
                onPress={() => change({ op: "next" })}
                activeOpacity={0.85}
              >
                <Icon name="refresh-outline" size={22} color={C.textSecondary} />
                <Text style={{ fontSize: 16, fontWeight: "600", color: C.textSecondary }}>{W.restoreNo}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      );
    default:
      return (
        <View style={{ alignItems: "center" }}>
          <AnimatedView entering="zoom" style={{ marginBottom: 24, marginTop: 8 }}>
            <Icon name="checkmark-circle" size={96} color={C.green} />
          </AnimatedView>
          <Text style={{ fontSize: 26, fontWeight: "900", color: C.text, textAlign: "center", marginBottom: 12 }}>{W.done}</Text>
          {d.restored ? <Text style={{ fontSize: 14, color: C.green, fontWeight: "600", marginBottom: 24 }}>{W.restoredNote}</Text> : null}
          <PrimaryButton label={W.enter} onPress={() => act("onboardingFinish")} C={C} />
        </View>
      );
  }
}

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;
  const W = d.words;
  const middle = d.step >= 1 && d.step <= 3;
  return (
    <View style={{ flex: 1, backgroundColor: C.cardBg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {middle ? (
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 8, paddingTop: 20, paddingBottom: 8 }}>
            {[1, 2, 3, 4].map((i) => (
              <View key={i} style={{ width: i === d.step ? 24 : 10, height: 10, borderRadius: 5, backgroundColor: i === d.step ? C.accent : C.border }} />
            ))}
          </View>
        ) : null}
        <AnimatedView key={`step${d.step}`} entering={d.step === 0 ? undefined : d.dir < 0 ? "slideBack" : "slide"} style={{ flex: 1, paddingTop: 32 }}>
          <Step d={d} C={C} />
        </AnimatedView>
        {middle ? (
          <View style={{ marginTop: 32, alignItems: "center", gap: 12 }}>
            {d.step > 1 ? (
              <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", gap: 4 }} onPress={() => change({ op: "back" })}>
                <Icon name="chevron-forward" size={16} color={C.textSecondary} />
                <Text style={{ fontSize: 15, color: C.textSecondary }}>{W.back}</Text>
              </TouchableOpacity>
            ) : null}
            {d.step !== 3 ? <PrimaryButton label={W.next} onPress={() => change({ op: "next" })} C={C} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
