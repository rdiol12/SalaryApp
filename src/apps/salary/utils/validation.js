/**
 * Configuration validation utilities
 */
import { PRESETS } from "./shiftUtils.js";
import { t as tr } from "../../../shared/i18n";

export const isEmpty = (v) =>
  v === undefined || v === null || String(v).trim() === "";

export const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

export const defaultTiers = [
  { from: 0, to: 8, multiplier: 1 },
  { from: 8, to: 10, multiplier: 1.25 },
  { from: 10, to: 12, multiplier: 1.4 },
  { from: 12, to: null, multiplier: 1.4 },
];

export const normalizeConfig = (cfg) => ({
  shiftTemplates: [],
  overtimeTiers: defaultTiers,
  presets: PRESETS,
  defaultView: "calendar",
  enabledModules: { calendar: true, list: true, stats: true, yearly: true },
  ...cfg,
  enabledModules: {
    calendar: true,
    list: true,
    stats: true,
    yearly: true,
    ...(cfg?.enabledModules || {}),
  },
});

export const validateConfig = (cfg) => {
  const errors = {};
  // The end day is kept as the day before the start day (see salaryCycle.js),
  // and an end-of-month cycle needs neither.
  if (cfg.salaryCycleEndOfMonth !== true) {
    const start = parseInt(cfg.salaryStartDay, 10);
    if (!Number.isInteger(start) || start < 1 || start > 31)
      errors.salaryStartDay = tr("טווח 1-31");
    const end = parseInt(cfg.salaryEndDay, 10);
    if (cfg.salaryEndDay !== undefined && (!Number.isInteger(end) || end < 1 || end > 31))
      errors.salaryEndDay = tr("טווח 1-31");
  }

  const hourlyRate = toNumber(cfg.hourlyRate);
  if (cfg.employmentType === "global") {
    // Not used for a global salary, but must not be garbage.
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0)
      errors.hourlyRate = tr("מספר חיובי");
  } else if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) {
    // An hourly job with no rate pays nothing for its hours.
    errors.hourlyRate = tr("חובה למלא שכר שעתי");
  }

  if (cfg.employmentType === "global") {
    const monthly = toNumber(cfg.monthlySalary);
    if (!Number.isFinite(monthly) || monthly <= 0)
      errors.monthlySalary = tr("מספר חיובי");
    if (cfg.standardMonthlyHours !== undefined && cfg.standardMonthlyHours !== "") {
      const stdHours = toNumber(cfg.standardMonthlyHours);
      if (!Number.isFinite(stdHours) || stdHours <= 0 || stdHours > 744)
        errors.standardMonthlyHours = "1-744";
    }
    const checkMin = (key, max) => {
      if (cfg[key] === undefined || cfg[key] === "") return;
      const n = toNumber(cfg[key]);
      if (!Number.isFinite(n) || n < 0 || n > max) errors[key] = `0-${max}`;
    };
    checkMin("minWeeklyHours", 168);
    checkMin("minMonthlyHours", 744);
  }

  const travel = toNumber(cfg.travelDaily);
  if (!Number.isFinite(travel) || travel < 0) errors.travelDaily = tr("מספר חיובי");

  const goal = toNumber(cfg.monthlyGoal);
  if (!Number.isFinite(goal) || goal < 0) errors.monthlyGoal = tr("מספר חיובי");

  if (cfg.monthlyBonus !== undefined && cfg.monthlyBonus !== "") {
    const monthlyBonus = toNumber(cfg.monthlyBonus);
    if (!Number.isFinite(monthlyBonus) || monthlyBonus < 0)
      errors.monthlyBonus = tr("מספר חיובי");
  }

  (Array.isArray(cfg.bonuses) ? cfg.bonuses : []).forEach((b) => {
    if (b.amount === undefined || b.amount === "") return;
    const v = toNumber(b.amount);
    if (!Number.isFinite(v) || v < 0) errors.bonuses = tr("סכום בונוס חייב להיות מספר חיובי");
  });

  const credit = toNumber(cfg.creditPoints);
  if (!Number.isFinite(credit) || credit < 0 || credit > 10)
    errors.creditPoints = "0-10";

  const pension = toNumber(cfg.pensionRate);
  if (!Number.isFinite(pension) || pension < 0 || pension > 1)
    errors.pensionRate = "0-1";

  if (cfg.travelMonthlyFixed !== undefined && cfg.travelMonthlyFixed !== "") {
    const v = toNumber(cfg.travelMonthlyFixed);
    if (!Number.isFinite(v) || v < 0) errors.travelMonthlyFixed = tr("מספר חיובי");
  }

  (Array.isArray(cfg.extraFunds) ? cfg.extraFunds : []).forEach((f) => {
    ["employeePct", "employerPct"].forEach((key) => {
      if (f[key] === undefined || f[key] === "") return;
      const v = toNumber(f[key]);
      if (!Number.isFinite(v) || v < 0 || v > 100) errors.extraFunds = tr("אחוז 0-100");
    });
  });

  if (cfg.isBreakDeducted) {
    const breakMin = toNumber(cfg.breakDeduction);
    if (!Number.isFinite(breakMin) || breakMin < 0 || breakMin > 180)
      errors.breakDeduction = "0-180";
  }

  if (isEmpty(cfg.userName)) errors.userName = tr("חובה");

  const tiers = Array.isArray(cfg.overtimeTiers) ? cfg.overtimeTiers : [];
  if (tiers.length === 0) errors.overtimeTiers = tr("חובה");
  tiers.forEach((t, i) => {
    const from = toNumber(t.from);
    const to = t.to === null || t.to === "" ? null : toNumber(t.to);
    const mult = toNumber(t.multiplier);
    if (!Number.isFinite(from) || from < 0) errors[`tier_from_${i}`] = tr("מספר");
    if (to !== null && (!Number.isFinite(to) || to <= from))
      errors[`tier_to_${i}`] = tr("גדול מ-מ");
    if (!Number.isFinite(mult) || mult < 0.5 || mult > 3)
      errors[`tier_mult_${i}`] = "0.5-3";
  });
  const sorted = tiers
    .map((t, idx) => ({
      idx,
      from: toNumber(t.from),
      to: t.to === null || t.to === "" ? null : toNumber(t.to),
    }))
    .filter((t) => Number.isFinite(t.from))
    .sort((a, b) => a.from - b.from);
  sorted.forEach((t, i) => {
    if (t.to === null && i !== sorted.length - 1)
      errors[`tier_to_${t.idx}`] = tr("חייב להיות אחרון");
    if (i > 0) {
      const prev = sorted[i - 1];
      const prevTo = prev.to === null ? prev.from : prev.to;
      if (Number.isFinite(prevTo) && t.from < prevTo)
        errors[`tier_from_${t.idx}`] = tr("טווח חופף");
    }
  });

  return errors;
};

export const emptyTemplate = () => ({
  id: Date.now().toString(),
  name: "",
  type: "עבודה",
  startTime: "08:00",
  endTime: "17:00",
  hourlyPercent: "100",
  bonus: "0",
});
