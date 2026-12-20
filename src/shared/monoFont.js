import { Platform } from "react-native";

// A monospaced font on every platform ("Menlo" exists only on Apple).
export const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "Menlo, Consolas, monospace" });
