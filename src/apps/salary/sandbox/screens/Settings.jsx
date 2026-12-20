// The salary app's settings, running in the sandbox like any app built in
// בית. The main app keeps the draft being edited and every rule of the old
// sheet (src/apps/salary/sandbox/settingsForm.js), and does what only the
// phone can do (Face ID, notification permission, backups); this file is the
// layout. Every change goes back as the "settings" action.
import { View, Text, TouchableOpacity, TextInput, Switch } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, api, Icon, BottomSheet, SheetHeader } from "salaryapp";

const act = (name, args) => api.action(name, args || {});
const change = (op, value) => act("settings", value === undefined ? op : { ...op, value });

function Section({ p, C, children, after }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
        {p.icon ? <Icon name={p.icon} size={16} color={C.accent} /> : null}
        <Text style={{ color: C.text, fontSize: 13, fontWeight: "700" }}>{p.title}</Text>
      </View>
      {p.helper ? <Text style={{ color: C.textSecondary, fontSize: 11, marginBottom: 8 }}>{p.helper}</Text> : null}
      {p.error ? <Text style={{ color: C.red, fontSize: 11, marginBottom: 6 }}>{p.error}</Text> : null}
      <View style={{ backgroundColor: C.cardBg, borderRadius: C.radiusMd, overflow: "hidden", borderWidth: 1, borderColor: C.border }}>{children}</View>
      {after}
    </View>
  );
}

const Divider = ({ C, inset = 12 }) => <View style={{ height: 1, backgroundColor: C.divider, marginRight: inset }} />;

function Toggle({ value, onChange, C, disabled, label }) {
  return (
    <Switch
      value={!!value}
      onValueChange={onChange}
      disabled={!!disabled}
      trackColor={{ false: C.border, true: C.green }}
      thumbColor="#fff"
      accessibilityLabel={label}
    />
  );
}

