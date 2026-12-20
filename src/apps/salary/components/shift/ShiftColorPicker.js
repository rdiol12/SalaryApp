import React, { useState, useRef } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  Animated,
} from "react-native";
import Text from "../../../../shared/i18n/Text";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import Ionicons from "../../../../shared/i18n/Ionicons";
import * as Haptics from "expo-haptics";
import ColorPicker, {
  HueSlider,
  Panel1,
  Preview,
  InputWidget,
} from "reanimated-color-picker";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import {
  SHIFT_COLOR_PALETTE,
  getShiftColorPresets,
} from "../../utils/shiftColors.js";
import { t as tr } from "../../../../shared/i18n";

const tap = () => {
  try {
    Haptics.selectionAsync();
  } catch (e) {}
};

/**
 * Lets the user tag a shift with one of their own colors ("tags").
 * Each tag is a color plus what it means; tags are saved app-wide.
 *
 * Shown as a row of chips: ללא, the saved tags, and "+ חדש". A long press
 * on a tag renames it. "+ חדש" opens a small editor: a color and a name.
 *
 * value:    { color, label }  (color null = no tag)
 * onChange: ({ color, label }) => void
 * config:   for the saved tags
 */
export default function ShiftColorPicker({ value, onChange, config, inputRef, onInputFocus }) {
  const color = value?.color || null;
  const label = value?.label ?? "";

  // Saved tags, plus the shift's own tag when it is new (not saved yet).
  const saved = getShiftColorPresets(config);
  const tags =
    color && !saved.some((t) => t.color === color)
      ? [...saved, { color, label }]
      : saved.map((t) => (t.color === color ? { color, label } : t));

  // Ready colors for a new tag: the saved tags' colors, then the palette.
  const swatchColors = [
    ...new Set([...saved.map((t) => t.color), ...SHIFT_COLOR_PALETTE]),
  ].slice(0, 7);

  // null = closed; { color, label, isNew } = editing.
  const [editor, setEditor] = useState(null);

  const select = (tag) => {
    tap();
    setEditor(null);
    if (!tag || tag.color === color) onChange({ color: null, label: "" });
    else onChange({ color: tag.color, label: tag.label });
  };

  const openNew = () => {
    tap();
    const used = new Set(tags.map((t) => t.color));
    const free =
      SHIFT_COLOR_PALETTE.find((c) => !used.has(c)) || SHIFT_COLOR_PALETTE[0];
    setEditor({ color: free, startColor: free, label: "", isNew: true });
  };

  const openEdit = (tag) => {
    tap();
    setEditor({ color: tag.color, label: tag.label, isNew: false });
  };

  const saveEditor = () => {
    if (!editor) return;
    tap();
    onChange({ color: editor.color, label: editor.label.trim() });
    setEditor(null);
  };

  return (
    <View style={styles.card}>
      <View style={styles.chips}>
        <Chip label={tr("ללא")} active={!color} onPress={() => select(null)} />
        {tags.map((t) => (
          <Chip
            key={t.color}
            color={t.color}
            label={t.label || tr("ללא שם")}
            active={t.color === color}
            onPress={() => select(t)}
            onLongPress={() => openEdit(t)}
          />
        ))}
        <TouchableOpacity
          style={[styles.chip, styles.chipAdd]}
          onPress={openNew}
          activeOpacity={0.7}
        >
          <Ionicons name="add" size={16} color={T.accent} />
          <Text style={styles.chipAddText}>{tr("חדש")}</Text>
        </TouchableOpacity>
      </View>

      {editor ? (
        <View style={styles.editor}>
          {editor.isNew ? (
            <View>
              {/* Ready colors: tap to use, hold 4 seconds for more options. */}
              <View style={styles.swatchRow}>
                {swatchColors.map((c) => (
                  <HoldSwatch
                    key={c}
                    color={c}
                    active={c === editor.color}
                    onPress={() => {
                      tap();
                      setEditor((e) => ({ ...e, color: c, startColor: c }));
                    }}
                    onHold={() => {
                      try {
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      } catch (e) {}
                      setEditor((e) => ({ ...e, color: c, startColor: c, advanced: true }));
                    }}
                  />
                ))}
              </View>
              {/* A long rainbow bar: hold and slide a finger along it. */}
              <ColorPicker
                key={`${editor.startColor}-${editor.advanced ? "adv" : "basic"}`}
                value={editor.startColor}
                sliderThickness={28}
                thumbSize={32}
                boundedThumb
                onChangeJS={(c) =>
                  setEditor((e) => (e ? { ...e, color: c.hex.slice(0, 7).toUpperCase() } : e))
                }
                onCompleteJS={tap}
                style={styles.slider}
              >
                {editor.advanced ? <Panel1 style={styles.panel} /> : null}
                <HueSlider thumbShape="circle" style={styles.hue} />
                <Preview style={styles.preview} textStyle={styles.previewText} />
                {editor.advanced ? (
                  <InputWidget
                    defaultFormat="HEX"
                    formats={["HEX"]}
                    disableAlphaChannel
                    inputStyle={styles.hexInput}
                    inputTitleStyle={styles.hexTitle}
                    containerStyle={styles.hexBox}
                  />
                ) : null}
              </ColorPicker>
              {editor.advanced ? (
                <TouchableOpacity
                  onPress={() => setEditor((e) => ({ ...e, startColor: e.color, advanced: false }))}
                  style={styles.lessBtn}
                >
                  <Text style={styles.lessText}>{tr("פחות אפשרויות")}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.holdHint}>{tr("החזק צבע 4 שניות לאפשרויות נוספות")}</Text>
              )}
            </View>
          ) : null}
          <View style={styles.editorRow}>
            <View style={[styles.editDot, { backgroundColor: editor.color }]} />
            <BottomSheetTextInput
              ref={inputRef}
              onFocus={onInputFocus}
              style={styles.input}
              value={editor.label}
              onChangeText={(v) => setEditor((e) => ({ ...e, label: v }))}
              placeholder={tr("שם, למשל: לילה, אירוע")}
              placeholderTextColor={T.textPlaceholder}
              maxLength={20}
              returnKeyType="done"
              onSubmitEditing={saveEditor}
            />
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: editor.color }]}
              onPress={saveEditor}
              activeOpacity={0.8}
            >
              <Text style={styles.saveText}>{editor.isNew ? tr("הוסף") : tr("עדכן")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : tags.length ? (
        <Text style={styles.hint}>{tr("לחיצה ארוכה על תגית משנה את השם שלה")}</Text>
      ) : null}
    </View>
  );
}

