import React, { useState, useEffect, useMemo, useRef } from "react";
import useModalSheet from "../hooks/useModalSheet.js";
import {
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  Modal,
  Image,
  Dimensions,
  Animated,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Picker } from "@react-native-picker/picker";
import Ionicons from "../../../shared/i18n/Ionicons";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { WebView } from "react-native-webview";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import {
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { BlurView } from "expo-blur";
import ReAnimated from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { parseDateLocal, formatDateLocal } from "../utils/shiftFilters.js";
import TimePickerSection from "./shift/TimePickerSection.js";
import ShiftColorPicker from "./shift/ShiftColorPicker.js";
import { getShiftColorLabel } from "../utils/shiftColors.js";
import useSheetKeyboard from "../hooks/useSheetKeyboard.js";
import EarningsBreakdown from "./shift/EarningsBreakdown.js";

import {
  TYPE_WORK,
  TYPE_SABBATH,
  TYPE_SICK,
  TYPE_VACATION,
  SHIFT_TYPES,
  PRESETS,
  isTimedShift,
  computeTotalHours,
  applyPreset,
  applyTemplate,
  formatTime,
} from "../utils/shiftUtils.js";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import { t as tr } from "../../../shared/i18n";
import { getCustomFields } from "../../../bayit/engine/customFields.js";

export default function ShiftDetailsModal({
  visible,
  date,
  existingData,
  onSave,
  onClose,
  onDuplicate,
  templates = [],
  config,
}) {
  const [shift, setShift] = useState({
    startTime: "08:00",
    endTime: "17:00",
    totalHours: "9.00",
    type: TYPE_WORK,
    bonus: "0",
    notes: "",
    hourlyPercent: "100",
  });
  const [localDate, setLocalDate] = useState(new Date());
  const [receiptImage, setReceiptImage] = useState(null);
  const [attachedFile, setAttachedFile] = useState(null);
  const [colorLabel, setColorLabel] = useState("");
  const [showPicker, setShowPicker] = useState({ field: null, visible: false });
  const [dupPickerVisible, setDupPickerVisible] = useState(false);
  const [dupDateDraft, setDupDateDraft] = useState(null);
  const [imageViewerUri, setImageViewerUri] = useState(null);
  const [pdfViewerUri, setPdfViewerUri] = useState(null);

  const isIOS = Platform.OS === "ios";
  const sheet = useModalSheet(visible, onClose);
  const { scrollProps, keyboardHeight, revealField } = useSheetKeyboard();
  const notesRef = useRef(null);
  // The user's own shift fields (tips, km…), defined in the screens editor.
  const customFields = getCustomFields(config);
  const customRefs = useRef({});
  const colorLabelRef = useRef(null);
  const snapPoints = useMemo(() => ["92%"], []);

  // Drag-to-close for dup modal (raw touch events — works inside Modal on iOS)
  const dupTranslateY = useRef(new Animated.Value(0)).current;
  const dupDragStartY = useRef(0);

  const onDupHandleTouchStart = (e) => {
    dupDragStartY.current = e.nativeEvent.pageY;
    dupTranslateY.setValue(0);
  };

  const onDupHandleTouchMove = (e) => {
    const dy = e.nativeEvent.pageY - dupDragStartY.current;
    if (dy > 0) dupTranslateY.setValue(dy);
  };

  const onDupHandleTouchEnd = (e) => {
    const dy = e.nativeEvent.pageY - dupDragStartY.current;
    if (dy > 80) {
      Animated.timing(dupTranslateY, {
        toValue: 900,
        duration: 180,
        useNativeDriver: true,
      }).start(() => {
        dupTranslateY.setValue(0);
        setDupPickerVisible(false);
      });
    } else {
      Animated.spring(dupTranslateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 300,
      }).start();
    }
  };

  useEffect(() => {
    if (existingData) {
      const baseType = existingData.type || TYPE_WORK;
      if (baseType === TYPE_SICK || baseType === TYPE_VACATION) {
        setShift({
          notes: "",
          bonus: "0",
          hourlyPercent: "100",
          ...existingData,
          type: baseType,
          startTime: "08:00",
          endTime: "16:00",
          totalHours: "8.00",
        });
      } else {
        const startTime = existingData.startTime || "08:00";
        const endTime = existingData.endTime || "17:00";
        const totalHours =
          computeTotalHours(startTime, endTime) ||
          existingData.totalHours ||
          "0.00";
        setShift({ notes: "", bonus: "0", hourlyPercent: "100", ...existingData, startTime, endTime, totalHours });
      }
      setColorLabel(getShiftColorLabel(config, existingData.color));
      setReceiptImage(existingData.receiptImage || null);
      setAttachedFile(existingData.attachedFile || null);
    } else {
      const totalHours = computeTotalHours("08:00", "17:00");
      setShift({
        startTime: "08:00",
        endTime: "17:00",
        totalHours,
        type: TYPE_WORK,
        bonus: "0",
        notes: "",
        hourlyPercent: "100",
      });
      setColorLabel("");
    }
    setLocalDate(date ? parseDateLocal(date) : new Date());
  }, [visible, existingData, date]);

  const handleSave = () => {
    const totalHours = isTimedShift(shift.type)
      ? computeTotalHours(shift.startTime, shift.endTime) ||
        shift.totalHours ||
        "0.00"
      : "8.00";
    const finalDate = formatDateLocal(localDate);
    onSave(finalDate, {
      ...shift,
      totalHours,
      receiptImage,
      attachedFile,
      colorLabel: shift.color ? colorLabel : undefined,
    });
  };

  const handleApplyPreset = (preset) => {
    setShift(applyPreset(preset, shift));
  };

  const handleApplyTemplate = (tpl) => {
    setShift(applyTemplate(tpl, shift));
  };

  const handleDuplicateDate = (d) => {
    if (!d) return;
    const target = formatDateLocal(d);
    onDuplicate?.(target, shift);
    setDupPickerVisible(false);
  };

  const onTimeChange = (e, d) => {
    if (Platform.OS === "android") {
      setShowPicker({ field: null, visible: false });
      if (e.type === "set" && d) {
        if (showPicker.field === "date") {
          setLocalDate(d);
        } else {
          const timeStr = formatTime(d);
          const next =
            showPicker.field === "startTime"
              ? { ...shift, startTime: timeStr }
              : { ...shift, endTime: timeStr };
          next.totalHours =
            computeTotalHours(next.startTime, next.endTime) || next.totalHours;
          setShift(next);
        }
      }
      return;
    }
    if (!d) return;
    if (showPicker.field === "date") {
      setLocalDate(d);
    } else {
      const timeStr = formatTime(d);
      const next =
        showPicker.field === "startTime"
          ? { ...shift, startTime: timeStr }
          : { ...shift, endTime: timeStr };
      next.totalHours =
        computeTotalHours(next.startTime, next.endTime) || next.totalHours;
      setShift(next);
    }
  };

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      alert(tr("סליחה, אנחנו זקוקים לגישה לגלריה כדי להעלות קבלה."));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled) {
      setReceiptImage(result.assets[0].uri);
    }
  };

  const removeImage = () => {
    setReceiptImage(null);
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        setAttachedFile({ uri: file.uri, name: file.name || "document.pdf" });
      }
    } catch (e) {
      alert(tr("שגיאה בבחירת הקובץ"));
    }
  };

  const removeFile = () => {
    setAttachedFile(null);
  };

  const openFile = async () => {
    if (!attachedFile?.uri) return;
    try {
      if (Platform.OS === "android") {
        // On Android: copy to cache if needed, then open with system viewer
        let fileUri = attachedFile.uri;
        if (!fileUri.startsWith("file://")) {
          // content:// URI — copy to cache first
          const dest = FileSystem.cacheDirectory + (attachedFile.name || "document.pdf");
          await FileSystem.copyAsync({ from: fileUri, to: dest });
          fileUri = dest;
        }
        const contentUri = await FileSystem.getContentUriAsync(fileUri);
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: "application/pdf",
        });
      } else {
        // iOS: open in-app WebView
        setPdfViewerUri(attachedFile.uri);
      }
    } catch (e) {
      alert(tr("שגיאה בפתיחת הקובץ"));
    }
  };

  const shareFile = async () => {
    if (!attachedFile?.uri) return;
    try {
      const available = await Sharing.isAvailableAsync();
      if (available) {
        await Sharing.shareAsync(attachedFile.uri, {
          mimeType: "application/pdf",
          dialogTitle: attachedFile.name,
        });
      } else {
        alert(tr("לא ניתן לשתף קבצים במכשיר זה"));
      }
    } catch (e) {
      alert(tr("שגיאה בשיתוף הקובץ"));
    }
  };

  return (
    <>
    <BottomSheetModal
      {...sheet}
      snapPoints={snapPoints}
      // bottom-sheet v5 sizes to content by default; keep the fixed height.
      enableDynamicSizing={false}
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.sheetHandle}
      keyboardBehavior="extend"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
    >
      <SafeAreaView style={styles.container}>
        <LinearGradient
          colors={T.gradients.accent}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.header}
        >
          <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
            <Text style={styles.cancelText}>{tr("ביטול")}</Text>
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>{tr("פרטי משמרת")}</Text>
            {config?.hasMultipleJobs ? (
              <Text style={styles.headerJob}>{config.jobName}</Text>
            ) : null}
          </View>
          <TouchableOpacity onPress={handleSave} style={styles.headerBtn}>
            <Text style={styles.saveText}>{tr("שמור")}</Text>
          </TouchableOpacity>
        </LinearGradient>

        <BottomSheetScrollView
          {...scrollProps}
          contentContainerStyle={[
            styles.content,
            keyboardHeight > 0 && { paddingBottom: 16 + keyboardHeight },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{tr("פרטי יום העבודה")}</Text>
            <TouchableOpacity
              style={styles.card}
              onPress={() => setShowPicker({ field: "date", visible: true })}
              activeOpacity={0.7}
            >
              <View style={styles.cardItem}>
                <Ionicons name="calendar-outline" size={18} color={T.accent} />
                <Text style={styles.cardValue}>
                  {formatDateLocal(localDate)}
                </Text>
                <Text style={styles.cardLabel}>{tr("תאריך")}</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.card}
              onPress={() => setShowPicker({ field: "type", visible: true })}
              activeOpacity={0.7}
            >
              <View style={styles.cardItem}>
                <Ionicons name="bookmark-outline" size={18} color={T.accent} />
                <Text style={styles.cardValue}>{shift.type}</Text>
                <Text style={styles.cardLabel}>{tr("סוג")}</Text>
              </View>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{tr("צבע ומשמעות")}</Text>
            <ShiftColorPicker
              value={{ color: shift.color || null, label: colorLabel }}
              onChange={({ color, label }) => {
                setShift((prev) => ({ ...prev, color: color || undefined }));
                setColorLabel(label);
              }}
              config={config}
              inputRef={colorLabelRef}
              onInputFocus={() => revealField(colorLabelRef)}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{tr("זמני עבודה")}</Text>
            {isTimedShift(shift.type) ? (
              <TimePickerSection
                shift={shift}
                date={formatDateLocal(localDate)}
                isIOS={isIOS}
                showPicker={showPicker}
                setShowPicker={setShowPicker}
                onTimeChange={onTimeChange}
                presets={config.presets || PRESETS}
                templates={templates}
                onApplyPreset={handleApplyPreset}
                onApplyTemplate={handleApplyTemplate}
              />
            ) : (
              <View style={styles.infoCard}>
                <Text style={styles.infoText}>
                  {shift.type === TYPE_VACATION
                    ? tr("חופשה מחושבת כברירת מחדל כ-8 שעות.")
                    : tr("מחלה מחושבת לפי חוק (יום 1: 0%, ימים 2-3: 50%, מיום 4: 100%).")}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{tr("פירוט שכר")}</Text>
            <EarningsBreakdown shift={shift} config={config} date={formatDateLocal(localDate)} />

          </View>

          {customFields.length ? (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>{tr("שדות נוספים")}</Text>
              <View style={styles.customCard}>
                {customFields.map((f, i) => (
                  <View key={f.key} style={[styles.customRow, i < customFields.length - 1 && styles.customRowBorder]}>
                    <Text style={styles.customLabel} numberOfLines={1}>
                      {f.kind === "currency" ? `${f.label} (₪)` : f.label}
                    </Text>
                    <BottomSheetTextInput
                      ref={(el) => {
                        customRefs.current[f.key] = el;
                      }}
                      style={styles.customInput}
                      value={String(shift.custom?.[f.key] ?? "")}
                      onChangeText={(v) =>
                        setShift((prev) => ({ ...prev, custom: { ...(prev.custom || {}), [f.key]: v.replace(/[^0-9.\-]/g, "") } }))
                      }
                      onFocus={() => revealField({ current: customRefs.current[f.key] })}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={T.textMuted}
                      accessibilityLabel={f.label}
                    />
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{tr("הערות מהשטח")}</Text>
            <View style={styles.notesCard}>
              <BottomSheetTextInput
                style={styles.notesInput}
                value={shift.notes ?? ""}
                onChangeText={(v) => setShift((prev) => ({ ...prev, notes: v }))}
                multiline
                ref={notesRef}
                onFocus={() => revealField(notesRef)}
                placeholder={tr("כתוב הערות למשמרת...")}
                placeholderTextColor={T.textMuted}
                textAlignVertical="top"
              />
            </View>
          </View>

          <View style={styles.section}>
            <TouchableOpacity
              style={styles.dupBtn}
              onPress={() => {
                dupTranslateY.setValue(0);
                setDupPickerVisible(true);
              }}
            >
              <Ionicons name="copy-outline" size={16} color={T.accent} />
              <Text style={styles.dupText}>{tr("שכפל משמרת לתאריך אחר")}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{tr("קבלה / צרופות")}</Text>
            {receiptImage ? (
              <View style={styles.receiptFrame}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setImageViewerUri(receiptImage)}
                >
                  <ReAnimated.Image
                    source={{ uri: receiptImage }}
                    style={styles.receipt}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.removeImg}
                  onPress={removeImage}
                >
                  <Ionicons name="close-circle" size={26} color={T.red} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.addReceipt} onPress={pickImage}>
                <Ionicons name="camera" size={24} color={T.accent} />
                <Text style={styles.addReceiptText}>{tr("צרף צילום קבלה")}</Text>
              </TouchableOpacity>
            )}

            <View style={{ height: 10 }} />

            {attachedFile ? (
              <TouchableOpacity
                style={styles.fileCard}
                onPress={openFile}
                onLongPress={shareFile}
                delayLongPress={500}
                activeOpacity={0.75}
              >
                <View style={styles.fileInfo}>
                  <View style={styles.fileIconBox}>
                    <Ionicons name="document-text" size={22} color={T.red} />
                  </View>
                  <View style={styles.fileDetails}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {attachedFile.name}
                    </Text>
                    <Text style={styles.fileHint}>{tr("לחץ לפתיחה · לחץ לחיצה ארוכה לשיתוף")}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.fileRemove}
                  onPress={removeFile}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={24} color={T.red} />
                </TouchableOpacity>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.addReceipt}
                onPress={pickDocument}
              >
                <Ionicons name="document-attach" size={24} color={T.accent} />
                <Text style={styles.addReceiptText}>{tr("צרף קובץ PDF")}</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={{ height: 60 }} />
        </BottomSheetScrollView>

        {showPicker.visible &&
          (showPicker.field === "date" || showPicker.field === "type") && (
            <View style={styles.pickerOverlay}>
              <BlurView
                intensity={90}
                tint={T.isDark ? "dark" : "light"}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.pickerContent}>
                {showPicker.field === "date" ? (
                  <DateTimePicker
                    value={localDate}
                    mode="date"
                    display="spinner"
                    onChange={onTimeChange}
                  />
                ) : (
                  <Picker
                    selectedValue={shift.type}
                    onValueChange={(v) => {
                      Haptics.selectionAsync();
                      if (v === TYPE_SICK || v === TYPE_VACATION) {
                        setShift((prev) => ({
                          ...prev,
                          type: v,
                          startTime: "08:00",
                          endTime: "16:00",
                          totalHours: "8.00",
                        }));
                      } else {
                        setShift((prev) => ({ ...prev, type: v }));
                      }
                    }}
                  >
                    {SHIFT_TYPES.map((t) => (
                      <Picker.Item
                        key={t.value}
                        label={tr(t.label)}
                        value={t.value}
                      />
                    ))}
                  </Picker>
                )}
                <TouchableOpacity
                  style={styles.doneBtn}
                  onPress={() => setShowPicker({ field: null, visible: false })}
                >
                  <Text style={styles.doneBtnText}>{tr("סיום")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

      </SafeAreaView>
    </BottomSheetModal>

    {/* Duplicate date picker — separate Modal so it renders above BottomSheet */}
    <Modal
      visible={dupPickerVisible}
      transparent
      animationType="none"
      onRequestClose={() => {
        dupTranslateY.setValue(0);
        setDupPickerVisible(false);
      }}
    >
      <View style={styles.modalBackdrop}>
        <Animated.View
          style={[styles.pickerContent, { transform: [{ translateY: dupTranslateY }] }]}
        >
          <View
            style={styles.dupHandleArea}
            onTouchStart={onDupHandleTouchStart}
            onTouchMove={onDupHandleTouchMove}
            onTouchEnd={onDupHandleTouchEnd}
          >
            <View style={styles.dupHandle} />
          </View>
          <Text style={styles.dupModalTitle}>{tr("בחר תאריך לשכפול")}</Text>
          <View style={styles.datePickerWrapper}>
            <DateTimePicker
              value={dupDateDraft || localDate}
              mode="date"
              display={Platform.OS === "ios" ? "inline" : "spinner"}
              onChange={(e, d) => d && setDupDateDraft(d)}
              style={styles.datePicker}
              minimumDate={new Date(2020, 0, 1)}
              maximumDate={new Date(2030, 11, 31)}
              themeVariant={T.isDark ? "dark" : "light"}
              accentColor={T.accent}
            />
          </View>
          <TouchableOpacity
            style={styles.doneBtn}
            onPress={() => handleDuplicateDate(dupDateDraft || localDate)}
          >
            <Text style={styles.doneBtnText}>{tr("שכפל כעת")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.cancelDupBtn}
            onPress={() => setDupPickerVisible(false)}
          >
            <Text style={styles.cancelDupText}>{tr("ביטול")}</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>

    {/* In-app PDF viewer */}
    <SwipeSheet
      visible={!!pdfViewerUri}
      onClose={() => setPdfViewerUri(null)}
      backgroundColor={T.cardBg}
    >
      {({ dragHandlers }) => (
      <SafeAreaView style={styles.pdfViewerWrapper}>
        <View style={styles.pdfViewerHeader} {...dragHandlers}>
          <TouchableOpacity onPress={() => setPdfViewerUri(null)} activeOpacity={0.7}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.pdfViewerTitle}>
            {attachedFile?.name || tr("מסמך PDF")}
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
    <Modal
      visible={!!imageViewerUri}
      transparent
      animationType="fade"
      onRequestClose={() => setImageViewerUri(null)}
    >
      <View style={styles.imageViewerBg}>
        <TouchableOpacity
          style={styles.imageViewerClose}
          onPress={() => setImageViewerUri(null)}
        >
          <Ionicons name="close-circle" size={36} color="#fff" />
        </TouchableOpacity>
        {imageViewerUri && (
          <Image
            source={{ uri: imageViewerUri }}
            style={styles.imageViewerImg}
            resizeMode="contain"
          />
        )}
      </View>
    </Modal>
    </>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  sheetBackground: { backgroundColor: T.bg },
  sheetHandle: { backgroundColor: T.handle, width: 50 },
  header: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  headerTitleWrap: { alignItems: "center" },
  headerJob: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600", marginTop: 2 },
  headerBtn: { padding: 4, minWidth: 60 },
  cancelText: { color: "#fff", fontSize: 15, fontWeight: "500", opacity: 0.9 },
  saveText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
    textAlign: "left",
  },
  content: { padding: 16 },
  section: { marginBottom: 24 },
  sectionLabel: {
    color: T.textMuted,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
    textAlign: "right",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 14,
    marginBottom: 10,
    ...T.shadows.sm,
    borderWidth: 1,
    borderColor: T.tint,
  },
  cardItem: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
  },
  cardValue: {
    flex: 1,
    color: T.accent,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "right",
  },
  cardLabel: {
    color: T.textSecondary,
    fontSize: 14,
    fontWeight: "500",
  },
  infoCard: {
    backgroundColor: "rgba(62, 142, 208, 0.05)",
    padding: 16,
    borderRadius: T.radiusLg,
    borderWidth: 1,
    borderColor: "rgba(62, 142, 208, 0.1)",
  },
  infoText: {
    color: T.accent,
    fontSize: 13,
    textAlign: "right",
    lineHeight: 20,
    fontWeight: "500",
  },
  inputRow: {
    flexDirection: "row-reverse",
    gap: 12,
    marginTop: 12,
  },
  inputBox: {
    flex: 1,
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    padding: 10,
    borderWidth: 1,
    borderColor: T.tintStrong,
    alignItems: "center",
  },
  miniLabel: {
    color: T.textMuted,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 4,
  },
  textInput: {
    color: T.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    width: "100%",
  },
  notesCard: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 12,
    height: 100,
    ...T.shadows.sm,
  },
  customCard: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    paddingHorizontal: 12,
    ...T.shadows.sm,
  },
  customRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 10 },
  customRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  customLabel: { flex: 1, fontSize: 15, color: T.text, textAlign: "right" },
  customInput: { width: 110, fontSize: 17, fontWeight: "700", color: T.text, textAlign: "center", paddingVertical: 4, borderRadius: 8, backgroundColor: T.bg },
  notesInput: {
    flex: 1,
    color: T.text,
    fontSize: 14,
    textAlign: "right",
  },
  dupBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: T.tint,
    padding: 12,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.tintStrong,
  },
  dupText: {
    color: T.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  receiptFrame: {
    borderRadius: T.radiusLg,
    overflow: "hidden",
    height: 200,
    backgroundColor: T.tintStrong,
  },
  receipt: { width: "100%", height: "100%" },
  removeImg: { position: "absolute", top: 8, right: 8 },
  addReceipt: {
    height: 60,
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: T.accent,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  addReceiptText: { color: T.accent, fontSize: 14, fontWeight: "700" },
  fileCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 12,
    ...T.shadows.sm,
    borderWidth: 1,
    borderColor: T.tint,
  },
  fileInfo: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
  },
  fileIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "rgba(239,68,68,0.08)",
    justifyContent: "center",
    alignItems: "center",
  },
  fileDetails: {
    flex: 1,
    alignItems: "flex-end",
  },
  fileName: {
    color: T.text,
    fontSize: 13,
    fontWeight: "700",
  },
  fileHint: {
    color: T.textMuted,
    fontSize: 10,
    marginTop: 3,
    textAlign: "right",
  },
  fileRemove: {
    padding: 4,
    marginLeft: 4,
  },
  pickerOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  dupModalTitle: {
    color: T.text,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  cancelDupBtn: {
    padding: 14,
    alignItems: "center",
    marginTop: 6,
  },
  cancelDupText: {
    color: T.textSecondary,
    fontSize: 15,
  },
  // In-app PDF viewer
  pdfViewerWrapper: { flex: 1, backgroundColor: T.cardBg },
  pdfViewerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: T.accent,
  },
  pdfViewerTitle: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    flex: 1,
    textAlign: "center",
  },

  // Full-screen image viewer
  imageViewerBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    justifyContent: "center",
    alignItems: "center",
  },
  imageViewerClose: {
    position: "absolute",
    top: 48,
    right: 16,
    zIndex: 10,
  },
  imageViewerImg: {
    width: Dimensions.get("window").width,
    height: Dimensions.get("window").height * 0.8,
  },
  pickerContent: {
    backgroundColor: T.cardBg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 34,
    minHeight: Platform.OS === "ios" ? 520 : 380,
    ...T.shadows.lg,
  },
  dupHandleArea: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginBottom: 4,
  },
  dupHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: T.handle,
  },
  datePickerWrapper: {
    height: Platform.OS === "ios" ? 320 : 200,
    justifyContent: "center",
  },
  datePicker: {
    height: Platform.OS === "ios" ? 320 : 200,
    width: "100%",
  },
  doneBtn: {
    backgroundColor: T.accent,
    padding: 16,
    borderRadius: 16,
    alignItems: "center",
    marginTop: 10,
  },
  doneBtnText: { color: "#fff", fontSize: 16, fontWeight: "800" },
}));