function Segment({ options, C }) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: C.inputBg, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 2 }}>
      {options.map((o) => (
        <TouchableOpacity
          key={o.key}
          style={[{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 }, o.active ? { backgroundColor: C.accent } : null]}
          onPress={() => change(o.op)}
          activeOpacity={0.7}
        >
          <Text style={{ color: o.active ? "#fff" : C.textSecondary, fontSize: 13, fontWeight: "600" }}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Chips({ options, C, wide }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: wide ? "nowrap" : "wrap", gap: 6, marginTop: wide ? 10 : 8, alignSelf: "stretch" }}>
      {options.map((o) => (
        <TouchableOpacity
          key={o.key}
          style={[
            wide ? { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: "center" } : { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
            { borderWidth: 1, borderColor: o.active ? C.accent : C.border, backgroundColor: o.active ? C.accent : "transparent" },
          ]}
          onPress={() => change(o.op)}
          activeOpacity={0.7}
        >
          <Text style={{ color: o.active ? "#fff" : C.textSecondary, fontSize: wide ? 13 : 12, fontWeight: wide ? "700" : "600" }}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

// A box with a number and its unit, like "₪ 45".
function ValueBox({ value, onChange, suffix, error, C, placeholder, minWidth = 110, radius = 16, keyboard = "numeric" }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.inputBg, borderRadius: radius, paddingHorizontal: 10, paddingVertical: radius === 16 ? 6 : 4, borderWidth: 1, borderColor: error ? C.red : C.border, minWidth }}>
      {suffix ? <Text style={{ color: C.textSecondary, fontSize: 12 }}>{suffix}</Text> : null}
      <TextInput
        style={{ flex: 1, width: 0, color: C.accent, fontSize: 14, fontWeight: "700", textAlign: "left", padding: 0 }}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        placeholder={placeholder}
        placeholderTextColor={C.textPlaceholder}
      />
    </View>
  );
}

const nameInput = (C, error) => ({
  flex: 1,
  width: 0,
  color: C.text,
  fontSize: 14,
  fontWeight: "700",
  backgroundColor: C.inputBg,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: error ? C.red : C.border,
  paddingHorizontal: 10,
  paddingVertical: 6,
});

function Row({ r, C }) {
  switch (r.type) {
    case "divider":
      return <Divider C={C} />;
    case "note":
      return <Text style={{ color: r.error ? C.red : C.textSecondary, fontSize: 11, marginTop: 2, paddingHorizontal: 12, paddingBottom: 10 }}>{r.text}</Text>;
    case "segment":
      return (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, paddingHorizontal: 12, gap: 8 }}>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{r.label}</Text>
          <Segment options={r.options} C={C} />
        </View>
      );
    case "day":
      return (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, paddingHorizontal: 12 }}>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{r.label}</Text>
          <TextInput
            style={{ color: C.accent, backgroundColor: C.inputBg, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, width: 42, textAlign: "center", fontSize: 14, fontWeight: "700", borderWidth: 1, borderColor: r.error ? C.red : C.border }}
            value={r.value}
            onChangeText={(v) => change(r.op, v)}
            keyboardType="numeric"
            maxLength={2}
          />
        </View>
      );
    case "input":
      return (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, paddingHorizontal: 12, gap: 8 }}>
          <View style={{ flex: 1, alignItems: "flex-start" }}>
            <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{r.label}</Text>
            {r.helper ? <Text style={{ color: C.textSecondary, fontSize: 11, marginTop: 2 }}>{r.helper}</Text> : null}
            {r.error ? <Text style={{ color: C.red, fontSize: 11, marginTop: 2 }}>{r.error}</Text> : null}
          </View>
          <ValueBox value={r.value} onChange={(v) => change(r.op, v)} suffix={r.suffix} error={r.error} C={C} />
        </View>
      );
    case "switch": {
      const toggle = <Toggle value={r.value} C={C} label={r.label} onChange={(v) => (r.native ? act("settingsNative", { what: r.native, value: v }) : change({ ...r.op, ask: r.askNotify && v }, v))} />;
      if (r.big) {
        // The lock and the work alert: the switch leads, like the old sheet.
        return (
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, paddingHorizontal: 14 }}>
            {toggle}
            <Text style={{ color: C.text, fontSize: 14 }}>{r.label}</Text>
          </View>
        );
      }
      return (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, paddingHorizontal: 12, gap: 8 }}>
          <View style={{ flex: 1, alignItems: "flex-start" }}>
            <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{r.label}</Text>
            {r.helper ? <Text style={{ color: C.textSecondary, fontSize: 11, marginTop: 2 }}>{r.helper}</Text> : null}
          </View>
          {toggle}
        </View>
      );
    }
    case "days":
      return (
        <View style={{ paddingVertical: 12, paddingHorizontal: 12, alignItems: "flex-start" }}>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{r.label}</Text>
          {r.helper ? <Text style={{ color: C.textSecondary, fontSize: 11, marginTop: 2 }}>{r.helper}</Text> : null}
          <Chips options={r.options} C={C} wide />
        </View>
      );
    case "chips":
      return (
        <View style={{ paddingVertical: 12, paddingHorizontal: 14, alignItems: "flex-start" }}>
          <Text style={{ color: C.text, fontSize: 14 }}>{r.label}</Text>
          <Chips options={r.options} C={C} />
          {r.more ? (
            <View style={{ alignItems: "flex-start", marginTop: 10 }}>
              <Text style={{ color: C.text, fontSize: 14 }}>{r.more.label}</Text>
              <Chips options={r.more.options} C={C} />
            </View>
          ) : null}
        </View>
      );
    default:
      return null;
  }
}

const AddButton = ({ label, onPress, C, icon = "add-circle-outline" }) => (
  <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, gap: 6 }} onPress={onPress} activeOpacity={0.7}>
    <Icon name={icon} size={18} color={C.accent} />
    <Text style={{ color: C.accent, fontSize: 13, fontWeight: "700" }}>{label}</Text>
  </TouchableOpacity>
);

const Trash = ({ onPress, C, color, size = 18 }) => (
  <TouchableOpacity onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
    <Icon name="trash-outline" size={size} color={color || C.red} />
  </TouchableOpacity>
);