const HOLD_MS = 4000;

/** A color dot: tap to pick it; hold it 4 seconds (a ring fills) for more. */
function HoldSwatch({ color, active, onPress, onHold }) {
  const progress = useRef(new Animated.Value(0)).current;
  const start = () => {
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_MS,
      useNativeDriver: true,
    }).start();
  };
  const stop = () => {
    progress.stopAnimation();
    progress.setValue(0);
  };
  return (
    <Pressable
      onPress={onPress}
      onLongPress={() => {
        stop();
        onHold();
      }}
      delayLongPress={HOLD_MS}
      onPressIn={start}
      onPressOut={stop}
      style={[styles.swatchRing, active && { borderColor: color }]}
    >
      <View style={[styles.swatch, { backgroundColor: color }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.swatchFill,
            { opacity: progress, transform: [{ scale: progress }] },
          ]}
        />
      </View>
    </Pressable>
  );
}

function Chip({ label, color, active, onPress, onLongPress }) {
  const fill = color || T.textSecondary;
  return (
    <TouchableOpacity
      style={[
        styles.chip,
        color && { borderColor: color },
        active && { backgroundColor: fill, borderColor: fill },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      activeOpacity={0.7}
    >
      {color && !active ? (
        <View style={[styles.chipDot, { backgroundColor: color }]} />
      ) : null}
      {active && color ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
      <Text
        style={[styles.chipText, active && styles.chipTextActive]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    card: {
      backgroundColor: T.cardBg,
      borderRadius: T.radiusMd,
      borderWidth: 1,
      borderColor: T.border,
      paddingVertical: 10,
    },
    chips: {
      flexDirection: "row-reverse",
      flexWrap: "wrap",
      gap: 8,
      paddingHorizontal: 12,
    },
    chip: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 6,
      height: 34,
      paddingHorizontal: 14,
      borderRadius: 17,
      borderWidth: 1.5,
      borderColor: T.border,
      backgroundColor: T.cardBg,
    },
    chipDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    chipText: {
      fontSize: 14,
      fontWeight: "600",
      color: T.text,
      maxWidth: 120,
    },
    chipTextActive: {
      color: "#fff",
    },
    chipAdd: {
      borderStyle: "dashed",
      borderColor: T.accent,
      gap: 2,
    },
    chipAddText: {
      fontSize: 14,
      fontWeight: "600",
      color: T.accent,
    },
    editor: {
      marginTop: 12,
      marginHorizontal: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: T.divider,
    },
    swatchRow: {
      flexDirection: "row-reverse",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    swatchRing: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 2,
      borderColor: "transparent",
      alignItems: "center",
      justifyContent: "center",
    },
    swatch: {
      width: 30,
      height: 30,
      borderRadius: 15,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    swatchFill: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: "rgba(255,255,255,0.55)",
    },
    slider: {
      width: "100%",
      gap: 10,
    },
    panel: {
      height: 150,
      borderRadius: 12,
    },
    hue: {
      borderRadius: 14,
    },
    preview: {
      height: 34,
      borderRadius: 10,
    },
    previewText: {
      fontSize: 12,
    },
    hexBox: {
      marginTop: 2,
    },
    hexInput: {
      color: T.text,
      borderColor: T.border,
      borderRadius: T.radiusSm,
      backgroundColor: T.inputBg,
    },
    hexTitle: {
      color: T.textMuted,
    },
    lessBtn: {
      alignSelf: "flex-end",
      paddingVertical: 8,
    },
    lessText: {
      color: T.accent,
      fontSize: 12,
      fontWeight: "600",
    },
    holdHint: {
      fontSize: 11,
      color: T.textMuted,
      textAlign: "right",
      marginTop: 8,
    },
    editDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
    },
    editorRow: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 8,
      marginTop: 12,
    },
    input: {
      flex: 1,
      minWidth: 0,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: T.radiusSm,
      backgroundColor: T.inputBg,
      fontSize: 14,
      color: T.text,
      textAlign: "right",
    },
    saveBtn: {
      height: 40,
      paddingHorizontal: 16,
      borderRadius: T.radiusSm,
      alignItems: "center",
      justifyContent: "center",
    },
    saveText: {
      color: "#fff",
      fontWeight: "700",
      fontSize: 14,
    },
    hint: {
      fontSize: 11,
      color: T.textMuted,
      marginTop: 8,
      paddingHorizontal: 12,
      textAlign: "right",
    },
  }),
);
