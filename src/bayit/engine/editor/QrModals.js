/**
 * Showing screens or an app as QR codes, and scanning them with the camera.
 * Both work with no network: the whole file is inside the codes.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, View, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { CameraView, useCameraPermissions } from "expo-camera";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { qrMatrix, isLayoutQr } from "../qr.js";

const QUIET = 4; // white border, in modules, that scanners need
const PART_MS = 650; // how long each part of a many-part code stays on screen

function QrImage({ text, size }) {
  const path = useMemo(() => {
    const m = qrMatrix(text);
    let d = "";
    m.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
      }),
    );
    return { d, n: m.length + QUIET * 2 };
  }, [text]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${path.n} ${path.n}`} shapeRendering="crispEdges">
      <Rect x={0} y={0} width={path.n} height={path.n} fill="#fff" />
      <Path d={path.d} fill="#000" />
    </Svg>
  );
}

/**
 * Shows one code, or several (`texts`) one after another so a big app can
 * be scanned in parts. Tapping the code pauses and resumes; the arrows step.
 */
export function QrShowModal({ visible, text, texts, title, hint, onClose }) {
  const list = texts && texts.length ? texts : text ? [text] : [];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (visible) {
      setIndex(0);
      setPaused(false);
    }
  }, [visible, list.length, list[0]]);
  useEffect(() => {
    if (!visible || paused || list.length < 2) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % list.length), PART_MS);
    return () => clearInterval(timer);
  }, [visible, paused, list.length]);
  const step = (d) => {
    setPaused(true);
    setIndex((i) => (i + d + list.length) % list.length);
  };
  const many = list.length > 1;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>{title}</Text>
          {list.length ? (
            <TouchableOpacity activeOpacity={1} disabled={!many} onPress={() => setPaused((p) => !p)}>
              <QrImage text={list[Math.min(index, list.length - 1)]} size={300} />
            </TouchableOpacity>
          ) : null}
          {many ? (
            <View style={styles.partsRow}>
              <TouchableOpacity onPress={() => step(-1)} hitSlop={10} accessibilityLabel={t("הקוד הקודם")}>
                <Ionicons name="chevron-forward" size={24} color={T.accent} />
              </TouchableOpacity>
              <Text style={styles.parts}>
                {t("קוד {0} מתוך {1}", Math.min(index, list.length - 1) + 1, list.length)}
                {paused ? ` · ${t("עצור")}` : ""}
              </Text>
              <TouchableOpacity onPress={() => step(1)} hitSlop={10} accessibilityLabel={t("הקוד הבא")}>
                <Ionicons name="chevron-back" size={24} color={T.accent} />
              </TouchableOpacity>
            </View>
          ) : null}
          <Text style={styles.hint}>
            {hint || t("בטלפון השני: עריכת המסכים ← סריקת קוד QR, ומכוונים את המצלמה לקוד.")}
          </Text>
          <TouchableOpacity style={styles.btn} onPress={onClose}>
            <Text style={styles.btnText}>{t("סגירה")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Scans a code with the camera. By default it takes one screens code and
 * calls onScanned(text). With `accept` (data -> { wrong } | { got, count } |
 * { done, ... }) it keeps scanning parts until accept says done, then calls
 * onScanned with that answer. `hint` and `wrongHint` are the texts shown.
 */
export function QrScanModal({ visible, onScanned, onClose, accept, hint, wrongHint }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [wrongCode, setWrongCode] = useState(false);
  const [progress, setProgress] = useState(null); // { got, count }
  const done = useRef(false);
  const last = useRef(null);

  useEffect(() => {
    if (!visible) return;
    done.current = false;
    last.current = null;
    setWrongCode(false);
    setProgress(null);
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [visible, permission?.granted]);

  const onBarcode = ({ data }) => {
    if (done.current || data === last.current) return;
    last.current = data;
    if (accept) {
      let r;
      try {
        r = accept(data);
      } catch {
        r = { wrong: true };
      }
      if (r?.wrong) {
        setWrongCode(true);
        return;
      }
      setWrongCode(false);
      if (r?.done) {
        done.current = true;
        onScanned(r);
      } else if (r) setProgress({ got: r.got, count: r.count });
      return;
    }
    if (!isLayoutQr(data)) {
      setWrongCode(true);
      return;
    }
    done.current = true;
    onScanned(data);
  };

  let body;
  if (!permission) body = <ActivityIndicator color="#fff" />;
  else if (!permission.granted)
    body = (
      <View style={{ gap: 12, padding: 20 }}>
        <Text style={styles.scanText}>
          {t("כדי לסרוק צריך לאשר גישה למצלמה. אפשר לאשר בהגדרות הטלפון.")}
        </Text>
        {permission.canAskAgain ? (
          <TouchableOpacity style={styles.btn} onPress={requestPermission}>
            <Text style={styles.btnText}>{t("אישור גישה למצלמה")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  else
    body = (
      <>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={visible ? onBarcode : undefined}
        />
        <View style={styles.frame} pointerEvents="none" />
        <Text style={[styles.scanText, styles.scanHint]}>
          {wrongCode
            ? wrongHint || t("זה לא קוד של מסכים מהאפליקציה")
            : progress
              ? t("נסרקו {0} מתוך {1} קודים. ממשיכים לכוון את המצלמה.", progress.got, progress.count)
              : hint || t("מכוונים את המצלמה לקוד QR של מסכים")}
        </Text>
      </>
    );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.scanRoot}>
        {visible ? body : null}
        <TouchableOpacity style={styles.scanClose} onPress={onClose} accessibilityLabel={t("סגירה")}>
          <Text style={styles.btnText}>{t("ביטול")}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 20 },
  box: { backgroundColor: T.cardBg, borderRadius: 20, padding: 20, alignItems: "center", gap: 14, maxWidth: 380 },
  title: { fontSize: 17, fontWeight: "800", color: T.text, textAlign: "center" },
  partsRow: { flexDirection: "row", alignItems: "center", gap: 18 },
  parts: { fontSize: 14, fontWeight: "700", color: T.text, minWidth: 120, textAlign: "center" },
  hint: { fontSize: 13, color: T.textSecondary, textAlign: "center", lineHeight: 19 },
  btn: { backgroundColor: T.accent, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 28, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  scanRoot: { flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  scanText: { color: "#fff", fontSize: 15, textAlign: "center", lineHeight: 21 },
  scanHint: { position: "absolute", bottom: 140, left: 24, right: 24 },
  frame: { width: 240, height: 240, borderRadius: 20, borderWidth: 3, borderColor: "#fff" },
  scanClose: {
    position: "absolute",
    bottom: 60,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
}));