function Profile({ p, C }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ alignItems: "center", paddingVertical: 24 }}>
        <LinearGradient colors={C.gradientAccent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center", marginBottom: 12, shadowColor: C.accent, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
          <Icon name="person" size={40} color="#fff" />
        </LinearGradient>
        <Text style={{ color: C.text, fontSize: 20, fontWeight: "800", marginBottom: 4 }}>{p.displayName}</Text>
        <Text style={{ color: C.textMuted, fontSize: 12 }}>{p.sub}</Text>
      </View>
      <View style={{ backgroundColor: C.cardBg, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="person-outline" size={16} color={C.accent} />
          <View style={{ flex: 1, alignItems: "flex-start" }}>
            <Text style={{ color: C.textSecondary, fontSize: 11, fontWeight: "600", marginBottom: 4 }}>{p.label}</Text>
            <TextInput
              style={{ color: C.text, fontSize: 15, fontWeight: "600", alignSelf: "stretch", borderBottomWidth: 1, borderBottomColor: p.error ? C.red : C.border, paddingBottom: 4 }}
              value={p.value}
              onChangeText={(v) => change({ op: "field", key: "userName" }, v)}
              placeholder={p.placeholder}
              placeholderTextColor={C.textPlaceholder}
            />
          </View>
        </View>
        {p.error ? <Text style={{ color: C.red, fontSize: 11, marginTop: 6 }}>{p.error}</Text> : null}
      </View>
    </View>
  );
}

function Jobs({ p, C }) {
  const label = { color: C.text, fontSize: 13, fontWeight: "600" };
  const between = { flexDirection: "row", justifyContent: "space-between", alignItems: "center" };
  return (
    <Section p={p} C={C}>
      {p.jobs.map((job, i) => (
        <View key={job.id}>
          {i > 0 ? <Divider C={C} /> : null}
          <TouchableOpacity activeOpacity={0.8} onPress={() => change({ op: "jobEdit", id: job.id })} style={[{ padding: 12, gap: 8 }, job.editing ? { backgroundColor: C.accentLight } : null]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon name={job.editing ? "radio-button-on" : "radio-button-off"} size={18} color={C.accent} />
              <TextInput
                style={nameInput(C, job.nameMissing)}
                value={job.name}
                onChangeText={(v) => change({ op: "job", id: job.id, field: "name" }, v)}
                onFocus={() => change({ op: "jobEdit", id: job.id })}
                placeholder={p.placeholder}
                placeholderTextColor={C.textPlaceholder}
              />
              {job.canDelete ? <Trash C={C} onPress={() => act("settingsNative", { what: "removeJob", id: job.id })} /> : null}
            </View>
            {job.error ? <Text style={{ color: C.red, fontSize: 11 }}>{job.error}</Text> : null}
            {job.primary ? (
              <View style={between}>
                <Text style={label}>{job.primary.label}</Text>
                <Toggle C={C} value={job.primary.value} label={job.primary.label} onChange={(v) => change({ op: "jobPrimary", id: job.id }, v)} />
              </View>
            ) : null}
            {job.coordination ? (
              <View style={between}>
                <Text style={label}>{job.coordination.label}</Text>
                <Toggle C={C} value={job.coordination.value} label={job.coordination.label} onChange={(v) => change({ op: "job", id: job.id, field: "taxCoordination" }, v)} />
              </View>
            ) : null}
            {job.boxes.map((b) => (
              <View key={b.field} style={between}>
                <Text style={label}>{b.label}</Text>
                <ValueBox C={C} value={b.value} suffix={b.suffix} placeholder={b.placeholder} minWidth={80} radius={12} keyboard="decimal-pad" onChange={(v) => change({ op: "job", id: job.id, field: b.field }, v)} />
              </View>
            ))}
            {job.helper ? <Text style={{ color: C.textSecondary, fontSize: 11 }}>{job.helper}</Text> : null}
          </TouchableOpacity>
        </View>
      ))}
      <Divider C={C} />
      <AddButton C={C} label={p.addLabel} onPress={() => change({ op: "jobAdd" })} />
    </Section>
  );
}

function Tiers({ p, C }) {
  const box = (value, error, onChange, placeholder) => (
    <TextInput
      style={{ width: 64, borderWidth: 1, borderColor: error ? C.red : C.border, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 6, textAlign: "center", color: C.accent, fontWeight: "700" }}
      value={value}
      onChangeText={onChange}
      keyboardType="numeric"
      placeholder={placeholder}
      placeholderTextColor={C.textPlaceholder}
    />
  );
  const col = (label, child) => (
    <View style={{ alignItems: "center" }}>
      <Text style={{ color: C.textSecondary, fontSize: 11, marginBottom: 4 }}>{label}</Text>
      {child}
    </View>
  );
  return (
    <Section p={p} C={C}>
      {p.tiers.map((tier, i) => (
        <View key={tier.key} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.divider }}>
          {col(p.labels.from, box(tier.from, tier.fromError, (v) => change({ op: "tier", index: i, field: "from" }, v)))}
          {col(p.labels.to, box(tier.to, tier.toError, (v) => change({ op: "tier", index: i, field: "to" }, v), "∞"))}
          {col(p.labels.pct, box(tier.pct, tier.pctError, (v) => change({ op: "tier", index: i, field: "multiplier" }, v)))}
          <TouchableOpacity
            style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center", backgroundColor: C.cardBgElevated }}
            onPress={() => change({ op: "tierRemove", index: i })}
            activeOpacity={0.7}
            disabled={!p.canRemove}
          >
            <Icon name="trash-outline" size={14} color={p.canRemove ? C.red : C.textMuted} />
          </TouchableOpacity>
        </View>
      ))}
      <Text style={{ color: C.textSecondary, fontSize: 11, marginTop: 8, marginBottom: 8, paddingHorizontal: 12 }}>{p.example}</Text>
      <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 12 }} onPress={() => change({ op: "tierAdd" })} activeOpacity={0.7}>
        <Icon name="add" size={16} color={C.accent} />
        <Text style={{ color: C.accent, fontSize: 12, fontWeight: "700" }}>{p.addLabel}</Text>
      </TouchableOpacity>
    </Section>
  );
}

