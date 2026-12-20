// The salary app's add shift and shift details sheets, running in the
// sandbox like any app built in בית. The main app keeps the shift being
// edited and changes it with the old rules (src/apps/salary/sandbox/
// shiftForm.js); this file is the layout, the pickers and the color tags.
import { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, Pressable, TextInput, Image, Modal } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useData, api, Icon, BottomSheet, SheetHeader, DatePicker, TouchArea } from "salaryapp";

const act = (name, args) => api.action(name, args || {});
const tap = () => api.haptic("selection");

// ---- colors (the tag editor's slider) ----
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function hsvToHex(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const hex = (x) => Math.round(x * 255).toString(16).padStart(2, "0");
  return ("#" + hex(f(5)) + hex(f(3)) + hex(f(1))).toUpperCase();
}
function hexToHsv(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return { h: 0, s: 1, v: 1 };
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}
const HUES = ["#FF0000", "#FFFF00", "#00FF00", "#00FFFF", "#0000FF", "#FF00FF", "#FF0000"];

function Label({ text, C, add }) {
  return (
    <View style={{ alignItems: "flex-start", marginBottom: add ? 6 : 8, marginTop: add ? 16 : 0 }}>
      <Text style={add ? { color: C.textSecondary, fontSize: 12, fontWeight: "600" } : { color: C.textMuted, fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.5 }}>{text}</Text>
    </View>
  );
}

function Header({ d, C }) {
  const add = d.mode === "add";
  const W = d.words;
  const title = (
    <View style={{ alignItems: "center" }}>
      <Text style={{ color: "#fff", fontSize: add ? 16 : 17, fontWeight: add ? "700" : "800" }}>{W.title}</Text>
      {d.jobName ? <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600", marginTop: 2 }}>{d.jobName}</Text> : null}
    </View>
  );
  if (add) {
    return (
      <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 16, backgroundColor: C.accent }}>
        <TouchableOpacity onPress={() => act("shiftCancel")} activeOpacity={0.6}>
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>{W.cancel}</Text>
        </TouchableOpacity>
        {title}
        <TouchableOpacity onPress={() => act("shiftSave")} activeOpacity={0.6}>
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>{W.save}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  return (
    <LinearGradient colors={C.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.detailsHeader}>
      <TouchableOpacity onPress={() => act("shiftCancel")} style={{ padding: 4, minWidth: 60, alignItems: "flex-start" }}>
        <Text style={{ color: "#fff", fontSize: 15, fontWeight: "500", opacity: 0.9 }}>{W.cancel}</Text>
      </TouchableOpacity>
      {title}
      <TouchableOpacity onPress={() => act("shiftSave")} style={{ padding: 4, minWidth: 60, alignItems: "flex-end" }}>
        <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>{W.save}</Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}

function PickerDone({ d, C, onPress }) {
  return (
    <TouchableOpacity style={{ paddingVertical: 10, alignItems: "center", borderTopWidth: 1, borderTopColor: C.divider, backgroundColor: C.cardBg }} onPress={onPress} activeOpacity={0.7}>
      <Text style={{ color: C.accent, fontSize: 14, fontWeight: "700" }}>{d.words.done}</Text>
    </TouchableOpacity>
  );
}

function TypeList({ d, C, onPick }) {
  return d.types.map((ty, i) => {
    const on = ty.value === d.shift.type;
    return (
      <TouchableOpacity
        key={ty.value}
        onPress={() => { tap(); onPick(ty.value); }}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: i ? 1 : 0, borderTopColor: C.divider }}
      >
        <Text style={{ color: on ? C.accent : C.text, fontSize: 17, fontWeight: on ? "700" : "400" }}>{ty.label}</Text>
        {on ? <Icon name="checkmark" size={18} color={C.accent} /> : null}
      </TouchableOpacity>
    );
  });
}

