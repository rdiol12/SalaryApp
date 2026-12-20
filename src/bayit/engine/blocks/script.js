/**
 * The script block: JavaScript the user writes in the app, run in the
 * sandbox (scripts/ScriptHost.js).
 *
 * Modes:
 *   show   — runs by itself whenever the month's numbers change, and draws
 *            what it returns. Changes it asks for are not applied here, so
 *            a script can never loop on its own writes.
 *   button — draws a button; each press runs the script and applies what it
 *            asks for (save or delete shifts, change settings, go to a page…),
 *            shows its messages, then draws what it returns.
 *
 * Safeguards for button scripts: before deleting or replacing shifts, or
 * changing more than a few, the block shows what will change and waits for
 * the user. Before any change to data it keeps a backup of everything
 * (also saved on the phone as "script_backup"), and offers to undo.
 */
import React, { useEffect, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { registerBlock, isKnownBlockType } from "../registry.js";
import { BlockView } from "../Renderer.js";
import { useScriptHost } from "../scripts/ScriptHost.js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SCRIPT_EVENTS, EVENT_LABELS, readEventLog, EVENT_LOG_KEY } from "../scripts/triggers.js";
import { describeWhen } from "../history.js";
import { explainError } from "../explainError.js";
import {
  buildScriptData,
  scriptActionsToRun,
  resultToBlock,
  reviewScriptActions,
} from "../scripts/runtime.js";
import { getJobs } from "../../../apps/salary/utils/jobs.js";
import { darkTheme as T, flip } from "../../../shared/theme.js";
import { newBlockId } from "./basic.js";
import { t } from "../../../shared/i18n";

export const EXAMPLE_SCRIPT = `// api.data: הערכים החיים (month.net, month.hours, goal…)
// api.shifts: כל המשמרות לפי תאריך
// מחזירים טקסט, מספר, או רכיבים עם api.block(...)
const perHour = api.data.month.hours
  ? Math.round(api.data.month.net / api.data.month.hours)
  : 0;
return api.block("statCard", {
  label: "נטו לשעה",
  value: perHour,
  format: "currency",
  icon: "time-outline",
});`;

/** What a script sees, from the engine context. */
export const scriptDataOf = (engine) =>
  buildScriptData(engine.data, {
    shifts: engine.app.shifts,
    config: engine.app.config,
    jobs: getJobs(engine.app.fullConfig),
  });

/** A short key that changes when the numbers a script may use change. */
const dataKeyOf = (engine) => {
  const d = engine.data;
  const store = engine.miniApp ? JSON.stringify(engine.miniApp.getStore()) : "";
  return [d.month.key, d.month.shiftCount, d.month.hours, d.month.net, d.today.hours, d.shift.running, d.job.id, store].join("|");
};

export const SCRIPT_BACKUP_KEY = "script_backup";

/**
 * Runs a script with what it may see. Inside a mini app it also gets the
 * app's shared store (api.store), which is saved here when it changed.
 */
export async function runScriptWith(host, engine, blockId, code, extra, { keepStore = true } = {}) {
  const mini = engine.miniApp || null;
  const answer = await host.run(code, {
    data: { ...scriptDataOf(engine), ...extra },
    storage: host.getStorage(blockId),
    appStore: mini ? mini.getStore() : null,
    modules: mini ? mini.modules : undefined,
    lang: extra?.lang,
  });
  if (keepStore && mini && answer?.ok && answer.appStore) mini.saveStore(answer.appStore);
  return answer;
}

function ErrorText({ error, line }) {
  const head = line ? t("שגיאה בסקריפט (שורה {0})", line) : t("שגיאה בסקריפט");
  const plain = explainError(error);
  return (
    <Text style={flip({ color: T.red, fontSize: 13, textAlign: "right" })} selectable>
      {plain ? `${head}: ${t(...plain)}\n(${error})` : `${head}: ${error}`}
    </Text>
  );
}

/** An event script on its page: when it runs, when it last ran, undo. */
export function EventScriptStatus({ block, engine, on, title }) {
  const [entry, setEntry] = useState(null);
  const load = () => readEventLog().then((log) => setEntry(log[block.id] || null));
  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [block.id]);
  const undo = () => {
    if (!entry?.backup || !engine.app.restoreSnapshot) return;
    engine.app.restoreSnapshot(entry.backup);
    setEntry({ ...entry, backup: null });
    AsyncStorage.getItem(EVENT_LOG_KEY)
      .then((raw) => {
        const log = raw ? JSON.parse(raw) : {};
        if (log[block.id]) log[block.id].backup = null;
        return AsyncStorage.setItem(EVENT_LOG_KEY, JSON.stringify(log));
      })
      .catch(() => {});
  };
  return (
    <View
      style={{ gap: 6, padding: 12, borderRadius: T.radiusMd, borderWidth: 1, borderColor: T.border, backgroundColor: T.cardBg }}
    >
      <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 6 })}>
        <Ionicons name="flash-outline" size={16} color={T.purple} />
        <Text style={flip({ color: T.text, fontSize: 14, fontWeight: "700", textAlign: "right", flex: 1 })}>
          {title || t("סקריפט אוטומטי: {0}", t(EVENT_LABELS[on] || EVENT_LABELS.shiftEnd))}
        </Text>
      </View>
      <Text style={flip({ color: T.textSecondary, fontSize: 12, textAlign: "right" })}>
        {entry ? t("רץ לאחרונה: {0}", describeWhen(entry.at)) : t("עוד לא רץ")}
        {entry?.result ? ` · ${entry.result}` : ""}
        {block.type === "rule" && entry?.result ? ` ${t("פעמים")}` : ""}
      </Text>
      {entry && !entry.ok && entry.error ? <ErrorText error={entry.error} line={entry.line} /> : null}
      {entry?.backup ? (
        <TouchableOpacity onPress={undo} style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 6 })}>
          <Ionicons name="arrow-undo" size={16} color={T.accent} />
          <Text style={{ color: T.accent, fontSize: 14, fontWeight: "600" }}>{t("ביטול מה שהסקריפט שינה")}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function ScriptBlock(props) {
  if (props.mode === "event") return <EventScriptStatus block={props.block} engine={props.engine} on={props.on} />;
  return <RunnableScript {...props} />;
}