function Bonuses({ p, C }) {
  const after = p.after ? <Text style={{ color: C.textSecondary, fontSize: 11, marginTop: 4 }}>{p.after}</Text> : null;
  return (
    <Section p={p} C={C} after={after}>
      {p.bonuses.length === 0 ? (
        <Text style={{ color: C.textSecondary, fontSize: 12, textAlign: "center", padding: 14 }}>{p.empty}</Text>
      ) : (
        p.bonuses.map((b, i) => (
          <View key={b.id}>
            {i > 0 ? <Divider C={C} /> : null}
            <View style={{ padding: 12, gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Trash C={C} onPress={() => change({ op: "bonusRemove", id: b.id })} />
                <TextInput
                  style={[nameInput(C), { fontWeight: "600" }]}
                  value={b.name}
                  onChangeText={(v) => change({ op: "bonus", id: b.id, field: "name" }, v)}
                  placeholder={p.placeholder}
                  placeholderTextColor={C.textPlaceholder}
                />
                <View style={{ width: 100 }}>
                  <ValueBox C={C} value={b.amount} suffix="₪" placeholder="0" minWidth={100} radius={12} keyboard="decimal-pad" onChange={(v) => change({ op: "bonus", id: b.id, field: "amount" }, v)} />
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {b.options.map((o) => (
                  <TouchableOpacity key={o.key} style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, borderWidth: 1, borderColor: C.accent, backgroundColor: o.active ? C.accent : "transparent" }} onPress={() => change(o.op)} activeOpacity={0.7}>
                    <Text style={{ color: o.active ? "#fff" : C.accent, fontSize: 12, fontWeight: "600" }}>{o.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        ))
      )}
      <Divider C={C} />
      <AddButton C={C} label={p.addLabel} onPress={() => change({ op: "bonusAdd" })} />
    </Section>
  );
}

function Funds({ p, C }) {
  const pct = (f, field, label) => (
    <View style={{ flex: 1, gap: 4, alignItems: "stretch" }}>
      <Text style={{ color: C.textSecondary, fontSize: 11, alignSelf: "flex-start" }}>{label}</Text>
      <ValueBox C={C} value={f[field]} suffix="%" placeholder="0" minWidth={0} radius={12} keyboard="decimal-pad" onChange={(v) => change({ op: "fund", id: f.id, field }, v)} />
    </View>
  );
  return (
    <Section p={p} C={C}>
      {p.funds.length === 0 ? (
        <Text style={{ color: C.textSecondary, fontSize: 12, textAlign: "center", padding: 14 }}>{p.empty}</Text>
      ) : (
        p.funds.map((f, i) => (
          <View key={f.id}>
            {i > 0 ? <Divider C={C} /> : null}
            <View style={{ padding: 12, gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Trash C={C} onPress={() => change({ op: "fundRemove", id: f.id })} />
                <TextInput
                  style={[nameInput(C), { fontWeight: "600" }]}
                  value={f.name}
                  onChangeText={(v) => change({ op: "fund", id: f.id, field: "name" }, v)}
                  placeholder={p.placeholder}
                  placeholderTextColor={C.textPlaceholder}
                />
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {pct(f, "employeePct", p.labels.employee)}
                {pct(f, "employerPct", p.labels.employer)}
              </View>
            </View>
          </View>
        ))
      )}
      <Divider C={C} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12 }}>
        {p.add.map((a) => (
          <TouchableOpacity key={a.key} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: C.accent }} onPress={() => change({ op: "fundAdd", preset: a.preset })} activeOpacity={0.7}>
            <Icon name="add" size={14} color={C.accent} />
            <Text style={{ color: C.accent, fontSize: 12, fontWeight: "600" }}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </Section>
  );
}

function Presets({ p, C }) {
  const time = (value, onChange) => (
    <TextInput style={{ color: C.accent, fontSize: 13, fontWeight: "600", width: 42, textAlign: "center", padding: 0 }} value={value} onChangeText={onChange} placeholder="00:00" maxLength={5} />
  );
  return (
    <Section p={p} C={C}>
      <View style={{ padding: 4 }}>
        {p.presets.map((pr, i) => (
          <View key={pr.key} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: C.divider, gap: 8 }}>
            <TextInput
              style={{ flex: 1, color: C.text, fontSize: 14, fontWeight: "700" }}
              value={pr.label}
              onChangeText={(v) => change({ op: "preset", index: i, field: "label" }, v)}
              placeholder={p.placeholder}
            />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: C.inputBg, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, direction: "ltr" }}>
              {time(pr.start, (v) => change({ op: "preset", index: i, field: "start" }, v))}
              <Text style={{ color: C.textSecondary, fontSize: 12, opacity: 0.5 }}>-</Text>
              {time(pr.end, (v) => change({ op: "preset", index: i, field: "end" }, v))}
            </View>
            <Trash C={C} onPress={() => change({ op: "presetRemove", index: i })} />
          </View>
        ))}
        <AddButton C={C} label={p.addLabel} onPress={() => change({ op: "presetAdd" })} />
      </View>
    </Section>
  );
}

function Preview({ p, C }) {
  return (
    <Section p={p} C={C}>
      {p.net ? (
        <View style={{ padding: 14, alignItems: "center" }}>
          <Text style={{ color: C.accent, fontSize: 28, fontWeight: "800" }}>{p.net}</Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
            {p.items.map((x) => (
              <Text key={x} style={{ color: C.textSecondary, fontSize: 11 }}>{x}</Text>
            ))}
          </View>
        </View>
      ) : (
        <Text style={{ color: C.textMuted, fontSize: 12, padding: 12 }}>{p.hint}</Text>
      )}
    </Section>
  );
}

const GroupTitle = ({ text, C }) => <Text style={{ color: C.textMuted, fontSize: 11, fontWeight: "700", marginBottom: 6, letterSpacing: 0.5 }}>{text}</Text>;
const Hint = ({ text, C }) => (text ? <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 6 }}>{text}</Text> : null);
const card = (C) => ({ backgroundColor: C.cardBg, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.border, overflow: "hidden" });

