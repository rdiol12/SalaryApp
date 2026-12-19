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
 */
import React, { useEffect, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import Text from "../../i18n/Text";
import Ionicons from "../../i18n/Ionicons";
import { registerBlock, isKnownBlockType } from "../registry.js";
import { BlockView } from "../Renderer.js";
import { useScriptHost } from "../scripts/ScriptHost.js";
import { buildScriptData, scriptActionsToRun, resultToBlock } from "../scripts/runtime.js";
import { getJobs } from "../../utils/jobs.js";
import { darkTheme as T, flip } from "../../constants/theme.js";
import { newBlockId } from "./basic.js";
import { t } from "../../i18n";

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
  return [d.month.key, d.month.shiftCount, d.month.hours, d.month.net, d.today.hours, d.shift.running, d.job.id].join("|");
};

export async function runScriptWith(host, engine, blockId, code) {
  return host.run(code, { data: scriptDataOf(engine), storage: host.getStorage(blockId) });
}

function ErrorText({ error }) {
  return (
    <Text style={flip({ color: T.red, fontSize: 13, textAlign: "right" })} selectable>
      {t("שגיאה בסקריפט: {0}", error)}
    </Text>
  );
}

function ScriptBlock({ block, engine, code = "", mode = "show", buttonLabel = "הרץ" }) {
  const host = useScriptHost();
  const [state, setState] = useState({ running: false, result: null, error: null });
  const dataKey = dataKeyOf(engine);

  const show = (answer) => {
    if (!answer.ok) return setState({ running: false, result: null, error: answer.error });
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
    runScriptWith(host, engine, block.id, code).then((answer) => {
      if (!live) return;
      if (answer.ok) host.saveStorage(block.id, answer.storage);
      show(answer);
    });
    return () => {
      live = false;
    };
  }, [mode, code, dataKey, host]);

  const press = async () => {
    if (!host || state.running) return;
    setState((s) => ({ ...s, running: true, error: null }));
    const answer = await runScriptWith(host, engine, block.id, code);
    if (answer.ok) {
      host.saveStorage(block.id, answer.storage);
      for (const spec of scriptActionsToRun(answer.actions)) {
        try {
          await engine.runAction(spec);
        } catch (e) {
          answer.ok = false;
          answer.error = t("הפעולה {0} נכשלה", spec.action);
          break;
        }
      }
      if (answer.alerts?.length) Alert.alert("", answer.alerts.join("\n"));
    }
    show(answer);
  };

  const output = (
    <>
      {state.error ? <ErrorText error={state.error} /> : null}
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
  describe: (b) => t("סקריפט · {0}", b.props?.mode === "button" ? b.props?.buttonLabel || "כפתור" : "תצוגה"),
  fields: [
    {
      key: "mode",
      label: "מתי רץ",
      type: "select",
      options: [
        { value: "show", label: "תמיד (מציג תוצאה)" },
        { value: "button", label: "בלחיצה על כפתור (יכול לשנות נתונים)" },
      ],
    },
    { key: "buttonLabel", label: "טקסט הכפתור", type: "text" },
    { key: "code", label: "קוד", type: "code" },
  ],
  create: () => ({
    id: newBlockId(),
    type: "script",
    props: { mode: "show", buttonLabel: t("הרץ"), code: EXAMPLE_SCRIPT },
  }),
});
