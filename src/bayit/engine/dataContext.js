/**
 * The values blocks can read by name, such as "month.net" or "today.hours".
 *
 * Values are computed lazily: a getter runs only when a block reads it, and
 * then keeps its result for this context. A new context is built whenever
 * the app's shifts, settings, month on screen or clock change.
 */
import { calculateNetSalary } from "../../apps/salary/utils/calculations.js";
import { formatDateLocal, formatMonthLabel } from "../../apps/salary/utils/shiftFilters.js";
import { monthKeyOf } from "../../apps/salary/utils/bonuses.js";
import { readPath } from "./paths.js";
import { runFormula } from "./formula.js";
import { getCustomFields, sumCustom, valuesOf } from "./customFields.js";

export { readPath };

const lazy = (target, key, compute) => {
  let done = false;
  let value;
  Object.defineProperty(target, key, {
    enumerable: true,
    get() {
      if (!done) {
        value = compute();
        done = true;
      }
      return value;
    },
  });
};

const sumHours = (list) =>
  list.reduce((sum, s) => sum + (Number(s.totalHours) || 0), 0);

/** Weeks of the salary month, Sunday to Saturday, with their share of the net. */
export function netByWeek(shifts, monthNet) {
  const weeks = [];
  let current = null;
  for (const s of shifts) {
    const [y, m, d] = s.date.split("-").map(Number);
    const day = new Date(y, m - 1, d);
    const start = new Date(y, m - 1, d - day.getDay());
    const key = start.getTime();
    if (!current || current.key !== key) {
      current = { key, from: d, to: d, earned: 0, hours: 0 };
      weeks.push(current);
    }
    current.to = d;
    current.earned += Number(s.earned) || 0;
    current.hours += Number(s.totalHours) || 0;
  }
  const totalEarned = weeks.reduce((sum, w) => sum + w.earned, 0);
  return weeks.map((w) => ({
    label: w.from === w.to ? String(w.from) : `${w.from}-${w.to}`,
    value: totalEarned > 0 ? Math.round((monthNet * w.earned) / totalEarned) : 0,
    hours: Math.round(w.hours * 100) / 100,
  }));
}

/**
 * @param app.config       the active job's config
 * @param app.shifts       the active job's shifts, by date
 * @param app.displayDate  the month on screen (Date)
 * @param app.getFilteredShifts (date) => that salary month's shifts
 * @param app.clock        { clockedIn, startTime, jobId } from useShiftClock
 * @param app.now          for tests
 */
export function buildDataContext({
  config = {},
  shifts = {},
  displayDate = new Date(),
  getFilteredShifts = () => [],
  clock = {},
  now = new Date(),
} = {}) {
  const month = {};
  lazy(month, "shifts", () => getFilteredShifts(displayDate) || []);
  lazy(month, "label", () => formatMonthLabel(displayDate.getMonth(), displayDate.getFullYear()));
  lazy(month, "key", () => monthKeyOf(displayDate));
  lazy(month, "stats", () => calculateNetSalary(month.shifts, config, month.key));
  lazy(month, "net", () => Math.round(month.stats.net || 0));
  lazy(month, "gross", () => Math.round(month.stats.gross || 0));
  lazy(month, "hours", () => sumHours(month.shifts));
  lazy(month, "shiftCount", () => month.shifts.length);
  // Series for charts: [{ label, value, hours }].
  // Net per week is the month's net split by each week's share of the pay.
  lazy(month, "byWeek", () => netByWeek(month.shifts, month.net));
  lazy(month, "byDay", () =>
    month.shifts.map((s) => ({ label: String(Number(s.date.slice(8))), value: Number(s.totalHours) || 0, hours: Number(s.totalHours) || 0 })),
  );

  // Custom shift fields (tips, km…): the month's totals.
  const customFields = getCustomFields(config);
  lazy(month, "custom", () => sumCustom(month.shifts, customFields));

  const year = {};
  lazy(year, "byMonth", () => {
    const out = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(displayDate.getFullYear(), displayDate.getMonth() - i, 1);
      const list = getFilteredShifts(d) || [];
      const net = list.length ? Math.round(calculateNetSalary(list, config, monthKeyOf(d)).net || 0) : 0;
      out.push({ label: String(d.getMonth() + 1), value: net, hours: sumHours(list) });
    }
    return out;
  });
  lazy(year, "net", () => year.byMonth.reduce((sum, m) => sum + m.value, 0));

  const today = {};
  lazy(today, "date", () => formatDateLocal(now));
  lazy(today, "shift", () => shifts[today.date] || null);
  lazy(today, "hours", () => Number(today.shift?.totalHours) || 0);
  lazy(today, "custom", () => valuesOf(today.shift, customFields));

  const goal = { target: Number(config.monthlyGoal) || 0 };
  lazy(goal, "remaining", () => Math.max(goal.target - month.net, 0));
  lazy(goal, "progress", () => (goal.target > 0 ? Math.min((month.net / goal.target) * 100, 100) : 0));

  return {
    month,
    today,
    job: { id: config.jobId, name: config.jobName || "" },
    user: { name: config.userName || "" },
    goal,
    year,
    shift: { running: !!clock.clockedIn, startTime: clock.clockedIn ? clock.startTime : null },
    // The custom shift fields in use, for the editor's lists (fields.js).
    customFields,
  };
}

/**
 * Resolves a block's props: a string prop that starts with "=" is a
 * formula (formula.js), such as "=month.net" or "=month.net - 3000", and
 * becomes its result; a formula with an error gives undefined. "==" escapes
 * a literal leading "=".
 */
export function resolveProps(props, data) {
  if (!props) return {};
  const out = {};
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === "string" && value.startsWith("==")) out[key] = value.slice(1);
    else if (typeof value === "string" && value.startsWith("=")) out[key] = runFormula(value.slice(1), data).value;
    else out[key] = value;
  }
  return out;
}
