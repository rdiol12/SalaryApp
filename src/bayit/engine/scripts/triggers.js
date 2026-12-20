/**
 * Script triggers: script blocks in "event" mode run on their own when
 * something happens, wherever their page is, even when it isn't on screen.
 *
 * Events (block prop `on`):
 *   shiftStart — the shift clock started
 *   shiftEnd   — a clocked shift was saved (api.event.shift, .date, .jobId)
 *   monthStart — the first launch in a new calendar month
 *   appOpen    — every launch
 *   background — now and then while the app is in the background (see background.js)
 *
 * The same safeguards as a button: a backup before any change to data,
 * and a question first before deleting, replacing or bulk-editing shifts.
 * Each run is noted in "script_event_log" so the block can show when it
 * last ran, what went wrong, and offer to undo.
 */
import { useCallback, useEffect, useRef } from "react";
import { Alert, Platform } from "react-native";
import { ruleToCode } from "../rules.js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { t } from "../../../shared/i18n";
import { scriptActionsToRun, reviewScriptActions } from "./runtime.js";
import { setBackgroundHandler, syncBackgroundTask } from "./background.js";

export const SCRIPT_EVENTS = ["shiftStart", "shiftEnd", "monthStart", "appOpen", "background"];
export const EVENT_LABELS = {
  shiftStart: "כשמתחילים משמרת בשעון",
  shiftEnd: "כשמסיימים משמרת בשעון",
  monthStart: "בפתיחה הראשונה בכל חודש",
  appOpen: "בכל פתיחה של האפליקציה",
  background: "ברקע, מדי פעם (הטלפון מחליט מתי)",
};
export const EVENT_LOG_KEY = "script_event_log";
export const LAST_MONTH_KEY = "script_last_month";

/** Script blocks that run on `event`, in every page. Pure. */
export function findEventScripts(layout, event) {
  const out = [];
  const walk = (block, pageId) => {
    if (!block || block.hidden) return;
    if (block.type === "script" && block.props?.mode === "event" && (block.props?.on || "shiftEnd") === event && block.props?.code) {
      out.push({ pageId, block });
    }
    // A simple rule runs as the small script it stands for.
    if (block.type === "rule" && (block.props?.on || "shiftEnd") === event) {
      out.push({ pageId, block: { ...block, props: { ...block.props, code: ruleToCode(block.props) } } });
    }
    (block.children || []).forEach((c) => walk(c, pageId));
  };
  for (const pageId of layout?.tabs || []) walk(layout.pages?.[pageId]?.root, pageId);
  return out;
}

/** Was the last launch in an earlier month? Pure. */
export const isNewMonth = (lastKey, nowKey) => !!lastKey && lastKey !== nowKey;

const confirmAsync = (title, message) =>
  Platform.OS === "web"
    ? Promise.resolve(window.confirm(`${title}\n${message}`))
    : new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: t("ביטול"), style: "cancel", onPress: () => resolve(false) },
      { text: t("לבצע"), style: "destructive", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );

async function writeLog(blockId, entry) {
  try {
    const raw = await AsyncStorage.getItem(EVENT_LOG_KEY);
    const log = raw ? JSON.parse(raw) : {};
    log[blockId] = entry;
    await AsyncStorage.setItem(EVENT_LOG_KEY, JSON.stringify(log));
  } catch {
    // The log is only for display.
  }
}

export const readEventLog = async () => {
  try {
    return JSON.parse((await AsyncStorage.getItem(EVENT_LOG_KEY)) || "{}") || {};
  } catch {
    return {};
  }
};

/**
 * Returns fire(event, payload). `getState()` gives the latest
 * { layout, engine, host, run } where run(host, engine, blockId, code, extra)
 * is runScriptWith (passed in, to keep this file free of the block code).
 */
export function useScriptTriggers(getState) {
  const busy = useRef(Promise.resolve());

  const runOne = useCallback(async (event, payload, { block }) => {
    const { engine, host, run } = getState();
    if (!host || !engine) return;
    const answer = await run(host, engine, block.id, block.props.code, { event: { name: event, ...payload }, lang: block.props.lang });
    if (!answer.ok) {
      await writeLog(block.id, { at: Date.now(), event, ok: false, error: answer.error, line: answer.line });
      return;
    }
    host.saveStorage(block.id, answer.storage);
    const specs = scriptActionsToRun(answer.actions);
    const review = reviewScriptActions(specs, engine.app.shifts || {});
    if (review.needsConfirm) {
      const lines = review.lines.map((l) => `• ${t(...l)}`).join("\n");
      const ok = await confirmAsync(
        t("סקריפט אוטומטי ({0}) רוצה:", t(EVENT_LABELS[event] || event)),
        `${lines}\n\n${t("לפני השינוי יישמר גיבוי, ואפשר יהיה לבטל.")}`,
      );
      if (!ok) {
        await writeLog(block.id, { at: Date.now(), event, ok: false, error: t("בוטל") });
        return;
      }
    }
    let backup = null;
    if (review.changesData && engine.app.snapshotData) backup = engine.app.snapshotData();
    let error = null;
    for (const spec of specs) {
      try {
        await engine.runAction(spec);
      } catch {
        error = t("הפעולה {0} נכשלה", spec.action);
        break;
      }
    }
    if (answer.alerts?.length) Alert.alert("", answer.alerts.join("\n"));
    await writeLog(block.id, {
      at: Date.now(),
      event,
      ok: !error,
      error,
      result: typeof answer.result === "string" || typeof answer.result === "number" ? String(answer.result) : null,
      backup,
    });
  }, [getState]);

  return useCallback(
    (event, payload = {}) => {
      // One run at a time, in order; each reads the app's state as it is then.
      busy.current = busy.current.then(async () => {
        const scripts = findEventScripts(getState().layout, event);
        for (const s of scripts) {
          try {
            await runOne(event, payload, s);
          } catch (e) {
            console.warn("[engine] event script failed:", e?.message || e);
          }
        }
      });
      return busy.current;
    },
    [getState, runOne],
  );
}

/**
 * Mounted once inside ScriptHostProvider. Sets fireRef.current to fire(),
 * runs appOpen and monthStart once the app is ready, and shiftStart when
 * the shift clock starts.
 */
export function ScriptTriggers({ getState, fireRef, ready, clockedIn, monthKey, useHost }) {
  const host = useHost();
  const stateRef = useRef(null);
  stateRef.current = { ...getState(), host };
  const fire = useScriptTriggers(useCallback(() => stateRef.current, []));
  fireRef.current = fire;

  const started = useRef(false);
  const lastClock = useRef(null);
  useEffect(() => {
    if (!ready || started.current || !host) return;
    started.current = true;
    (async () => {
      let last = null;
      try {
        last = await AsyncStorage.getItem(LAST_MONTH_KEY);
        await AsyncStorage.setItem(LAST_MONTH_KEY, monthKey);
      } catch {}
      await fire("appOpen");
      if (isNewMonth(last, monthKey)) await fire("monthStart", { month: monthKey, previousMonth: last });
    })();
  }, [ready, host]);

  // Background scripts: the phone's background task runs them.
  const wantsBackground = findEventScripts(stateRef.current.layout, "background").length > 0;
  useEffect(() => {
    if (!ready) return undefined;
    setBackgroundHandler(() => fire("background"));
    syncBackgroundTask(wantsBackground);
    return () => setBackgroundHandler(null);
  }, [ready, wantsBackground]);

  useEffect(() => {
    if (!ready) return;
    if (lastClock.current === false && clockedIn) fire("shiftStart");
    lastClock.current = !!clockedIn;
  }, [ready, clockedIn]);

  return null;
}
