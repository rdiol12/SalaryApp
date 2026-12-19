/**
 * The values blocks can read by name, such as "month.net" or "today.hours".
 *
 * Values are computed lazily: a getter runs only when a block reads it, and
 * then keeps its result for this context. A new context is built whenever
 * the app's shifts, settings, month on screen or clock change.
 */
import { calculateNetSalary } from "../utils/calculations.js";
import { formatDateLocal, formatMonthLabel } from "../utils/shiftFilters.js";
import { monthKeyOf } from "../utils/bonuses.js";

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

  const today = {};
  lazy(today, "date", () => formatDateLocal(now));
  lazy(today, "shift", () => shifts[today.date] || null);
  lazy(today, "hours", () => Number(today.shift?.totalHours) || 0);

  const goal = { target: Number(config.monthlyGoal) || 0 };
  lazy(goal, "remaining", () => Math.max(goal.target - month.net, 0));
  lazy(goal, "progress", () => (goal.target > 0 ? Math.min((month.net / goal.target) * 100, 100) : 0));

  return {
    month,
    today,
    job: { id: config.jobId, name: config.jobName || "" },
    user: { name: config.userName || "" },
    goal,
    shift: { running: !!clock.clockedIn, startTime: clock.clockedIn ? clock.startTime : null },
  };
}

/** Reads "a.b.c" from the context; undefined when any step is missing. */
export function readPath(data, path) {
  if (typeof path !== "string" || !path) return undefined;
  let cur = data;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (!Object.prototype.hasOwnProperty.call(Object(cur), part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/**
 * Resolves a block's props: a string prop written "=month.net" becomes the
 * value at that path. ("==" escapes a literal leading "=".) Phase 4 turns
 * these into full formulas; for now they are plain paths.
 */
export function resolveProps(props, data) {
  if (!props) return {};
  const out = {};
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === "string" && value.startsWith("==")) out[key] = value.slice(1);
    else if (typeof value === "string" && value.startsWith("=")) out[key] = readPath(data, value.slice(1).trim());
    else out[key] = value;
  }
  return out;
}
