/**
 * The salary screens that already run in the sandbox (plan phase 4). Each
 * one is turned on by its switch in Settings ← תצוגה ← "מסכים חדשים"
 * (config.sandboxScreens), and the old screen stays as it was until the
 * new ones become the default.
 */
import React from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ReactAppBlock } from "../../../bayit/engine/blocks/reactApp.js";
import { SALARY_SCREENS } from "./screens.generated.js";
import { listScreenData } from "./screenData.js";

/** The screens that have a sandbox version, in the order they were moved. */
export const SANDBOX_SCREENS = [{ key: "list", label: "רשימת משמרות" }];

/** Whether the user turned on the sandbox version of this screen. */
export const usesSandboxScreen = (config, key) => config?.sandboxScreens?.[key] === true;

export function SandboxListScreen({ engine, shifts, hoursOnly, standardHours, jobName }) {
  const insets = useSafeAreaInsets();
  const bottomPad = (Platform.OS === "ios" ? insets.bottom || 20 : 20) + 68;
  const screen = listScreenData({ shifts, hoursOnly, standardHours, jobName, bottomPad });
  return <ReactAppBlock code={SALARY_SCREENS.list} height={0} engine={engine} data={{ screen }} builtIn />;
}
