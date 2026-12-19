import React, { useState, useEffect, useMemo, useRef } from "react";
import useModalSheet from "../hooks/useModalSheet.js";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  TextInput,
} from "react-native";
import { BottomSheetModal, BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { Ionicons } from "@expo/vector-icons";
import { darkTheme as T, themedStyles } from "../constants/theme.js";
import { calculateNetSalary } from "../utils/calculations.js";
import { getFilteredShiftsForMonth } from "../utils/shiftFilters.js";
import {
  validateConfig,
  normalizeConfig,
} from "../utils/validation.js";
import SettingsProfile from "./settings/SettingsProfile.js";
import SettingsSalary from "./settings/SettingsSalary.js";
import SettingsOvertime from "./settings/SettingsOvertime.js";
import DataManagement from "./settings/DataManagement.js";
import SettingsShiftColors from "./settings/SettingsShiftColors.js";
import SettingsModules from "./settings/SettingsModules.js";
import SettingsFunds from "./settings/SettingsFunds.js";
import SettingsBonuses from "./settings/SettingsBonuses.js";
import SettingsJobs from "./settings/SettingsJobs.js";
import SettingsAppLock from "./settings/SettingsAppLock.js";
import SettingsWorkAlert from "./settings/SettingsWorkAlert.js";
import SettingsNotificationPermission from "./settings/SettingsNotificationPermission.js";
import { monthKeyOf } from "../utils/bonuses.js";
import {
  isEndOfMonthCycle,
  describeSalaryCycle,
} from "../utils/salaryCycle.js";
import {
  getJobs,
  getJob,
  getJobConfig,
  applyJobConfig,
  calculateShiftEarned,
} from "../utils/jobs.js";

export default function SettingsModal({
  visible,
  fullConfig,
  onSave,
  onClose,
  shiftsByJob,
  displayDate,
  onRestore,
  backupPayload,
  initialSection,
  onThemeChange,
}) {
  const sheet = useModalSheet(visible, onClose);
  // Opened from a side menu shortcut: scroll to that part once it is laid out.
  const scrollRef = useRef(null);
  const anchors = useRef({});
  const pendingSection = useRef(null);
  const scrollToSection = (key) => {
    const y = anchors.current[key];
    if (y == null || !scrollRef.current) return false;
    scrollRef.current.scrollTo({ y: Math.max(0, y - 8), animated: false });
    return true;
  };
  const anchor = (key) => (e) => {
    anchors.current[key] = e.nativeEvent.layout.y;
    if (pendingSection.current === key && scrollToSection(key)) {
      pendingSection.current = null;
    }
  };
  useEffect(() => {
    if (!visible) return;
    pendingSection.current = initialSection || null;
    if (initialSection && scrollToSection(initialSection)) {
      pendingSection.current = null;
    }
  }, [visible, initialSection]);
  const snapPoints = useMemo(() => ["95%"], []);
  // The whole config (all jobs) is edited; the pay sections below show the
  // job chosen in "העבודות שלי".
  const [localFull, setLocalFull] = useState(fullConfig);
  const [editingJobId, setEditingJobId] = useState(fullConfig.activeJobId);

  // Start from the saved config each time the sheet opens. Not when the
  // saved config changes while open: picking a theme saves it at once, and
  // that must not wipe the other edits not saved yet.
  const latestFull = useRef(fullConfig);
  latestFull.current = fullConfig;
  useEffect(() => {
    if (visible) {
      setLocalFull(latestFull.current);
      setEditingJobId(latestFull.current.activeJobId);
    }
  }, [visible]);

  const jobs = getJobs(localFull);
  const editingJob = getJob(localFull, editingJobId);
  const localConfig = useMemo(
    () => normalizeConfig(getJobConfig(localFull, editingJob?.id)),
    [localFull, editingJob?.id],
  );

  const errors = useMemo(() => validateConfig(localConfig), [localConfig]);

  // Every job must be valid before saving, not only the one on screen.
  const jobErrors = useMemo(() => {
    const out = {};
    jobs.forEach((j) => {
      if (!j.name || !j.name.trim()) {
        out[j.id] = "חסר שם לעבודה";
        return;
      }
      if (!j.isPrimary && j.taxCoordination) {
        const rate = Number(j.coordinatedTaxRate);
        if (j.coordinatedTaxRate === "" || !Number.isFinite(rate) || rate < 0 || rate > 50) {
          out[j.id] = "שיעור מס בתיאום: 0-50%";
          return;
        }
        if (j.coordinationThreshold !== undefined && String(j.coordinationThreshold).trim() !== "") {
          const threshold = Number(j.coordinationThreshold);
          if (!Number.isFinite(threshold) || threshold < 0) {
            out[j.id] = "סכום התיאום חייב להיות מספר חיובי";
            return;
          }
          // A monthly gross below ₪1,000 is almost surely typed in thousands
          // ("24" for 24,000), which taxes nearly all pay at the higher rate.
          if (threshold > 0 && threshold < 1000) {
            out[j.id] = "הזן את הסכום המלא בשקלים, למשל 24000 (לא 24)";
            return;
          }
          const above = Number(j.coordinationAboveRate);
          if (
            threshold > 0 &&
            (String(j.coordinationAboveRate ?? "").trim() === "" ||
              !Number.isFinite(above) || above < 0 || above > 50)
          ) {
            out[j.id] = "שיעור מס מעל הסכום: 0-50%";
            return;
          }
          const startMonth = Number(j.coordinationStartMonth ?? 1);
          if (threshold > 0 && !(Number.isInteger(startMonth) && startMonth >= 1 && startMonth <= 12)) {
            out[j.id] = "חודש תחילת התיאום: 1-12";
            return;
          }
        }
      }
      const errs = validateConfig(normalizeConfig(getJobConfig(localFull, j.id)));
      if (Object.keys(errs).length > 0) out[j.id] = "יש שדות לא תקינים בהגדרות של עבודה זו";
    });
    return out;
  }, [localFull]);

  const canSave =
    Object.keys(errors).length === 0 && Object.keys(jobErrors).length === 0;

  const handleConfigChange = (field, value) => {
    setLocalFull((prev) =>
      applyJobConfig(
        prev,
        { ...normalizeConfig(getJobConfig(prev, editingJob?.id)), [field]: value },
        editingJob?.id,
      ),
    );
  };

  const handleConfigPatch = (patch) => {
    setLocalFull((prev) =>
      applyJobConfig(
        prev,
        { ...normalizeConfig(getJobConfig(prev, editingJob?.id)), ...patch },
        editingJob?.id,
      ),
    );
  };

  const handleJobsChange = (nextJobs) =>
    setLocalFull((prev) => ({ ...prev, jobs: nextJobs }));

  const previewStats = useMemo(() => {
    if (!canSave || !shiftsByJob || !displayDate || !editingJob) return null;
    const shifts = shiftsByJob[editingJob.id] || {};
    const monthlyShifts = getFilteredShiftsForMonth(
      shifts,
      localConfig,
      displayDate.getMonth(),
      displayDate.getFullYear(),
      (d, s) => calculateShiftEarned(d, s, localConfig, shifts),
    );
    return calculateNetSalary(monthlyShifts, localConfig, monthKeyOf(displayDate));
  }, [canSave, shiftsByJob, displayDate, localConfig, editingJob?.id]);

  return (
    <BottomSheetModal
      {...sheet}
      snapPoints={snapPoints}
      // bottom-sheet v5 sizes to content by default; keep the fixed height.
      enableDynamicSizing={false}
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.sheetHandle}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
    >
      <View style={styles.container}>
        <View style={styles.header}>
            <TouchableOpacity onPress={onClose} activeOpacity={0.6}>
              <Text style={styles.headerBtnText}>ביטול</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>הגדרות</Text>
            <TouchableOpacity
              onPress={() => {
                if (canSave) onSave(localFull);
              }}
              activeOpacity={0.6}
              disabled={!canSave}
            >
              <Text
                style={[
                  styles.headerBtnText,
                  !canSave && styles.headerBtnDisabled,
                ]}
              >
                שמור
              </Text>
            </TouchableOpacity>
          </View>

          <BottomSheetScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <View onLayout={anchor("profile")} />
            <GroupLabel title="בסיסי" />
            <SettingsProfile
              config={localConfig}
              onChange={handleConfigChange}
              errors={errors}
            />

            <SettingsJobs
              jobs={jobs}
              editingJobId={editingJob?.id}
              onSelectEdit={setEditingJobId}
              onChangeJobs={handleJobsChange}
              jobErrors={jobErrors}
            />

            {jobs.length > 1 && (
              <View style={styles.jobBanner}>
                <Ionicons name="briefcase" size={14} color={T.accent} />
                <Text style={styles.jobBannerText}>
                  ההגדרות מכאן והלאה הן של: {editingJob?.name}
                </Text>
              </View>
            )}

            <Section
              title="מחזור שכר"
              icon="calendar-outline"
              helper={describeSalaryCycle(localConfig)}
            >
              <View style={styles.switchRow}>
                <Text style={styles.label}>סוג מחזור</Text>
                <View style={styles.segment}>
                  {[
                    { key: "month", label: "חודשי" },
                    { key: "dates", label: "תאריכים" },
                  ].map((opt) => {
                    const active =
                      (opt.key === "month") === isEndOfMonthCycle(localConfig);
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                        onPress={() =>
                          handleConfigPatch(
                            opt.key === "month"
                              ? { salaryCycleEndOfMonth: true, salaryStartDay: "1", salaryEndDay: "31" }
                              : { salaryCycleEndOfMonth: false, salaryStartDay: "25", salaryEndDay: "24" },
                          )
                        }
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              {isEndOfMonthCycle(localConfig) ? (
                <Text style={styles.helperText}>
                  מה-1 ועד היום האחרון בחודש: 28 או 29 בפברואר, 30 או 31 בשאר החודשים
                </Text>
              ) : (
                <>
                  <View style={styles.cardDivider} />
                  {[
                    {
                      field: "salaryStartDay",
                      label: "יום התחלה",
                      // The cycle ends the day before the next one starts.
                      patch: (n) => ({ salaryEndDay: String(n === 1 ? 31 : n - 1) }),
                    },
                    {
                      field: "salaryEndDay",
                      label: "יום סיום",
                      patch: (n) => ({ salaryStartDay: String(n === 31 ? 1 : n + 1) }),
                    },
                  ].map(({ field, label, patch }) => (
                    <View key={field} style={styles.rangeRow}>
                      <Text style={styles.label}>{label}</Text>
                      <View style={styles.rangeBox}>
                        <TextInput
                          style={[styles.rangeInput, errors[field] && styles.inputError]}
                          value={String(localConfig[field] ?? "")}
                          onChangeText={(v) => {
                            const n = parseInt(v, 10);
                            handleConfigPatch({
                              [field]: v,
                              ...(Number.isInteger(n) && n >= 1 && n <= 31 ? patch(n) : {}),
                            });
                          }}
                          keyboardType="numeric"
                          maxLength={2}
                          placeholderTextColor={T.textPlaceholder}
                        />
                      </View>
                    </View>
                  ))}
                  {errors.salaryStartDay || errors.salaryEndDay ? (
                    <Text style={styles.errorText}>טווח תקין: 1-31</Text>
                  ) : null}
                  <Text style={styles.helperText}>
                    יום שאין בחודש (29–31) עובר ליום האחרון של אותו חודש
                  </Text>
                </>
              )}
            </Section>

            <View onLayout={anchor("salary")} />
            <GroupLabel title="שכר" />
            <SettingsSalary
              config={localConfig}
              onChange={handleConfigChange}
              errors={errors}
            />

            <SettingsOvertime
              config={localConfig}
              onChange={handleConfigChange}
              errors={errors}
            />

            <Section
              title="הפסקות"
              icon="pause-circle-outline"
              helper="קיזוז אוטומטי למשמרות ארוכות"
            >
              <View style={styles.switchRow}>
                <Text style={styles.label}>לקזז הפסקה אוטומטית?</Text>
                <Switch
                  value={localConfig.isBreakDeducted}
                  onValueChange={(v) =>
                    handleConfigChange("isBreakDeducted", v)
                  }
                  trackColor={{ false: T.border, true: T.green }}
                  thumbColor="#fff"
                />
              </View>
              {localConfig.isBreakDeducted && (
                <>
                  <View style={styles.cardDivider} />
                  <SettingRow
                    label="דקות לקיזוז"
                    value={localConfig.breakDeduction}
                    onChange={(v) => handleConfigChange("breakDeduction", v)}
                    suffix="דק׳"
                    error={errors.breakDeduction}
                  />
                </>
              )}
            </Section>

            <GroupLabel title="מתקדם" />
            <Section title="מתקדם" icon="options-outline">
              <SettingRow
                label="נקודות זיכוי"
                value={localConfig.creditPoints}
                onChange={(v) => handleConfigChange("creditPoints", v)}
                helper="משותף לכל העבודות. נחשב רק בעבודה הראשית"
                error={errors.creditPoints}
              />
              <View style={styles.cardDivider} />
              <SettingRow
                label="אחוז פנסיה עובד"
                value={Math.round((localConfig.pensionRate || 0) * 100)}
                onChange={(v) =>
                  handleConfigChange("pensionRate", Number(v) / 100)
                }
                helper="לדוגמה: 6"
                suffix="%"
                error={errors.pensionRate}
              />
            </Section>

            <SettingsBonuses
              config={localConfig}
              onChange={handleConfigChange}
              displayDate={displayDate}
              error={errors.bonuses}
            />

            <SettingsFunds
              config={localConfig}
              onChange={handleConfigChange}
              error={errors.extraFunds}
            />

            <GroupLabel title="קיצורי דרך (Presets)" />
            <Section
              title="זמני משמרות קבועים"
              icon="flash-outline"
              helper="הוסף או ערוך זמנים שמופיעים בהוספת משמרת"
            >
              <PresetsEditor
                presets={localConfig.presets || []}
                onChange={(p) => handleConfigChange("presets", p)}
              />
            </Section>

            <GroupLabel title="סיכום" />
            <Section
              title="תצוגה מקדימה"
              icon="analytics-outline"
              helper="חישוב נטו חודשי לפי הנתונים"
            >
              {previewStats ? (
                <View style={styles.previewCard}>
                  <Text style={styles.previewNet}>
                    ₪{previewStats.net.toLocaleString()}
                  </Text>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewItem}>
                      ברוטו: ₪{previewStats.gross}
                    </Text>
                    <Text style={styles.previewItem}>
                      שעות: {previewStats.totalHours}
                    </Text>
                    <Text style={styles.previewItem}>
                      משמרות: {previewStats.shiftCount}
                    </Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.previewHint}>
                  תקן ערכים כדי לראות חישוב
                </Text>
              )}
            </Section>

            <View onLayout={anchor("notifications")} />
            <GroupLabel title="התראות" />
            <SettingsNotificationPermission />
            <SettingsWorkAlert
              config={localConfig}
              onChange={handleConfigChange}
            />

            <View onLayout={anchor("display")} />
            <GroupLabel title="תצוגה" />
            <SettingsModules
              config={localConfig}
              onChange={(field, value) => {
                handleConfigChange(field, value);
                // The theme switches as soon as it is picked.
                if (field === "themeMode") onThemeChange?.(value);
              }}
            />
            <SettingsShiftColors
              config={localConfig}
              onChange={handleConfigChange}
            />

            <GroupLabel title="נתונים" />
            <SettingsAppLock
              config={localConfig}
              onChange={handleConfigChange}
            />
            <DataManagement
              backupPayload={backupPayload}
              onRestore={onRestore}
            />

            <View style={{ height: 30 }} />
          </BottomSheetScrollView>

      </View>
    </BottomSheetModal>
  );
}

// --- Sub-components ---

const PresetsEditor = ({ presets, onChange }) => {
  const addPreset = () => {
    onChange([...presets, { label: "חדש", start: "08:00", end: "16:00" }]);
  };

  const updatePreset = (idx, field, val) => {
    const next = [...presets];
    next[idx] = { ...next[idx], [field]: val };
    onChange(next);
  };

  const removePreset = (idx) => {
    onChange(presets.filter((_, i) => i !== idx));
  };

  return (
    <View style={styles.presetsList}>
      {presets.map((p, i) => (
        <View key={i} style={styles.presetRow}>
          <TextInput
            style={styles.presetLabelInput}
            value={p.label}
            onChangeText={(v) => updatePreset(i, "label", v)}
            placeholder="תווית"
          />
          <View style={styles.presetTimes}>
            <TextInput
              style={styles.presetTimeInput}
              value={p.start}
              onChangeText={(v) => updatePreset(i, "start", v)}
              placeholder="00:00"
              maxLength={5}
            />
            <Text style={styles.presetDash}>-</Text>
            <TextInput
              style={styles.presetTimeInput}
              value={p.end}
              onChangeText={(v) => updatePreset(i, "end", v)}
              placeholder="00:00"
              maxLength={5}
            />
          </View>
          <TouchableOpacity onPress={() => removePreset(i)}>
            <Ionicons name="trash-outline" size={18} color={T.red} />
          </TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity style={styles.addPresetBtn} onPress={addPreset}>
        <Ionicons name="add-circle-outline" size={18} color={T.accent} />
        <Text style={styles.addPresetText}>הוסף קיצור דרך</Text>
      </TouchableOpacity>
    </View>
  );
};

const Section = ({ title, icon, helper, children }) => (
  <View style={styles.section}>
    <View style={styles.sectionHeader}>
      <Ionicons name={icon} size={16} color={T.accent} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
    {helper ? <Text style={styles.sectionHelper}>{helper}</Text> : null}
    <View style={styles.card}>{children}</View>
  </View>
);

const SettingRow = ({
  label,
  value,
  onChange,
  keyboardType = "numeric",
  helper,
  suffix,
  fullWidth,
  error,
}) => (
  <View style={styles.settingRow}>
    <View style={styles.settingText}>
      <Text style={styles.label}>{label}</Text>
      {helper ? <Text style={styles.helperText}>{helper}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
    <View
      style={[
        styles.valueWrap,
        fullWidth && styles.valueWrapFull,
        error && styles.inputError,
      ]}
    >
      {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      <TextInput
        style={[styles.input, fullWidth && styles.inputFull]}
        value={String(value ?? "")}
        onChangeText={onChange}
        keyboardType={keyboardType}
        placeholderTextColor={T.textPlaceholder}
      />
    </View>
  </View>
);

const GroupLabel = ({ title }) => (
  <View style={styles.groupLabel}>
    <Text style={styles.groupLabelText}>{title}</Text>
  </View>
);

// --- Styles ---

const styles = themedStyles(() => StyleSheet.create({
  sheetBackground: { backgroundColor: T.bg },
  sheetHandle: { backgroundColor: T.textMuted },
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: T.accent,
  },
  headerTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  headerBtnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  headerBtnDisabled: { opacity: 0.5 },
  content: { padding: 16 },
  section: { marginBottom: 16 },
  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  sectionTitle: { color: T.text, fontSize: 13, fontWeight: "700" },
  sectionHelper: {
    color: T.textSecondary,
    fontSize: 11,
    marginBottom: 8,
    textAlign: "right",
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: T.border,
  },
  cardDivider: { height: 1, backgroundColor: T.divider, marginRight: 12 },
  groupLabel: { marginTop: 6, marginBottom: 6 },
  groupLabelText: {
    color: T.textMuted,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
    letterSpacing: 0.5,
  },
  label: { color: T.text, fontSize: 13, fontWeight: "600", textAlign: "right" },
  helperText: {
    color: T.textSecondary,
    fontSize: 11,
    marginTop: 2,
    textAlign: "right",
  },
  errorText: {
    color: T.red,
    fontSize: 11,
    marginTop: 2,
    textAlign: "right",
  },
  settingRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  settingText: { flex: 1, alignItems: "flex-end" },
  valueWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    backgroundColor: T.inputBg,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: T.border,
    minWidth: 110,
  },
  valueWrapFull: { flex: 1, justifyContent: "space-between" },
  suffix: { color: T.textSecondary, fontSize: 12, marginLeft: 6 },
  input: {
    color: T.accent,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "left",
    minWidth: 60,
  },
  inputFull: { flex: 1 },
  rangeRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  rangeBox: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  rangeInput: {
    color: T.accent,
    backgroundColor: T.inputBg,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    width: 42,
    textAlign: "center",
    fontSize: 14,
    fontWeight: "700",
    borderWidth: 1,
    borderColor: T.border,
  },
  rangeText: { color: T.textSecondary, fontSize: 12 },
  segment: {
    flexDirection: "row-reverse",
    backgroundColor: T.inputBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 2,
  },
  segmentBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 },
  segmentBtnActive: { backgroundColor: T.accent },
  segmentText: { color: T.textSecondary, fontSize: 13, fontWeight: "600" },
  segmentTextActive: { color: "#fff" },
  switchRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  inputError: { borderColor: T.red },
  previewCard: { padding: 14, alignItems: "center" },
  previewNet: { color: T.accent, fontSize: 28, fontWeight: "800" },
  previewRow: { flexDirection: "row-reverse", gap: 10, marginTop: 8 },
  previewItem: { color: T.textSecondary, fontSize: 11 },
  jobBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.accentLight,
    borderRadius: T.radiusMd,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  jobBannerText: { color: T.accentDark, fontSize: 12, fontWeight: "700" },
  previewHint: {
    color: T.textMuted,
    fontSize: 12,
    textAlign: "right",
    padding: 12,
  },
  presetsList: { padding: 4 },
  presetRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: T.divider,
    gap: 8,
  },
  presetLabelInput: {
    flex: 1,
    color: T.text,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  presetTimes: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: T.inputBg,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  presetTimeInput: {
    color: T.accent,
    fontSize: 13,
    fontWeight: "600",
    width: 42,
    textAlign: "center",
  },
  presetDash: { color: T.textSecondary, fontSize: 12, opacity: 0.5 },
  addPresetBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    gap: 6,
  },
  addPresetText: { color: T.accent, fontSize: 13, fontWeight: "700" },
}));