function RunnableScript({ block, engine, code = "", mode = "show", buttonLabel = "הרץ", lang }) {
  const host = useScriptHost();
  const langArg = lang && lang !== "js" ? { lang } : undefined;
  const [state, setState] = useState({ running: false, result: null, error: null });
  const dataKey = dataKeyOf(engine);

  const show = (answer) => {
    if (!answer.ok) return setState({ running: false, result: null, error: answer.error, line: answer.line });
    setState({
      running: false,
      result: resultToBlock(answer.result, isKnownBlockType, `${block.id}-out`),
      error: null,
    });
  };

  // "show" mode: run on its own when the numbers change.
  useEffect(() => {
    if (mode !== "show" || !host || !code.trim()) return undefined;
    let live = true;
    setState((s) => ({ ...s, running: true }));
    // Show scripts only read the mini app's store, so they can't loop on it.
    runScriptWith(host, engine, block.id, code, langArg, { keepStore: false }).then((answer) => {
      if (!live) return;
      if (answer.ok) host.saveStorage(block.id, answer.storage);
      show(answer);
    });
    return () => {
      live = false;
    };
  }, [mode, code, dataKey, host, lang]);

  // A run waiting for the user to confirm: { answer, specs, review }.
  const [pending, setPending] = useState(null);
  // The backup taken before the last run changed data, for undo.
  const [undo, setUndo] = useState(null);

  const apply = async (answer, specs, review) => {
    setPending(null);
    host.saveStorage(block.id, answer.storage);
    if (review.changesData && engine.app.snapshotData) {
      const backup = engine.app.snapshotData();
      AsyncStorage.setItem(SCRIPT_BACKUP_KEY, JSON.stringify(backup)).catch(() => {});
      setUndo(backup);
    } else {
      setUndo(null);
    }
    for (const spec of specs) {
      try {
        await engine.runAction(spec);
      } catch (e) {
        answer.ok = false;
        answer.error = t("הפעולה {0} נכשלה", spec.action);
        break;
      }
    }
    if (answer.alerts?.length) Alert.alert("", answer.alerts.join("\n"));
    show(answer);
  };

  const press = async () => {
    if (!host || state.running) return;
    setPending(null);
    setState((s) => ({ ...s, running: true, error: null }));
    const answer = await runScriptWith(host, engine, block.id, code, langArg);
    if (!answer.ok) return show(answer);
    const specs = scriptActionsToRun(answer.actions);
    const review = reviewScriptActions(specs, engine.app.shifts || {});
    if (review.needsConfirm) {
      setState((s) => ({ ...s, running: false }));
      setPending({ answer, specs, review });
      return;
    }
    apply(answer, specs, review);
  };

  const undoRun = () => {
    if (!undo || !engine.app.restoreSnapshot) return;
    engine.app.restoreSnapshot(undo);
    setUndo(null);
    setState({ running: false, result: null, error: null });
  };

  const output = (
    <>
      {pending ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderRadius: T.radiusMd,
            borderWidth: 1,
            borderColor: T.red,
            backgroundColor: T.cardBg,
          }}
        >
          <Text style={flip({ color: T.text, fontSize: 15, fontWeight: "700", textAlign: "right" })}>
            {t("הסקריפט רוצה:")}
          </Text>
          {pending.review.lines.map((line) => (
            <Text key={line.join("|")} style={flip({ color: T.text, fontSize: 14, textAlign: "right" })}>
              {`• ${t(...line)}`}
            </Text>
          ))}
          <Text style={flip({ color: T.textSecondary, fontSize: 12, textAlign: "right" })}>
            {t("לפני השינוי יישמר גיבוי, ואפשר יהיה לבטל.")}
          </Text>
          <View style={flip({ flexDirection: "row-reverse", gap: 8 })}>
            <TouchableOpacity
              onPress={() => apply(pending.answer, pending.specs, pending.review)}
              style={{ flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: T.red, alignItems: "center" }}
            >
              <Text style={{ color: "#fff", fontWeight: "700" }}>{t("לבצע")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPending(null)}
              style={{ flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: T.border, alignItems: "center" }}
            >
              <Text style={{ color: T.text, fontWeight: "700" }}>{t("ביטול")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
      {undo && !pending ? (
        <TouchableOpacity onPress={undoRun} style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 6 })}>
          <Ionicons name="arrow-undo" size={16} color={T.accent} />
          <Text style={{ color: T.accent, fontSize: 14, fontWeight: "600" }}>{t("ביטול מה שהסקריפט שינה")}</Text>
        </TouchableOpacity>
      ) : null}
      {state.error ? <ErrorText error={state.error} line={state.line} /> : null}
      {state.result ? <BlockView block={state.result} /> : null}
    </>
  );

  if (mode === "button") {
    return (
      <View style={{ gap: 10 }}>
        <TouchableOpacity
          onPress={press}
          disabled={state.running}
          activeOpacity={0.7}
          style={flip({
            flexDirection: "row-reverse",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingVertical: 14,
            borderRadius: T.radiusMd,
            backgroundColor: T.purple,
          })}
        >
          {state.running ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Ionicons name="code-slash-outline" size={18} color="#fff" />
          )}
          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{buttonLabel}</Text>
        </TouchableOpacity>
        {output}
      </View>
    );
  }

  if (state.running && !state.result && !state.error) {
    return <ActivityIndicator color={T.accent} style={{ paddingVertical: 12 }} />;
  }
  return <View style={{ gap: 10 }}>{output}</View>;
}

