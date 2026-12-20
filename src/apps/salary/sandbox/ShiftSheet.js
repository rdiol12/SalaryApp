/**
 * The add shift and shift details sheets, running in the sandbox (plan
 * phase 4). The main app keeps the shift being edited and changes it with
 * the same rules as before (shiftForm.js); the sheet itself, its pickers
 * and its color tags are the sandbox screen ShiftSheet.jsx. What only the
 * phone can do stays here: picking a photo or a PDF, opening and sharing
 * the PDF, and showing the photo full screen.
 */
import React, { useEffect, useRef, useState } from "react";
import { Platform, Modal, View, TouchableOpacity, Image, Dimensions, SafeAreaView } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { WebView } from "react-native-webview";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import { darkTheme as T, getThemeName } from "../../../shared/theme.js";
import { t, getLanguage } from "../../../shared/i18n";
import { ReactAppBlock } from "../../../bayit/engine/blocks/reactApp.js";
import { runPhoneAction } from "../../../bayit/engine/phoneActions.js";
import { SALARY_SCREENS } from "./screens.generated.js";
import { initialShiftDraft, applyShiftAction, shiftToSave, shiftScreenData } from "./shiftForm.js";

// The sheet answers every action itself, so the engine is only a stand-in.
const NO_ENGINE = { app: {}, data: {}, runAction() {} };

export default function SandboxShiftSheet({ mode, visible, date, existingData, onSave, onDuplicate, onClose, config, templates = [], presets }) {
  const [draft, setDraft] = useState(() => initialShiftDraft({ mode, existingData, date, config }));
  const [openKey, setOpenKey] = useState(0);
  const [imageViewerUri, setImageViewerUri] = useState(null);
  const [pdfViewerUri, setPdfViewerUri] = useState(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const opts = { mode, config, templates, presets: presets || undefined };

  useEffect(() => {
    if (!visible) return;
    setDraft(initialShiftDraft({ mode, existingData, date, config }));
    // A new key: the sheet's text fields and pickers start fresh.
    setOpenKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, existingData, date]);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      alert(t("סליחה, אנחנו זקוקים לגישה לגלריה כדי להעלות קבלה."));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.8 });
    if (!result.canceled) setDraft((d) => ({ ...d, receiptImage: result.assets[0].uri }));
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        setDraft((d) => ({ ...d, attachedFile: { uri: file.uri, name: file.name || "document.pdf" } }));
      }
    } catch (e) {
      alert(t("שגיאה בבחירת הקובץ"));
    }
  };

  const openFile = async () => {
    const file = draftRef.current.attachedFile;
    if (!file?.uri) return;
    try {
      if (Platform.OS === "android") {
        let fileUri = file.uri;
        if (!fileUri.startsWith("file://")) {
          const dest = FileSystem.cacheDirectory + (file.name || "document.pdf");
          await FileSystem.copyAsync({ from: fileUri, to: dest });
          fileUri = dest;
        }
        const contentUri = await FileSystem.getContentUriAsync(fileUri);
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", { data: contentUri, flags: 1, type: "application/pdf" });
      } else {
        setPdfViewerUri(file.uri);
      }
    } catch (e) {
      alert(t("שגיאה בפתיחת הקובץ"));
    }
  };

  const shareFile = async () => {
    const file = draftRef.current.attachedFile;
    if (!file?.uri) return;
    try {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: file.name });
      else alert(t("לא ניתן לשתף קבצים במכשיר זה"));
    } catch (e) {
      alert(t("שגיאה בשיתוף הקובץ"));
    }
  };

  const onAction = (spec) => {
    const args = spec.args || {};
    switch (spec.action) {
      case "shiftCancel":
        onClose?.();
        return true;
      case "shiftSave":
        onSave?.(...shiftToSave(draftRef.current, mode));
        return true;
      case "shiftDuplicate":
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(args.date))) onDuplicate?.(args.date, draftRef.current.shift);
        return true;
      case "haptic":
        if (Platform.OS !== "web") runPhoneAction("haptic", args).catch(() => {});
        return true;
      case "shiftPickImage":
        pickImage();
        return true;
      case "shiftPickFile":
        pickDocument();
        return true;
      case "shiftViewImage":
        setImageViewerUri(draftRef.current.receiptImage);
        return true;
      case "shiftOpenFile":
        openFile();
        return true;
      case "shiftShareFile":
        shareFile();
        return true;
      default: {
        if (!String(spec.action).startsWith("shift")) return false;
        setDraft((d) => applyShiftAction(d, spec.action, args, opts));
        return true;
      }
    }
  };

  const screen = { ...shiftScreenData({ mode, visible, openKey, draft, config, templates, presets: presets || undefined }), width: Dimensions.get("window").width };
  // getThemeName / getLanguage: a new theme or language draws the sheet again.
  void getThemeName();
  void getLanguage();

  return (
    <>
      <View style={{ position: "absolute", width: 1, height: 1, left: 0, top: 0 }}>
        <ReactAppBlock code={SALARY_SCREENS.shiftsheet} height={1} engine={NO_ENGINE} data={{ screen }} builtIn onAction={onAction} />
      </View>

      {/* In-app PDF viewer */}
      <SwipeSheet visible={!!pdfViewerUri} onClose={() => setPdfViewerUri(null)} backgroundColor={T.cardBg}>
        {({ dragHandlers }) => (
          <SafeAreaView style={{ flex: 1, backgroundColor: T.cardBg }}>
            <View
              style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: T.accent }}
              {...dragHandlers}
            >
              <TouchableOpacity onPress={() => setPdfViewerUri(null)} activeOpacity={0.7}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
              <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700", flex: 1, textAlign: "center" }}>
                {draft.attachedFile?.name || t("מסמך PDF")}
              </Text>
              <TouchableOpacity onPress={shareFile} activeOpacity={0.7}>
                <Ionicons name="share-outline" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            {pdfViewerUri && (
              <WebView
                source={{ uri: pdfViewerUri }}
                style={{ flex: 1 }}
                originWhitelist={["*", "file://"]}
                allowFileAccess
                allowUniversalAccessFromFileURLs
                showsVerticalScrollIndicator={false}
              />
            )}
          </SafeAreaView>
        )}
      </SwipeSheet>

      {/* Full-screen image viewer */}
      <Modal visible={!!imageViewerUri} transparent animationType="fade" onRequestClose={() => setImageViewerUri(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.92)", justifyContent: "center", alignItems: "center" }}>
          <TouchableOpacity style={{ position: "absolute", top: 48, right: 16, zIndex: 10 }} onPress={() => setImageViewerUri(null)}>
            <Ionicons name="close-circle" size={36} color="#fff" />
          </TouchableOpacity>
          {imageViewerUri && (
            <Image
              source={{ uri: imageViewerUri }}
              style={{ width: Dimensions.get("window").width, height: Dimensions.get("window").height * 0.8 }}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </>
  );
}
