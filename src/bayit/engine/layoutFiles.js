/**
 * Saving and opening layout files (see share.js for the format).
 * Phone: writes to the cache folder and opens the share sheet; opens files
 * with the document picker. Web: downloads, and reads the picked file.
 */
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import { layoutFileName } from "./share.js";
import { t } from "../../shared/i18n";

/** Shares a file built by buildLayoutFile / buildPageFile. */
export async function shareLayoutFile(file) {
  const name = layoutFileName(file);
  const json = JSON.stringify(file, null, 2);
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  const path = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(path, json);
  if (!(await Sharing.isAvailableAsync())) throw new Error(t("אין אפשרות לשתף במכשיר הזה"));
  await Sharing.shareAsync(path, {
    mimeType: "application/json",
    UTI: "public.json",
    dialogTitle: file.kind === "page" ? t("שיתוף המסך") : t("שיתוף המסכים"),
  });
  return true;
}

/** Lets the user pick a file. Resolves with its text, or null if canceled. */
export async function pickLayoutFileText() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "public.json", "text/plain", "*/*"],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets ? result.assets[0] : result;
  if (Platform.OS === "web") {
    if (asset.file?.text) return asset.file.text();
    return (await fetch(asset.uri)).text();
  }
  return FileSystem.readAsStringAsync(asset.uri);
}
