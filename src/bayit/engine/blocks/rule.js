/**
 * "כלל פשוט": when something happens, do one thing. No code: the event and
 * the action are picked from lists (rules.js turns them into a script).
 */
import React from "react";
import { registerBlock } from "../registry.js";
import { SCRIPT_EVENTS, EVENT_LABELS } from "../scripts/triggers.js";
import { RULE_ACTIONS } from "../rules.js";
import { EventScriptStatus } from "./script.js";
import { newBlockId } from "./basic.js";
import { t } from "../../../shared/i18n";

export function describeRule(p = {}) {
  const when = t(EVENT_LABELS[p.on || "shiftEnd"] || "");
  const action = RULE_ACTIONS.find((a) => a.value === (p.do || "alert"));
  let what = t(action?.label || "");
  if ((p.do || "alert") === "alert" && p.message) what = `${what}: ${String(p.message).slice(0, 30)}`;
  if (p.do === "setGoal" && p.amount) what = `${what}: ${p.amount}`;
  return t("{0} ← {1}", when, what);
}

function RuleBlock({ block, engine }) {
  return <EventScriptStatus block={block} engine={engine} on={block.props?.on} title={describeRule(block.props)} />;
}

registerBlock("rule", {
  component: RuleBlock,
  group: "basic",
  label: "כלל פשוט (בלי קוד)",
  describe: (b) => describeRule(b.props),
  fields: [
    {
      key: "on",
      label: "מתי",
      type: "select",
      options: SCRIPT_EVENTS.map((e) => ({ value: e, label: EVENT_LABELS[e] })),
    },
    { key: "do", label: "מה לעשות", type: "select", options: RULE_ACTIONS },
    {
      key: "message",
      label: "ההודעה",
      type: "text",
      showIf: (p) => (p.do || "alert") === "alert",
      hint: "אפשר לשלב ערכים בסוגריים מסולסלים, למשל: הרווחת {month.net} החודש",
    },
    { key: "page", label: "איזה מסך", type: "page", showIf: (p) => p.do === "goTo" },
    { key: "amount", label: "סכום היעד", type: "number", showIf: (p) => p.do === "setGoal" },
  ],
  create: () => ({
    id: newBlockId(),
    type: "rule",
    props: { on: "shiftEnd", do: "alert", message: t("כל הכבוד! עבדת {today.hours} שעות היום") },
  }),
});