function Part({ p, C }) {
  switch (p.kind) {
    case "group":
      return (
        <View style={{ marginTop: 6, marginBottom: 6 }}>
          <Text style={{ color: C.textMuted, fontSize: 11, fontWeight: "700", letterSpacing: 0.5 }}>{p.title}</Text>
        </View>
      );
    case "profile":
      return <Profile p={p} C={C} />;
    case "jobs":
      return <Jobs p={p} C={C} />;
    case "banner":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.accentLight, borderRadius: C.radiusMd, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12 }}>
          <Icon name="briefcase" size={14} color={C.accent} />
          <Text style={{ color: C.accentDark, fontSize: 12, fontWeight: "700" }}>{p.text}</Text>
        </View>
      );
    case "card":
      return (
        <Section p={p} C={C}>
          {p.rows.map((r) => (
            <Row key={r.key} r={r} C={C} />
          ))}
        </Section>
      );
    case "tiers":
      return <Tiers p={p} C={C} />;
    case "bonuses":
      return <Bonuses p={p} C={C} />;
    case "funds":
      return <Funds p={p} C={C} />;
    case "presets":
      return <Presets p={p} C={C} />;
    case "preview":
      return <Preview p={p} C={C} />;
    case "notify":
      return (
        <View style={{ backgroundColor: C.cardBg, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.border, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name={p.icon} size={20} color={p.color} />
            <Text style={{ flex: 1, color: C.text, fontSize: 14 }}>{p.text}</Text>
          </View>
          {p.button ? (
            <TouchableOpacity style={{ marginTop: 10, alignSelf: "flex-start", backgroundColor: C.accent, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7 }} onPress={() => act("settingsNative", { what: "notify" })} activeOpacity={0.7}>
              <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>{p.button}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      );
    case "choices":
      return (
        <View style={{ marginBottom: 8 }}>
          <GroupTitle text={p.title} C={C} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            {p.options.map((o) => (
              <TouchableOpacity
                key={o.key}
                style={{ flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, backgroundColor: o.active ? C.accentLight : C.cardBg, borderRadius: C.radiusMd, borderWidth: o.active ? 2 : 1, borderColor: o.active ? C.accent : C.border }}
                onPress={() => change(o.op)}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ selected: o.active }}
              >
                <Icon name={o.icon} size={20} color={o.active ? C.accent : C.textSecondary} />
                <Text style={o.active ? { color: C.accent, fontSize: 13, fontWeight: "700" } : { color: C.text, fontSize: 13 }}>{o.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Hint text={p.hint} C={C} />
        </View>
      );
    case "radios":
      return (
        <View style={{ marginBottom: 8 }}>
          <GroupTitle text={p.title} C={C} />
          <View style={card(C)}>
            {p.options.map((o, i) => (
              <View key={o.key}>
                <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, paddingHorizontal: 14 }} onPress={() => change(o.op)} activeOpacity={0.7}>
                  <Icon name={o.active ? "radio-button-on" : "radio-button-off"} size={20} color={o.active ? C.accent : C.textSecondary} />
                  <Icon name={o.icon} size={16} color={o.active ? C.accent : C.textSecondary} />
                  <Text style={[{ flex: 1, color: C.text, fontSize: 14 }, o.active ? { color: C.accent, fontWeight: "700" } : null]}>{o.label}</Text>
                </TouchableOpacity>
                {i < p.options.length - 1 ? <Divider C={C} /> : null}
              </View>
            ))}
          </View>
        </View>
      );
    case "toggles":
      return (
        <View style={{ marginBottom: 8 }}>
          <GroupTitle text={p.title} C={C} />
          <View style={card(C)}>
            {p.options.map((o, i) => (
              <View key={o.key}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, paddingHorizontal: 14 }}>
                  <Toggle C={C} value={o.value} disabled={o.disabled} label={o.label} onChange={(v) => change(o.op, v)} />
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                    <Icon name={o.icon} size={16} color={o.value ? C.accent : C.textMuted} />
                    <Text style={{ color: o.value ? C.text : C.textMuted, fontSize: 14 }}>{o.label}</Text>
                  </View>
                </View>
                {i < p.options.length - 1 ? <Divider C={C} /> : null}
              </View>
            ))}
          </View>
          <Hint text={p.hint} C={C} />
          {p.button ? (
            <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, marginTop: 10, paddingVertical: 6 }} onPress={() => act("settingsNative", { what: p.button.what })} activeOpacity={0.7}>
              <Icon name={p.button.icon} size={16} color={C.accent} />
              <Text style={{ color: C.accent, fontSize: 13, fontWeight: "700" }}>{p.button.label}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      );
    case "colors":
      return (
        <View style={{ marginBottom: 8, marginTop: 8 }}>
          <GroupTitle text={p.title} C={C} />
          <View style={card(C)}>
            {p.colors.map((c, i) => (
              <View key={c.key}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 4 }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.color }} />
                  <TextInput
                    style={{ flex: 1, paddingVertical: 8, fontSize: 14, color: C.text }}
                    value={c.label}
                    onChangeText={(v) => change({ op: "shiftColor", color: c.color }, v)}
                    placeholder={p.placeholder}
                    placeholderTextColor={C.textPlaceholder}
                    maxLength={24}
                  />
                </View>
                {i < p.colors.length - 1 ? <Divider C={C} inset={46} /> : null}
              </View>
            ))}
          </View>
          <Hint text={p.hint} C={C} />
        </View>
      );
    case "data":
      return (
        <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: C.divider, marginTop: 16 }}>
          <Text style={{ color: C.textSecondary, fontSize: 14, fontWeight: "600", marginBottom: 12 }}>{p.title}</Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            {[
              { key: "backup", label: p.backup, icon: "cloud-upload-outline", color: C.accent },
              { key: "restore", label: p.restore, icon: "cloud-download-outline", color: C.red },
            ].map((b) => (
              <TouchableOpacity
                key={b.key}
                style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 12, borderRadius: C.radiusMd, borderWidth: 1, borderColor: b.color, backgroundColor: C.cardBgElevated, gap: 8 }}
                onPress={() => act("settingsNative", { what: b.key })}
                activeOpacity={0.7}
              >
                <Icon name={b.icon} size={20} color={b.color} />
                <Text style={{ color: b.color, fontSize: 14, fontWeight: "700" }}>{b.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ color: C.textSecondary, fontSize: 12, textAlign: "center", marginTop: 12, alignSelf: "stretch" }}>{p.last}</Text>
          <Text style={{ color: C.textMuted, fontSize: 11, textAlign: "center", marginTop: 6, alignSelf: "stretch" }}>{p.info}</Text>
        </View>
      );
    default:
      return null;
  }
}

export default function App() {
  const d = useData().screen;
  if (!d || !d.colors) return null;
  const C = d.colors;
  const W = d.words;
  return (
    <BottomSheet visible={d.visible} onClose={() => act("settingsClose")} backgroundColor={C.bg} handleColor={C.textMuted} padding={16}>
      <SheetHeader>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: C.accent }}>
          <TouchableOpacity onPress={() => act("settingsClose")} activeOpacity={0.6}>
            <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>{W.cancel}</Text>
          </TouchableOpacity>
          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{W.title}</Text>
          <TouchableOpacity onPress={() => act("settingsSave")} activeOpacity={0.6} disabled={!d.canSave}>
            <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600", opacity: d.canSave ? 1 : 0.5 }}>{W.save}</Text>
          </TouchableOpacity>
        </View>
      </SheetHeader>
      {d.parts.map((p) => (
        <Part key={p.key} p={p} C={C} />
      ))}
    </BottomSheet>
  );
}
