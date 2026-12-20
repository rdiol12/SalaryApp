/**
 * The layout editor ("עריכת המסכים", from the side menu).
 *
 * - Tabs: reorder, show or hide, add a new page.
 * - A page: rename, pick an icon, delete it (pages users added).
 * - Its blocks: reorder, hide, open a block's settings, delete it, add new
 *   blocks from the palette into the page or into a card or row.
 * - Cards inside the built-in screens (sections): reorder and hide.
 * - Files: share one page or all of them, and open a shared file.
 * - Undo the last change, or go back to an earlier version.
 *
 * Every change is saved at once, and the screen behind the sheet redraws.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  View,
  ScrollView,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Alert,
  TextInput,
} from "react-native";
import Text from "../../shared/i18n/Text";
import Ionicons from "../../shared/i18n/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { darkTheme as T, themedStyles, flip } from "../../shared/theme.js";
import { getBlockDef, listBlockTypes, isKnownBlockType } from "./registry.js";
import {
  buildLayoutFile,
  buildPageFile,
  parseLayoutFile,
  describeLayoutFile,
  addImportedPages,
  extraPages,
  LayoutFileError,
} from "./share.js";
import { shareLayoutFile, pickLayoutFileText } from "./layoutFiles.js";
import { describeWhen, describeVersion } from "./history.js";
import { DEFAULT_LAYOUT } from "./layout.js";
import { allSectionsInOrder } from "./sections.js";
import { ICONS } from "./fields.js";
import BlockSettings from "./editor/BlockSettings.js";
import DragList, { DragScrollContext } from "./editor/DragList.js";
import { QrShowModal, QrScanModal } from "./editor/QrModals.js";
import TemplatesGallery from "./editor/TemplatesGallery.js";
import CustomFieldsCard from "./editor/CustomFieldsCard.js";
import EditorTour, { useEditorTour } from "./editor/EditorTour.js";
import { newBlockId } from "./blocks/basic.js";
import { encodeLayoutQr, decodeLayoutQr } from "./qr.js";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useScriptHost } from "./scripts/ScriptHost.js";
import { runScriptWith } from "./blocks/script.js";
import {
  moveTab,
  moveBlock,
  setBlockHidden,
  moveSection,
  setSectionHidden,
  resetPage,
  addPage,
  deletePage,
  updatePage,
  addBlock,
  deleteBlock,
  setBlockField,
  isBuiltInPage,
} from "./edit.js";
import { t, isRTL } from "../../shared/i18n";

const ArrowButtons = ({ onUp, onDown, canUp, canDown }) => (
  <View style={styles.arrows}>
    <TouchableOpacity
      onPress={onUp}
      disabled={!canUp}
      hitSlop={6}
      accessibilityLabel={t("הזז למעלה")}
      style={[styles.arrowBtn, !canUp && styles.disabled]}
    >
      <Ionicons name="chevron-up" size={18} color={T.accent} />
    </TouchableOpacity>
    <TouchableOpacity
      onPress={onDown}
      disabled={!canDown}
      hitSlop={6}
      accessibilityLabel={t("הזז למטה")}
      style={[styles.arrowBtn, !canDown && styles.disabled]}
    >
      <Ionicons name="chevron-down" size={18} color={T.accent} />
    </TouchableOpacity>
  </View>
);

const EditRow = ({ label, icon, shown = true, onToggle, canHide = true, arrows, depth = 0, onPress, open, last, handle }) => (
  <View style={[styles.row, depth > 0 && flip({ paddingRight: 12 + depth * 20, backgroundColor: T.bg }), !last && styles.rowBorder]}>
    {handle || null}
    {icon ? <Ionicons name={icon} size={18} color={shown ? T.accent : T.textSecondary} /> : null}
    <TouchableOpacity style={{ flex: 1 }} onPress={onPress} disabled={!onPress} accessibilityLabel={label}>
      <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 6 })}>
        <Text style={[styles.rowLabel, !shown && styles.hiddenLabel]} numberOfLines={1}>
          {label}
        </Text>
        {onPress ? (
          <Ionicons name={open ? "chevron-down" : "chevron-back"} size={14} color={T.textSecondary} />
        ) : null}
      </View>
    </TouchableOpacity>
    {arrows}
    {onToggle ? (
      <Switch
        value={shown}
        onValueChange={onToggle}
        disabled={!canHide && shown}
        trackColor={{ true: T.accent }}
      />
    ) : null}
  </View>
);

const PALETTE = () => listBlockTypes().filter((d) => d.create && !d.hiddenFromPalette);

export default function LayoutEditor({
  visible,
  onClose,
  layout,
  currentPageId,
  enabledModules = {},
  onChangeLayout,
  onToggleTab,
  onResetAll,
  onPageDeleted,
  data,
  engine,
  history = [],
  onUndo,
  onRestoreVersion,
  customFields = [],
  onChangeCustomFields,
  title,
}) {
  const scriptHost = useScriptHost();
  const testCode = scriptHost && engine
    ? (code, lang) => runScriptWith(scriptHost, engine, "editor-test", code, lang ? { lang } : undefined)
    : null;
  // Syntax check only (with the mini app's code modules, when editing one).
  const checkCode = scriptHost
    ? (code, lang) => scriptHost.run(code, { check: true, lang, modules: engine?.miniApp?.modules })
    : null;
  const insets = useSafeAreaInsets();
  const tour = useEditorTour(visible);
  const [pageId, setPageId] = useState(currentPageId);
  const [openBlock, setOpenBlock] = useState(null);
  const [paletteFor, setPaletteFor] = useState(null);
  const [nameDraft, setNameDraft] = useState("");
  // A file being imported (parsed), waiting for the user to choose.
  const [incoming, setIncoming] = useState(null);
  const [fileMessage, setFileMessage] = useState(null); // { text, error }
  const [showVersions, setShowVersions] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [qr, setQr] = useState(null); // { text, title } being shown
  const [scanning, setScanning] = useState(false);
  const [gallery, setGallery] = useState(false);
  const dragScroll = React.useMemo(() => ({ setDragging }), []);

  // A drop moves an item several places as one change (one undo step).
  const moveSteps = (moveOne, from, to) => {
    let next = layout;
    const dir = to > from ? 1 : -1;
    for (let k = from; k !== to; k += dir) next = moveOne(next, dir);
    if (next !== layout) onChangeLayout(next);
  };
  const scroller = useRef(null);

  useEffect(() => {
    if (visible) setPageId(layout.pages[currentPageId] ? currentPageId : layout.tabs[0]);
  }, [visible]);
  // A deleted page: go to the first one left.
  useEffect(() => {
    if (!layout.pages[pageId]) setPageId(layout.tabs[0]);
  }, [layout, pageId]);

  const page = layout.pages[pageId];
  useEffect(() => {
    // Built-in titles are stored in Hebrew; show them in the app language.
    setNameDraft(t(page?.title || ""));
    setOpenBlock(null);
    setPaletteFor(null);
  }, [pageId]);

  const shownTabs = layout.tabs.filter((id) => enabledModules[id] !== false);
  const pagesList = layout.tabs.map((id) => ({ id, title: layout.pages[id]?.title }));
  const builtIn = isBuiltInPage(DEFAULT_LAYOUT, pageId);

  const confirm = (title, message, yesText, onYes) =>
    Alert.alert(title, message, [
      { text: t("ביטול"), style: "cancel" },
      { text: yesText, style: "destructive", onPress: onYes },
    ]);

  const commitName = () => {
    const title = nameDraft.trim();
    if (!title || title === t(page?.title || "")) return;
    onChangeLayout(updatePage(layout, pageId, { title, tabLabel: title }));
  };

  const addNewPage = () => {
    const { layout: next, pageId: id } = addPage(layout);
    onChangeLayout(next);
    setPageId(id);
  };

  const shareFile = async (build) => {
    setFileMessage(null);
    try {
      await shareLayoutFile(build());
    } catch (e) {
      setFileMessage({ text: e?.message || t("השיתוף נכשל"), error: true });
    }
  };

  const openFile = async () => {
    setFileMessage(null);
    setIncoming(null);
    try {
      const text = await pickLayoutFileText();
      if (text == null) return;
      setIncoming(parseLayoutFile(text, isKnownBlockType));
    } catch (e) {
      setFileMessage({
        text: e instanceof LayoutFileError ? e.message : t("הקובץ לא נפתח"),
        error: true,
      });
    }
    scroller.current?.scrollTo?.({ y: 0, animated: true });
  };

  const showQr = (build, title) => {
    setFileMessage(null);
    const text = encodeLayoutQr(build());
    if (!text) {
      setFileMessage({ text: t("המסכים גדולים מדי לקוד QR. אפשר לשתף אותם בקובץ"), error: true });
      return;
    }
    setQr({ text, title });
  };

  const onQrScanned = (text) => {
    setScanning(false);
    setFileMessage(null);
    try {
      setIncoming(parseLayoutFile(decodeLayoutQr(text), isKnownBlockType));
    } catch (e) {
      setIncoming(null);
      setFileMessage({
        text: e instanceof LayoutFileError ? e.message : t("הקוד לא נקרא"),
        error: true,
      });
    }
    scroller.current?.scrollTo?.({ y: 0, animated: true });
  };

  // A user page's root is a container; built-in screens take no new blocks.
  const canAddBlocks = !!(page && getBlockDef(page.root?.type)?.container && !isBuiltInPage(DEFAULT_LAYOUT, pageId));

  const pickTemplate = (tp) => {
    setGallery(false);
    if (tp.kind === "page") {
      const { layout: next, pageIds } = addImportedPages(layout, [tp.build()]);
      onChangeLayout(next);
      setPageId(pageIds[0]);
      setFileMessage({ text: t("נוסף המסך \"{0}\"", tp.title) });
    } else if (canAddBlocks) {
      onChangeLayout(addBlock(layout, pageId, null, { ...tp.build(), id: newBlockId() }));
      setFileMessage({ text: t("נוסף \"{0}\" למסך", tp.title) });
    }
    scroller.current?.scrollTo?.({ y: 0, animated: true });
  };

  const importPages = (pages) => {
    const { layout: next, pageIds } = addImportedPages(layout, pages);
    onChangeLayout(next);
    setIncoming(null);
    setPageId(pageIds[0]);
    setFileMessage({ text: pages.length === 1 ? t("המסך נוסף") : t("נוספו {0} מסכים", pages.length) });
  };

  const replaceAll = () => {
    onChangeLayout(incoming.layout);
    setIncoming(null);
    setPageId(incoming.layout.tabs[0]);
    setFileMessage({ text: t("המסכים הוחלפו במסכים מהקובץ") });
  };

  const incomingExtra = incoming?.kind === "layout" ? extraPages(incoming.layout, DEFAULT_LAYOUT) : [];

  const applyFields = (blockId, patch) => {
    let next = layout;
    for (const [key, value] of Object.entries(patch)) {
      next = setBlockField(next, pageId, blockId, key, value);
    }
    onChangeLayout(next);
  };

  const palette = (parentId, depth) => (
    <View style={[styles.palette, flip({ marginRight: 12 + depth * 20 })]}>
      {PALETTE().map((def) => (
        <TouchableOpacity
          key={def.type}
          style={styles.paletteItem}
          onPress={() => {
            const block = def.create();
            onChangeLayout(addBlock(layout, pageId, parentId, block));
            setPaletteFor(null);
            if (def.fields?.length) setOpenBlock(block.id);
          }}
        >
          <Text style={styles.paletteText}>{def.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const addRow = (parentId, depth) => (
    <View key={`add-${parentId}`}>
      <TouchableOpacity
        style={[styles.row, styles.rowBorder, flip({ paddingRight: 12 + depth * 20 })]}
        onPress={() => setPaletteFor(paletteFor === parentId ? null : parentId)}
      >
        <Ionicons name="add-circle" size={20} color={T.accent} />
        <Text style={[styles.rowLabel, { color: T.accent }]}>
          {depth === 0 ? t("הוסף רכיב למסך") : t("הוסף רכיב לכאן")}
        </Text>
      </TouchableOpacity>
      {paletteFor === parentId ? palette(parentId, depth) : null}
    </View>
  );

  // One block, its settings, its cards (sections), and its children.
  const renderBlock = (block, siblings, index, depth, isRoot, handle) => {
    const def = getBlockDef(block.type);
    const label = def?.describe ? def.describe(block) : def?.label || block.type;
    const sectionIds = (def?.sections || []).map((s) => s.id);
    const order = allSectionsInOrder(sectionIds, block.props?.sections);
    const hiddenSections = new Set(block.props?.sections?.hidden || []);
    const isOpen = openBlock === block.id;
    const canEdit = !isRoot && (def?.fields?.length || def?.create);
    const childDepth = isRoot ? depth : depth + 1;

    return (
      <View key={block.id || index}>
        {!isRoot || !def?.container ? (
          <EditRow
            label={label}
            depth={depth}
            handle={handle}
            shown={!block.hidden}
            onToggle={isRoot ? null : (v) => onChangeLayout(setBlockHidden(layout, pageId, block.id, !v))}
            onPress={canEdit ? () => setOpenBlock(isOpen ? null : block.id) : null}
            open={isOpen}
            arrows={
              isRoot ? null : (
                <ArrowButtons
                  canUp={index > 0}
                  canDown={index < siblings - 1}
                  onUp={() => onChangeLayout(moveBlock(layout, pageId, block.id, -1))}
                  onDown={() => onChangeLayout(moveBlock(layout, pageId, block.id, 1))}
                />
              )
            }
          />
        ) : null}

        {isOpen ? (
          <View style={[styles.settings, flip({ marginRight: 12 + depth * 20 })]}>
            <BlockSettings
              block={block}
              def={def}
              pages={pagesList}
              data={data}
              onTestCode={testCode}
              onCheckCode={checkCode}
              onChange={(patch) => applyFields(block.id, patch)}
            />
            <TouchableOpacity
              style={styles.deleteBlock}
              onPress={() =>
                confirm(t("מחיקת רכיב"), t("למחוק את \"{0}\"?", label), t("מחק"), () => {
                  onChangeLayout(deleteBlock(layout, pageId, block.id));
                  setOpenBlock(null);
                })
              }
            >
              <Ionicons name="trash-outline" size={16} color={T.red} />
              <Text style={{ color: T.red, fontWeight: "600" }}>{t("מחק רכיב")}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <DragList
          items={order}
          keyOf={(sid) => sid}
          onMove={(from, to) =>
            moveSteps((l, dir) => moveSection(l, pageId, block.id, sectionIds, order[from], dir), from, to)
          }
          renderItem={(sid, si, handle) => {
          const meta = def.sections.find((s) => s.id === sid);
          return (
            <EditRow
              handle={handle}
              depth={childDepth}
              label={meta?.label || sid}
              shown={!hiddenSections.has(sid)}
              onToggle={(v) => onChangeLayout(setSectionHidden(layout, pageId, block.id, sid, !v))}
              arrows={
                <ArrowButtons
                  canUp={si > 0}
                  canDown={si < order.length - 1}
                  onUp={() => onChangeLayout(moveSection(layout, pageId, block.id, sectionIds, sid, -1))}
                  onDown={() => onChangeLayout(moveSection(layout, pageId, block.id, sectionIds, sid, 1))}
                />
              }
            />
          );
          }}
        />

        {def?.container ? (
          <>
            <DragList
              items={block.children || []}
              keyOf={(child, ci) => child.id || ci}
              onMove={(from, to) =>
                moveSteps((l, dir) => moveBlock(l, pageId, block.children[from].id, dir), from, to)
              }
              renderItem={(child, ci, handle) =>
                renderBlock(child, block.children.length, ci, childDepth, false, handle)
              }
            />
            {addRow(block.id, childDepth)}
          </>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose(pageId)}>
      {/* Gestures inside a Modal need their own root view. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
      <DragScrollContext.Provider value={dragScroll}>
      <View style={[styles.sheet, { paddingTop: 12 }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => onClose(pageId)} hitSlop={10} accessibilityLabel={t("סגירה")}>
            <Text style={styles.done}>{t("סיום")}</Text>
          </TouchableOpacity>
          <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 6 })}>
            <Text style={styles.title}>{title || t("עריכת המסכים")}</Text>
            <TouchableOpacity onPress={tour.open} hitSlop={10} accessibilityLabel={t("איך זה עובד")}>
              <Ionicons name="help-circle-outline" size={20} color={T.accent} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            onPress={onUndo}
            disabled={!history.length || !onUndo}
            hitSlop={10}
            accessibilityLabel={t("ביטול השינוי האחרון")}
            style={[styles.undoBtn, !history.length && styles.disabled]}
          >
            <Ionicons name="arrow-undo" size={18} color={T.accent} />
            <Text style={styles.undoText}>{t("ביטול")}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scroller}
          scrollEnabled={!dragging}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
          keyboardShouldPersistTaps="handled"
        >
          {fileMessage ? (
            <Text style={[styles.fileMessage, fileMessage.error && { color: T.red }]}>{fileMessage.text}</Text>
          ) : null}
          {incoming ? (
            <View style={[styles.card, styles.importCard]}>
              <Text style={styles.importTitle}>{t("פתיחת קובץ מסכים")}</Text>
              <Text style={styles.importText}>{describeLayoutFile(incoming)}</Text>
              {incoming.kind === "page" ? (
                <TouchableOpacity style={styles.importBtn} onPress={() => importPages([incoming.page])}>
                  <Text style={styles.importBtnText}>{t("הוספה כמסך חדש")}</Text>
                </TouchableOpacity>
              ) : (
                <>
                  {incomingExtra.length ? (
                    <TouchableOpacity style={styles.importBtn} onPress={() => importPages(incomingExtra)}>
                      <Text style={styles.importBtnText}>
                        {incomingExtra.length === 1 ? t("הוספת המסך החדש שבקובץ") : t("הוספת {0} המסכים החדשים שבקובץ", incomingExtra.length)}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity style={[styles.importBtn, styles.importBtnDanger]} onPress={replaceAll}>
                    <Text style={styles.importBtnText}>{t("החלפת כל המסכים שלי")}</Text>
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity style={styles.importCancel} onPress={() => setIncoming(null)}>
                <Text style={styles.resetText}>{t("ביטול")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Text style={styles.groupTitle}>{t("לשוניות")}</Text>
          <Text style={styles.hint}>{t("הסדר בסרגל התחתון, מימין לשמאל.")}</Text>
          <View style={styles.card}>
            <DragList
              items={layout.tabs}
              keyOf={(id) => id}
              onMove={(from, to) => moveSteps((l, dir) => moveTab(l, layout.tabs[from], dir), from, to)}
              renderItem={(id, i, handle) => {
              const p = layout.pages[id];
              const shown = enabledModules[id] !== false;
              return (
                <EditRow
                  handle={handle}
                  label={p.tabLabel || p.title || id}
                  icon={p.icon}
                  shown={shown}
                  canHide={shownTabs.length > 1}
                  onToggle={(v) => onToggleTab(id, v)}
                  arrows={
                    <ArrowButtons
                      canUp={i > 0}
                      canDown={i < layout.tabs.length - 1}
                      onUp={() => onChangeLayout(moveTab(layout, id, -1))}
                      onDown={() => onChangeLayout(moveTab(layout, id, 1))}
                    />
                  }
                />
              );
              }}
            />
            <TouchableOpacity style={[styles.row, styles.rowBorder]} onPress={addNewPage}>
              <Ionicons name="add-circle" size={20} color={T.accent} />
              <Text style={[styles.rowLabel, { color: T.accent }]}>{t("מסך חדש")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.row} onPress={() => setGallery(true)}>
              <Ionicons name="sparkles-outline" size={20} color={T.accent} />
              <Text style={[styles.rowLabel, { color: T.accent }]}>{t("גלריית תבניות")}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.groupTitle}>{t("מה מופיע בכל מסך")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {layout.tabs.map((id) => (
              <TouchableOpacity
                key={id}
                onPress={() => setPageId(id)}
                style={[styles.chip, id === pageId && styles.chipActive]}
              >
                <Text style={[styles.chipText, id === pageId && styles.chipTextActive]}>
                  {layout.pages[id].tabLabel || layout.pages[id].title || id}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {page ? (
            <>
              <View style={[styles.card, { padding: 12, gap: 10, marginBottom: 12 }]}>
                <Text style={styles.fieldLabel}>{t("שם המסך")}</Text>
                <TextInput
                  style={styles.input}
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  onEndEditing={commitName}
                  onBlur={commitName}
                  textAlign={isRTL() ? "right" : "left"}
                />
                <Text style={styles.fieldLabel}>{t("סמל")}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {ICONS.map((icon) => (
                    <TouchableOpacity
                      key={icon}
                      onPress={() => onChangeLayout(updatePage(layout, pageId, { icon }))}
                      style={[styles.iconChip, page.icon === icon && styles.chipActive]}
                    >
                      <Ionicons name={icon} size={20} color={page.icon === icon ? "#fff" : T.text} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              <View style={styles.card}>
                {renderBlock(page.root, 1, 0, 0, true)}
              </View>
            </>
          ) : null}

          {builtIn ? (
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={() =>
                confirm(t("איפוס המסך"), t("להחזיר את המסך הזה למצב המקורי?"), t("איפוס"), () =>
                  onChangeLayout(resetPage(layout, DEFAULT_LAYOUT, pageId)),
                )
              }
            >
              <Text style={styles.resetText}>{t("איפוס המסך הזה")}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={() =>
                confirm(t("מחיקת מסך"), t("למחוק את \"{0}\" וכל מה שבו?", page?.title), t("מחק"), () => {
                  onChangeLayout(deletePage(layout, pageId));
                  onPageDeleted?.(pageId);
                })
              }
            >
              <Text style={[styles.resetText, { color: T.red }]}>{t("מחיקת המסך הזה")}</Text>
            </TouchableOpacity>
          )}
          {history.length ? (
            <>
              <Text style={styles.groupTitle}>{t("גרסאות קודמות")}</Text>
              <Text style={styles.hint}>{t("כל שינוי נשמר כאן, כדי שאפשר יהיה לחזור אליו. השחזור עצמו אפשר לבטל.")}</Text>
              <View style={styles.card}>
                <EditRow
                  icon="time-outline"
                  label={showVersions ? t("הסתרת הגרסאות") : t("הצגת {0} גרסאות", history.length)}
                  onPress={() => setShowVersions((v) => !v)}
                  open={showVersions}
                  last={!showVersions}
                />
                {showVersions
                  ? history.map((entry, i) => (
                      <View key={`${entry.at}-${i}`} style={[styles.versionRow, i < history.length - 1 && styles.rowBorder]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.versionWhen}>{describeWhen(entry.at)}</Text>
                          <Text style={styles.versionText} numberOfLines={1}>{describeVersion(entry.layout)}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.versionBtn}
                          onPress={() => {
                            onRestoreVersion?.(i);
                            setFileMessage({ text: t("הגרסה שוחזרה") });
                            scroller.current?.scrollTo?.({ y: 0, animated: true });
                          }}
                        >
                          <Text style={styles.versionBtnText}>{t("שחזור")}</Text>
                        </TouchableOpacity>
                      </View>
                    ))
                  : null}
              </View>
            </>
          ) : null}

          {onChangeCustomFields ? <CustomFieldsCard fields={customFields} onChange={onChangeCustomFields} /> : null}

          <Text style={styles.groupTitle}>{t("שיתוף בקובץ")}</Text>
          <Text style={styles.hint}>{t("שולחים קובץ למישהו אחר (או לטלפון חדש), והוא פותח אותו כאן. רק המסכים עוברים, בלי משמרות ובלי שכר.")}</Text>
          <View style={styles.card}>
            <EditRow
              icon="share-outline"
              label={t("שיתוף המסך \"{0}\"", page?.title || "")}
              onPress={() => shareFile(() => buildPageFile(layout, pageId))}
            />
            <EditRow
              icon="albums-outline"
              label={t("שיתוף כל המסכים")}
              onPress={() => shareFile(() => buildLayoutFile(layout))}
            />
            <EditRow icon="folder-open-outline" label={t("פתיחת קובץ מסכים")} onPress={openFile} />
            <EditRow
              icon="qr-code-outline"
              label={t("קוד QR למסך \"{0}\"", page?.title || "")}
              onPress={() => showQr(() => buildPageFile(layout, pageId), page?.title || "")}
            />
            <EditRow
              icon="qr-code-outline"
              label={t("קוד QR לכל המסכים")}
              onPress={() => showQr(() => buildLayoutFile(layout), t("כל המסכים"))}
            />
            <EditRow icon="scan-outline" label={t("סריקת קוד QR")} onPress={() => setScanning(true)} last />
          </View>

          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() =>
              confirm(
                t("איפוס הכל"),
                t("להחזיר את כל המסכים והלשוניות למצב המקורי? מסכים שהוספת יימחקו."),
                t("איפוס"),
                onResetAll,
              )
            }
          >
            <Text style={[styles.resetText, { color: T.red }]}>{t("איפוס כל המסכים")}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
      </DragScrollContext.Provider>
      <QrShowModal visible={!!qr} text={qr?.text} title={qr?.title} onClose={() => setQr(null)} />
      <TemplatesGallery
        visible={gallery}
        onClose={() => setGallery(false)}
        onPick={pickTemplate}
        canAddBlocks={canAddBlocks}
        pageTitle={page?.title}
      />
      <QrScanModal visible={scanning} onScanned={onQrScanned} onClose={() => setScanning(false)} />
      {tour.show ? <EditorTour onClose={tour.close} /> : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  sheet: { flex: 1, backgroundColor: T.bg },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  title: { fontSize: 17, fontWeight: "800", color: T.text },
  done: { fontSize: 16, fontWeight: "700", color: T.accent },
  groupTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: T.textSecondary,
    textAlign: "right",
    marginTop: 16,
    marginBottom: 6,
  },
  hint: { fontSize: 12, color: T.textSecondary, textAlign: "right", marginBottom: 8 },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  rowLabel: { flexShrink: 1, fontSize: 15, color: T.text, textAlign: "right" },
  hiddenLabel: { color: T.textSecondary, textDecorationLine: "line-through" },
  arrows: { flexDirection: "row", gap: 4 },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.bg,
  },
  disabled: { opacity: 0.3 },
  chips: { flexDirection: "row-reverse", gap: 8, paddingBottom: 10 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.cardBg,
  },
  iconChip: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.cardBg,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 14, color: T.text },
  chipTextActive: { color: "#fff", fontWeight: "700" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: T.textSecondary, textAlign: "right" },
  input: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    color: T.text,
    backgroundColor: T.cardBg,
  },
  settings: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.border,
  },
  deleteBlock: { flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingVertical: 8 },
  palette: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 8,
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.border,
  },
  paletteItem: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: T.accentLight,
  },
  paletteText: { fontSize: 14, fontWeight: "600", color: T.accent },
  resetBtn: { marginTop: 16, alignItems: "center", paddingVertical: 12 },
  undoBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 4, minWidth: 40 },
  undoText: { fontSize: 15, fontWeight: "600", color: T.accent },
  versionRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  versionWhen: { fontSize: 14, fontWeight: "700", color: T.text, textAlign: "right" },
  versionText: { fontSize: 12, color: T.textSecondary, textAlign: "right" },
  versionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: T.accent },
  versionBtnText: { fontSize: 13, fontWeight: "700", color: T.accent },
  fileMessage: { fontSize: 14, fontWeight: "600", color: T.green || T.accent, textAlign: "right", marginTop: 4 },
  importCard: { padding: 14, gap: 8, marginTop: 8, borderColor: T.accent, borderWidth: 1 },
  importTitle: { fontSize: 16, fontWeight: "800", color: T.text, textAlign: "right" },
  importText: { fontSize: 14, color: T.text, textAlign: "right", lineHeight: 20 },
  importBtn: { backgroundColor: T.accent, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  importBtnDanger: { backgroundColor: T.red },
  importBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  importCancel: { alignItems: "center", paddingVertical: 6 },
  resetText: { fontSize: 15, fontWeight: "600", color: T.accent },
}));
