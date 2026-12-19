/**
 * A whole mini app in a .zip: only its text files come out.
 */
import { zipSync, strToU8 } from "fflate";

jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///docs/" }));
jest.mock("expo-sharing", () => ({}));
jest.mock("expo-document-picker", () => ({}));

const { textFilesInZip } = require("../miniAppFiles.js");

test("text files come out with their paths; Mac extras, pictures and dot files don't", () => {
  const zip = zipSync({
    "tips/App.jsx": strToU8("export default () => null; // ₪"),
    "tips/lib/math.ts": strToU8("export const a = 1;"),
    "tips/icon.png": new Uint8Array([1, 2, 3]),
    "__MACOSX/tips/._App.jsx": strToU8("x"),
    "tips/.DS_Store": strToU8("x"),
  });
  expect(textFilesInZip(zip)).toEqual([
    { name: "tips/App.jsx", text: "export default () => null; // ₪" },
    { name: "tips/lib/math.ts", text: "export const a = 1;" },
  ]);
});
