import { t } from "../../../shared/i18n";
/**
 * Home screen quick actions (long-press on the app icon) for the shift clock.
 *
 * No shift running: one "התחל משמרת" item per job (iOS shows at most 4).
 * Shift running:    one "סיים משמרת" item for the job it belongs to.
 *
 * Pure functions, so they can be tested without the native module.
 */

export const START_ACTION = "shift-start";
export const END_ACTION = "shift-end";
export const MAX_ITEMS = 4;

const pad = (n) => String(n).padStart(2, "0");
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const jobName = (jobs, id) => (jobs.find((j) => j.id === id) || {}).name || "";

// iOS keeps params as the shortcut's userInfo, which only takes plist
// values: leave the job out rather than pass null.
const paramsFor = (action, jobId) =>
  jobId ? { action, jobId: String(jobId) } : { action };

/**
 * @param {{ jobs: {id,name}[], activeJobId?: string,
 *           clockedIn: boolean, startTime?: Date|null, clockJobId?: string|null }} state
 * @returns quick action items for expo-quick-actions' setItems
 */
export const buildShiftShortcuts = ({
  jobs = [],
  activeJobId = null,
  clockedIn = false,
  startTime = null,
  clockJobId = null,
} = {}) => {
  const many = jobs.length > 1;

  if (clockedIn) {
    const id = clockJobId || activeJobId || (jobs[0] && jobs[0].id) || null;
    const name = many ? jobName(jobs, id) : "";
    const since = startTime ? t("התחלת ב-{0}", hhmm(startTime)) : "";
    return [
      {
        id: END_ACTION,
        title: name ? t("סיים משמרת · {0}", name) : t("סיים משמרת"),
        subtitle: since || null,
        icon: "symbol:stop.circle.fill",
        params: paramsFor(END_ACTION, id),
      },
    ];
  }

  if (!many) {
    const id = (jobs[0] && jobs[0].id) || activeJobId || null;
    return [
      {
        id: START_ACTION,
        title: t("התחל משמרת"),
        subtitle: null,
        icon: "symbol:play.circle.fill",
        params: paramsFor(START_ACTION, id),
      },
    ];
  }

  // Active job first, so it sits closest to the icon.
  const ordered = [
    ...jobs.filter((j) => j.id === activeJobId),
    ...jobs.filter((j) => j.id !== activeJobId),
  ].slice(0, MAX_ITEMS);

  return ordered.map((job) => ({
    id: `${START_ACTION}:${job.id}`,
    title: t("התחל משמרת · {0}", job.name),
    subtitle: null,
    icon: "symbol:play.circle.fill",
    params: paramsFor(START_ACTION, job.id),
  }));
};

/**
 * What to do with a quick action that opened the app.
 * @returns {{ type: "start", jobId } | { type: "end" } | null}
 *          null when the action is stale (e.g. "start" while a shift runs).
 */
export const resolveShiftShortcut = (action, { jobs = [], clockedIn = false } = {}) => {
  const params = (action && action.params) || {};
  const kind =
    params.action ||
    (action && typeof action.id === "string" ? action.id.split(":")[0] : null);

  if (kind === START_ACTION) {
    if (clockedIn) return null;
    const known = jobs.some((j) => j.id === params.jobId);
    return { type: "start", jobId: known ? params.jobId : null };
  }
  if (kind === END_ACTION) {
    if (!clockedIn) return null;
    return { type: "end" };
  }
  return null;
};

/**
 * Links the home screen widget opens: salarypro://shift?action=shift-start&jobId=main
 * They carry the same params as a quick action, so both run the same way.
 */
export const SHIFT_URL_HOST = "shift";

export const shortcutUrl = (scheme, item) => {
  const p = (item && item.params) || {};
  const q = [`action=${encodeURIComponent(p.action || "")}`];
  if (p.jobId) q.push(`jobId=${encodeURIComponent(p.jobId)}`);
  return `${scheme}://${SHIFT_URL_HOST}?${q.join("&")}`;
};

/** The quick action a widget link stands for, or null for any other URL. */
export const shortcutFromUrl = (url) => {
  if (typeof url !== "string") return null;
  const m = url.match(/^[a-z][a-z0-9+.-]*:\/\/+shift\/?\?(.*)$/i);
  if (!m) return null;
  const params = {};
  m[1].split("&").forEach((pair) => {
    const [k, v = ""] = pair.split("=");
    if (k) params[decodeURIComponent(k)] = decodeURIComponent(v);
  });
  if (params.action !== START_ACTION && params.action !== END_ACTION) return null;
  const out = { action: params.action };
  if (params.jobId) out.jobId = params.jobId;
  return { id: `${params.action}${out.jobId ? `:${out.jobId}` : ""}`, params: out, source: "url" };
};