registerBlock("script", {
  component: ScriptBlock,
  group: "custom",
  label: "סקריפט",
  describe: (b) => b.props?.mode === "event" ? t("סקריפט · {0}", t(EVENT_LABELS[b.props?.on] || "")) : t("סקריפט · {0}", b.props?.mode === "button" ? b.props?.buttonLabel || "כפתור" : "תצוגה"),
  fields: [
    {
      key: "mode",
      label: "מתי רץ",
      type: "select",
      options: [
        { value: "show", label: "תמיד (מציג תוצאה)" },
        { value: "button", label: "בלחיצה על כפתור (יכול לשנות נתונים)" },
        { value: "event", label: "אוטומטית, באירוע (יכול לשנות נתונים)" },
      ],
    },
    {
      key: "on",
      label: "באיזה אירוע",
      type: "select",
      options: SCRIPT_EVENTS.map((e) => ({ value: e, label: EVENT_LABELS[e] })),
      showIf: (p) => p.mode === "event",
    },
    { key: "buttonLabel", label: "טקסט הכפתור", type: "text", showIf: (p) => p.mode !== "event" && p.mode !== "show" },
    {
      key: "lang",
      label: "שפה",
      type: "select",
      options: [
        { value: "js", label: "JavaScript" },
        { value: "ts", label: "TypeScript" },
        { value: "python", label: "Python" },
        { value: "lua", label: "Lua" },
      ],
    },
    { key: "code", label: "קוד", type: "code" },
  ],
  create: () => ({
    id: newBlockId(),
    type: "script",
    props: { mode: "show", buttonLabel: t("הרץ"), code: EXAMPLE_SCRIPT },
  }),
});