function Times({ d, C, picker, setPicker }) {
  const W = d.words;
  const field = picker === "startTime" || picker === "endTime" ? picker : null;
  return (
    <View>
      <View style={styles.row8}>
        {d.presets.map((p) => (
          <TouchableOpacity key={p.index} style={[styles.preset, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusSm }]} onPress={() => act("shiftPreset", { index: p.index })} activeOpacity={0.7}>
            <Text style={{ color: C.accent, fontSize: 13, fontWeight: "700" }}>{p.label}</Text>
            <Text style={{ color: C.textSecondary, fontSize: 10, marginTop: 2 }}>{p.sub}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {d.templates.length ? (
        <View style={[styles.row8, { flexWrap: "wrap" }]}>
          {d.templates.map((tp) => (
            <TouchableOpacity key={tp.id} style={{ backgroundColor: C.cardBg, borderRadius: C.radiusSm, borderWidth: 1, borderColor: C.border, paddingVertical: 6, paddingHorizontal: 10 }} onPress={() => act("shiftTemplate", { id: tp.id })} activeOpacity={0.7}>
              <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>{tp.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      <View style={[styles.card, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
        <View style={{ flexDirection: "row", gap: 10, padding: 12 }}>
          {[["startTime", W.start], ["endTime", W.end]].map(([f, label]) => (
            <View key={f} style={{ flex: 1, backgroundColor: C.cardBgElevated, borderRadius: C.radiusSm, padding: 10, alignItems: "center", borderWidth: 1, borderColor: C.border }}>
              <Text style={{ color: C.textSecondary, fontSize: 11, marginBottom: 6 }}>{label}</Text>
              <TouchableOpacity style={{ width: "100%", alignItems: "center" }} onPress={() => setPicker(f)} activeOpacity={0.7}>
                <Text style={{ color: C.accent, fontSize: 20, fontWeight: "700" }}>{d.shift[f]}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </View>
      {field ? (
        <View style={[styles.card, { marginTop: 8, backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
          <View style={{ alignItems: "center" }}>
            <DatePicker
              key={field}
              value={d.shift[field]}
              mode="time"
              display="spinner"
              textColor={C.text}
              themeVariant={C.isDark ? "dark" : "light"}
              onChange={(v) => { tap(); act("shiftTime", { field, time: v.time }); }}
            />
          </View>
          <PickerDone d={d} C={C} onPress={() => setPicker(null)} />
        </View>
      ) : null}
    </View>
  );
}

function Chip({ label, color, active, onPress, onLongPress, C }) {
  const fill = color || C.textSecondary;
  return (
    <TouchableOpacity
      style={[styles.chip, { borderColor: C.border, backgroundColor: C.cardBg }, color ? { borderColor: color } : null, active ? { backgroundColor: fill, borderColor: fill } : null]}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      activeOpacity={0.7}
    >
      {color && !active ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /> : null}
      {active && color ? <Icon name="checkmark" size={14} color="#fff" /> : null}
      <Text style={{ fontSize: 14, fontWeight: "600", color: active ? "#fff" : C.text, maxWidth: 120 }} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function ColorTags({ d, C, editor, setEditor }) {
  const W = d.words;
  const tags = d.tags;
  const width = Math.max(160, (d.width || 390) - 56);
  const select = (tag) => {
    tap();
    setEditor(null);
    if (!tag || tag.color === tags.color) act("shiftColor", { color: null });
    else act("shiftColor", { color: tag.color, label: tag.name || "" });
  };
  const openNew = () => {
    tap();
    setEditor({ color: tags.free, label: "", isNew: true, hsv: hexToHsv(tags.free), n: Date.now() });
  };
  const openEdit = (tag) => {
    tap();
    setEditor({ color: tag.color, label: tag.name || "", isNew: false, n: Date.now() });
  };
  const save = () => {
    if (!editor) return;
    tap();
    act("shiftColor", { color: editor.color, label: (editor.label || "").trim() });
    setEditor(null);
  };
  const pickHsv = (hsv) => setEditor((e) => (e ? { ...e, hsv, color: hsvToHex(hsv.h, hsv.s, hsv.v) } : e));
  const hsv = editor && editor.hsv ? editor.hsv : null;
  return (
    <View style={{ backgroundColor: C.cardBg, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.border, paddingVertical: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12 }}>
        <Chip C={C} label={W.none} active={!tags.color} onPress={() => select(null)} />
        {tags.list.map((tg) => (
          <Chip key={tg.color} C={C} color={tg.color} label={tg.label} active={tg.color === tags.color} onPress={() => select(tg)} onLongPress={() => openEdit(tg)} />
        ))}
        <TouchableOpacity style={[styles.chip, { borderStyle: "dashed", borderColor: C.accent, backgroundColor: C.cardBg, gap: 2 }]} onPress={openNew} activeOpacity={0.7}>
          <Icon name="add" size={16} color={C.accent} />
          <Text style={{ fontSize: 14, fontWeight: "600", color: C.accent }}>{W.newTag}</Text>
        </TouchableOpacity>
      </View>
      {editor ? (
        <View style={{ marginTop: 12, marginHorizontal: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.divider }}>
          {editor.isNew ? (
            <View>
              {/* Ready colors: tap to use, hold 4 seconds for more options. */}
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
                {tags.swatches.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => { tap(); pickHsv(hexToHsv(c)); }}
                    onLongPress={() => { api.haptic("success"); setEditor((e) => ({ ...e, color: c, hsv: hexToHsv(c), advanced: true })); }}
                    delayLongPress={4000}
                    style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: c === editor.color ? c : "transparent", alignItems: "center", justifyContent: "center" }}
                  >
                    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c }} />
                  </Pressable>
                ))}
              </View>
              {editor.advanced ? (
                // Saturation (across) and brightness (down) for the hue.
                <TouchArea
                  every={30}
                  style={{ height: 150, borderRadius: 12, overflow: "hidden", marginBottom: 10 }}
                  onMove={(p) => pickHsv({ h: hsv.h, s: clamp(p.x / width, 0, 1), v: clamp(1 - p.y / 150, 0, 1) })}
                >
                  <LinearGradient colors={["#FFFFFF", hsvToHex(hsv.h, 1, 1)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }}>
                    <LinearGradient colors={["rgba(0,0,0,0)", "#000000"]} style={{ flex: 1 }} />
                  </LinearGradient>
                  <View style={{ position: "absolute", left: clamp(hsv.s * width - 10, 0, width - 20), top: clamp((1 - hsv.v) * 150 - 10, 0, 130), width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#fff" }} />
                </TouchArea>
              ) : null}
              {/* A long rainbow bar: hold and slide a finger along it. */}
              <TouchArea every={30} style={{ height: 28, borderRadius: 14, overflow: "hidden", direction: "ltr" }} onMove={(p) => pickHsv({ ...hsv, h: clamp(p.x / width, 0, 0.999) * 360 })}>
                <LinearGradient colors={HUES} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
                <View style={{ position: "absolute", top: -2, left: clamp((hsv.h / 360) * width - 16, 0, width - 32), width: 32, height: 32, borderRadius: 16, borderWidth: 3, borderColor: "#fff", backgroundColor: hsvToHex(hsv.h, 1, 1) }} />
              </TouchArea>
              <View style={{ height: 34, borderRadius: 10, marginTop: 10, backgroundColor: editor.color, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 12, color: hsv.v > 0.6 && hsv.s < 0.5 ? "#000" : "#fff" }}>{editor.color}</Text>
              </View>
              {editor.advanced ? (
                <TextInput
                  key={"hex" + editor.n}
                  defaultValue={editor.color}
                  autoCapitalize="characters"
                  maxLength={7}
                  onChangeText={(v) => { const x = (v[0] === "#" ? v : "#" + v).toUpperCase(); if (/^#[0-9A-F]{6}$/.test(x)) pickHsv(hexToHsv(x)); }}
                  style={{ marginTop: 10, height: 40, paddingHorizontal: 12, borderRadius: C.radiusSm, borderWidth: 1, borderColor: C.border, backgroundColor: C.inputBg, color: C.text, fontSize: 14, direction: "ltr" }}
                />
              ) : null}
              {editor.advanced ? (
                <TouchableOpacity onPress={() => setEditor((e) => ({ ...e, advanced: false }))} style={{ alignSelf: "flex-end", paddingVertical: 8 }}>
                  <Text style={{ color: C.accent, fontSize: 12, fontWeight: "600" }}>{W.less}</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ alignItems: "flex-start", marginTop: 8 }}>
                  <Text style={{ fontSize: 11, color: C.textMuted }}>{W.holdHint}</Text>
                </View>
              )}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: editor.color }} />
            <TextInput
              key={"label" + editor.n}
              defaultValue={editor.label}
              onChangeText={(v) => setEditor((e) => (e ? { ...e, label: v } : e))}
              placeholder={W.tagPlaceholder}
              placeholderTextColor={C.textPlaceholder}
              maxLength={20}
              returnKeyType="done"
              onSubmitEditing={save}
              style={{ flex: 1, minWidth: 0, height: 40, paddingHorizontal: 12, borderRadius: C.radiusSm, backgroundColor: C.inputBg, fontSize: 14, color: C.text }}
            />
            <TouchableOpacity style={{ height: 40, paddingHorizontal: 16, borderRadius: C.radiusSm, alignItems: "center", justifyContent: "center", backgroundColor: editor.color }} onPress={save} activeOpacity={0.8}>
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{editor.isNew ? W.add : W.update}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : tags.list.length ? (
        <View style={{ alignItems: "flex-start", marginTop: 8, paddingHorizontal: 12 }}>
          <Text style={{ fontSize: 11, color: C.textMuted }}>{W.tagHint}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Breakdown({ d, C }) {
  const [open, setOpen] = useState(true);
  return (
    <View>
      <View style={{ marginTop: 16, marginBottom: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "600" }}>{d.words.overtime}</Text>
        <TouchableOpacity onPress={() => setOpen(!open)} activeOpacity={0.7}>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={16} color={C.textSecondary} />
        </TouchableOpacity>
      </View>
      {open ? (
        <View style={[styles.card, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
          {d.breakdown.length === 0 ? (
            <View style={{ padding: 12, alignItems: "flex-start" }}>
              <Text style={{ color: C.textMuted, fontSize: 12 }}>{d.words.noOvertime}</Text>
            </View>
          ) : (
            d.breakdown.map((b, i) => (
              <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: C.divider }}>
                {b.amount ? <Text style={{ color: C.text, fontSize: 12, fontWeight: "700" }}>{b.amount}</Text> : null}
                <Text style={{ color: C.textSecondary, fontSize: 11 }}>{b.details}</Text>
                <Text style={{ color: C.textMuted, fontSize: 11 }}>{b.hours}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

function Notes({ d, C, k }) {
  return (
    <View style={{ backgroundColor: C.cardBg, borderRadius: d.mode === "add" ? C.radiusMd : C.radiusLg, borderWidth: d.mode === "add" ? 1 : 0, borderColor: C.border, padding: 12, height: 100 }}>
      <TextInput
        key={"notes" + k}
        defaultValue={d.shift.notes}
        onChangeText={(v) => act("shiftText", { field: "notes", value: v })}
        multiline
        placeholder={d.words.notesPlaceholder}
        placeholderTextColor={d.mode === "add" ? C.textPlaceholder : C.textMuted}
        textAlignVertical="top"
        style={{ flex: 1, color: C.text, fontSize: 14 }}
      />
    </View>
  );
}

// ---- the quick add sheet ----
function AddBody({ d, C, k, picker, setPicker, editor, setEditor }) {
  const W = d.words;
  const box = { minWidth: 120, backgroundColor: C.inputBg, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" };
  return (
    <View>
      <Label text={W.dayDetails} C={C} add />
      <View style={[styles.card, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
        <TouchableOpacity style={styles.addRow} onPress={() => setPicker("date")} activeOpacity={0.7}>
          <Text style={{ color: C.text, fontSize: 14 }}>{W.shiftDate}</Text>
          <View style={box}>
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "700" }}>{d.date}</Text>
          </View>
        </TouchableOpacity>
        <View style={{ height: 1, backgroundColor: C.divider, marginStart: 12 }} />
        <View style={styles.addRow}>
          <Text style={{ color: C.text, fontSize: 14 }}>{W.shiftType}</Text>
          <TouchableOpacity style={box} onPress={() => setPicker("type")} activeOpacity={0.7}>
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "700" }}>{d.shift.typeLabel}</Text>
          </TouchableOpacity>
        </View>
        <View style={{ height: 1, backgroundColor: C.divider, marginStart: 12 }} />
        <View style={{ padding: 12, gap: 8 }}>
          <View style={{ alignItems: "flex-start" }}>
            <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{W.bonus}</Text>
          </View>
          <View style={{ backgroundColor: C.inputBg, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: C.border }}>
            <TextInput
              key={"bonus" + k}
              defaultValue={d.shift.bonus}
              onChangeText={(v) => act("shiftText", { field: "bonus", value: v })}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={C.textPlaceholder}
              style={{ color: C.accent, fontSize: 15, fontWeight: "700", textAlign: "center", width: "100%" }}
            />
          </View>
        </View>
      </View>

      {picker === "date" ? (
        <View style={{ alignItems: "center", marginTop: 8 }}>
          <DatePicker value={d.date} mode="date" display="spinner" textColor={C.text} themeVariant={C.isDark ? "dark" : "light"} onChange={(v) => act("shiftDate", { date: v.date })} />
          <PickerDone d={d} C={C} onPress={() => setPicker(null)} />
        </View>
      ) : null}
      {picker === "type" ? (
        <View style={[styles.card, { marginTop: 8, backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
          <TypeList d={d} C={C} onPick={(v) => act("shiftType", { type: v })} />
          <PickerDone d={d} C={C} onPress={() => setPicker(null)} />
        </View>
      ) : null}

      <Label text={W.colorTitle} C={C} add />
      <ColorTags d={d} C={C} editor={editor} setEditor={setEditor} />

      <Label text={W.times} C={C} add />
      {d.shift.timed ? (
        <Times d={d} C={C} picker={picker} setPicker={setPicker} />
      ) : (
        <View style={{ backgroundColor: C.cardBg, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.border, padding: 12, alignItems: "flex-start" }}>
          <Text style={{ color: C.textSecondary, fontSize: 12, lineHeight: 18 }}>{d.shift.info}</Text>
        </View>
      )}

      <Label text={W.notesTitle} C={C} add />
      <Notes d={d} C={C} k={k} />

      <Label text={W.attachments} C={C} add />
      <View style={[styles.card, { backgroundColor: C.cardBg, borderColor: C.border, borderRadius: C.radiusMd }]}>
        {d.receiptImage ? (
          <View style={styles.addAttach}>
            <View style={styles.rowGap6}>
              <Icon name="image-outline" size={16} color={C.accent} />
              <Text style={{ color: C.green, fontSize: 13, fontWeight: "600" }}>{W.receiptAdded}</Text>
            </View>
            <TouchableOpacity style={{ padding: 4 }} onPress={() => act("shiftRemoveImage")}>
              <Icon name="close-circle" size={24} color={C.red} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.addBtn} onPress={() => act("shiftPickImage")} activeOpacity={0.7}>
            <Icon name="camera-outline" size={20} color={C.accent} />
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "600" }}>{W.addReceipt}</Text>
          </TouchableOpacity>
        )}
        <View style={{ height: 1, backgroundColor: C.divider, marginHorizontal: 12 }} />
        {d.attachedFile ? (
          <View style={styles.addAttach}>
            <View style={{ flex: 1 }}>
              <View style={styles.rowGap6}>
                <Icon name="document-outline" size={16} color={C.red} />
                <Text style={{ color: C.green, fontSize: 13, fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>{d.attachedFile.name}</Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                <TouchableOpacity style={styles.rowGap6} onPress={() => act("shiftOpenFile")} activeOpacity={0.7}>
                  <Icon name="open-outline" size={14} color={C.accent} />
                  <Text style={{ color: C.accent, fontSize: 12, fontWeight: "600" }}>{W.open}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.rowGap6} onPress={() => act("shiftShareFile")} activeOpacity={0.7}>
                  <Icon name="share-outline" size={14} color={C.textSecondary} />
                  <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "600" }}>{W.share}</Text>
                </TouchableOpacity>
              </View>
            </View>
            <TouchableOpacity style={{ padding: 4 }} onPress={() => act("shiftRemoveFile")}>
              <Icon name="close-circle" size={24} color={C.red} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.addBtn} onPress={() => act("shiftPickFile")} activeOpacity={0.7}>
            <Icon name="document-attach-outline" size={20} color={C.accent} />
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "600" }}>{W.addPdf}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={{ height: 30 }} />
    </View>
  );
}

// ---- the shift details sheet ----
function DetailsBody({ d, C, k, picker, setPicker, editor, setEditor, openDup }) {
  const W = d.words;
  const card = [styles.dCard, { backgroundColor: C.cardBg, borderColor: C.tint, borderRadius: C.radiusLg }, C.shadowSm];
  const item = (icon, value, label, onPress) => (
    <TouchableOpacity style={card} onPress={onPress} activeOpacity={0.7}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name={icon} size={18} color={C.accent} />
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          <Text style={{ color: C.accent, fontSize: 16, fontWeight: "800" }}>{value}</Text>
        </View>
        <Text style={{ color: C.textSecondary, fontSize: 14, fontWeight: "500" }}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
  const dashed = { height: 60, backgroundColor: C.cardBg, borderRadius: C.radiusLg, borderStyle: "dashed", borderWidth: 1, borderColor: C.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 };
  return (
    <View>
      <View style={styles.section}>
        <Label text={W.dayDetails} C={C} />
        {item("calendar-outline", d.date, W.date, () => setPicker("date"))}
        {item("bookmark-outline", d.shift.typeLabel, W.type, () => setPicker("type"))}
      </View>
      <View style={styles.section}>
        <Label text={W.colorTitle} C={C} />
        <ColorTags d={d} C={C} editor={editor} setEditor={setEditor} />
      </View>
      <View style={styles.section}>
        <Label text={W.times} C={C} />
        {d.shift.timed ? (
          <Times d={d} C={C} picker={picker} setPicker={setPicker} />
        ) : (
          <View style={{ backgroundColor: "rgba(62, 142, 208, 0.05)", padding: 16, borderRadius: C.radiusLg, borderWidth: 1, borderColor: "rgba(62, 142, 208, 0.1)", alignItems: "flex-start" }}>
            <Text style={{ color: C.accent, fontSize: 13, lineHeight: 20, fontWeight: "500" }}>{d.shift.info}</Text>
          </View>
        )}
      </View>
      <View style={styles.section}>
        <Label text={W.pay} C={C} />
        <Breakdown d={d} C={C} />
      </View>
      {d.customFields.length ? (
        <View style={styles.section}>
          <Label text={W.extraFields} C={C} />
          <View style={[{ backgroundColor: C.cardBg, borderRadius: C.radiusLg, paddingHorizontal: 12 }, C.shadowSm]}>
            {d.customFields.map((f, i) => (
              <View key={f.key} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: i < d.customFields.length - 1 ? 0.5 : 0, borderBottomColor: C.border }}>
                <View style={{ flex: 1, alignItems: "flex-start" }}>
                  <Text style={{ fontSize: 15, color: C.text }} numberOfLines={1}>{f.label}</Text>
                </View>
                <TextInput
                  key={f.key + k}
                  defaultValue={String(d.shift.custom[f.key] ?? "")}
                  onChangeText={(v) => act("shiftText", { field: "custom." + f.key, value: v })}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={C.textMuted}
                  accessibilityLabel={f.label}
                  style={{ width: 110, fontSize: 17, fontWeight: "700", color: C.text, textAlign: "center", paddingVertical: 4, borderRadius: 8, backgroundColor: C.bg }}
                />
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.section}>
        <Label text={W.notesTitle} C={C} />
        <Notes d={d} C={C} k={k} />
      </View>
      <View style={styles.section}>
        <TouchableOpacity style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.tint, padding: 12, borderRadius: C.radiusMd, borderWidth: 1, borderColor: C.tintStrong }} onPress={openDup}>
          <Icon name="copy-outline" size={16} color={C.accent} />
          <Text style={{ color: C.accent, fontSize: 13, fontWeight: "700" }}>{W.duplicate}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.section}>
        <Label text={W.attachments} C={C} />
        {d.receiptImage ? (
          <View style={{ borderRadius: C.radiusLg, overflow: "hidden", height: 200, backgroundColor: C.tintStrong }}>
            <TouchableOpacity activeOpacity={0.85} onPress={() => act("shiftViewImage")}>
              <Image source={{ uri: d.receiptImage }} style={{ width: "100%", height: "100%" }} />
            </TouchableOpacity>
            <TouchableOpacity style={{ position: "absolute", top: 8, right: 8 }} onPress={() => act("shiftRemoveImage")}>
              <Icon name="close-circle" size={26} color={C.red} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={dashed} onPress={() => act("shiftPickImage")}>
            <Icon name="camera" size={24} color={C.accent} />
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "700" }}>{W.addReceipt}</Text>
          </TouchableOpacity>
        )}
        <View style={{ height: 10 }} />
        {d.attachedFile ? (
          <TouchableOpacity
            style={[{ flexDirection: "row", alignItems: "center", backgroundColor: C.cardBg, borderRadius: C.radiusLg, padding: 12, borderWidth: 1, borderColor: C.tint }, C.shadowSm]}
            onPress={() => act("shiftOpenFile")}
            onLongPress={() => act("shiftShareFile")}
            delayLongPress={500}
            activeOpacity={0.75}
          >
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: "rgba(239,68,68,0.08)", justifyContent: "center", alignItems: "center" }}>
                <Icon name="document-text" size={22} color={C.red} />
              </View>
              <View style={{ flex: 1, alignItems: "flex-start" }}>
                <Text style={{ color: C.text, fontSize: 13, fontWeight: "700" }} numberOfLines={1}>{d.attachedFile.name}</Text>
                <Text style={{ color: C.textMuted, fontSize: 10, marginTop: 3 }}>{W.fileHint}</Text>
              </View>
            </View>
            <TouchableOpacity style={{ padding: 4, marginStart: 4 }} onPress={() => act("shiftRemoveFile")} hitSlop={8}>
              <Icon name="close-circle" size={24} color={C.red} />
            </TouchableOpacity>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={dashed} onPress={() => act("shiftPickFile")}>
            <Icon name="document-attach" size={24} color={C.accent} />
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "700" }}>{W.addPdf}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={{ height: 60 }} />
    </View>
  );
}

// The details sheet's date and type pickers: a card over the sheet.
function PickerOverlay({ d, C, picker, setPicker }) {
  const open = picker === "date" || picker === "type";
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: C.isDark ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.55)" }}>
        <Pressable style={{ flex: 1 }} onPress={() => setPicker(null)} />
        <View style={[{ backgroundColor: C.cardBg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34 }, C.shadowLg]}>
          {picker === "date" ? (
            <View style={{ alignItems: "center" }}>
              <DatePicker value={d.date} mode="date" display="spinner" textColor={C.text} themeVariant={C.isDark ? "dark" : "light"} onChange={(v) => act("shiftDate", { date: v.date })} />
            </View>
          ) : picker === "type" ? (
            <TypeList d={d} C={C} onPick={(v) => act("shiftType", { type: v })} />
          ) : null}
          <TouchableOpacity style={{ backgroundColor: C.accent, padding: 16, borderRadius: 16, alignItems: "center", marginTop: 10 }} onPress={() => setPicker(null)}>
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>{d.words.done}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function DuplicateSheet({ d, C, visible, onClose }) {
  const [day, setDay] = useState(d.date);
  useEffect(() => {
    if (visible) setDay(d.date);
  }, [visible]);
  return (
    <BottomSheet visible={visible} onClose={onClose} backgroundColor={C.cardBg} handleColor={C.handle}>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: "700", textAlign: "center", marginBottom: 8 }}>{d.words.dupTitle}</Text>
      <View style={{ alignItems: "center", justifyContent: "center", minHeight: 200 }}>
        <DatePicker value={day} mode="date" display="inline" minimumDate="2020-01-01" maximumDate="2030-12-31" themeVariant={C.isDark ? "dark" : "light"} accentColor={C.accent} onChange={(v) => setDay(v.date)} />
      </View>
      <TouchableOpacity style={{ backgroundColor: C.accent, padding: 16, borderRadius: 16, alignItems: "center", marginTop: 10 }} onPress={() => { act("shiftDuplicate", { date: day }); onClose(); }}>
        <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800" }}>{d.words.dupNow}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={{ padding: 14, alignItems: "center", marginTop: 6 }} onPress={onClose}>
        <Text style={{ color: C.textSecondary, fontSize: 15 }}>{d.words.cancel}</Text>
      </TouchableOpacity>
    </BottomSheet>
  );
}

export default function App() {
  const d = useData().screen;
  const [picker, setPicker] = useState(null);
  const [editor, setEditor] = useState(null);
  const [dup, setDup] = useState(false);
  const key = d ? d.openKey : 0;
  // Each time the sheet opens, the pickers and the tag editor start closed.
  useEffect(() => {
    setPicker(null);
    setEditor(null);
    setDup(false);
  }, [key]);
  if (!d || !d.colors) return null;
  const C = d.colors;
  const body = { d, C, k: key, picker, setPicker, editor, setEditor };
  return (
    <BottomSheet visible={d.visible} onClose={() => act("shiftCancel")} backgroundColor={C.bg} handleColor={C.handle} padding={16}>
      <SheetHeader>
        <Header d={d} C={C} />
      </SheetHeader>
      {d.mode === "add" ? <AddBody {...body} /> : <DetailsBody {...body} openDup={() => setDup(true)} />}
      {d.mode === "add" ? null : <PickerOverlay d={d} C={C} picker={picker} setPicker={setPicker} />}
      {d.mode === "add" ? null : <DuplicateSheet d={d} C={C} visible={dup} onClose={() => setDup(false)} />}
    </BottomSheet>
  );
}

// Rows follow the language: right to left in Hebrew, left to right in English.
const styles = {
  detailsHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14 },
  section: { marginBottom: 24 },
  card: { overflow: "hidden", borderWidth: 1 },
  dCard: { padding: 14, marginBottom: 10, borderWidth: 1 },
  row8: { flexDirection: "row", gap: 8, marginBottom: 8 },
  preset: { flex: 1, borderWidth: 1, paddingVertical: 8, alignItems: "center" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1.5 },
  addRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 12, height: 46 },
  addAttach: { padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  addBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 12 },
  rowGap6: { flexDirection: "row", alignItems: "center", gap: 6 },
};
