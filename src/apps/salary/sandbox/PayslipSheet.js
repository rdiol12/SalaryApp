/**
 * The payslip simulation, running in the sandbox (plan phase 4). The main
 * app works out the numbers (payslipData.js) and keeps what only it can do:
 * the full payslip page, the PDF to share, the Excel file and PocketFlow.
 */
import React, { useEffect, useRef, useState } from "react";
import { Platform, View, TouchableOpacity, SafeAreaView, Alert } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { WebView } from "react-native-webview";
import Text from "../../../shared/i18n/Text";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import { darkTheme as T, getThemeName } from "../../../shared/theme.js";
import { t, getLanguage } from "../../../shared/i18n";
import { ReactAppBlock } from "../../../bayit/engine/blocks/reactApp.js";
import { payslipFigures, payslipHtml } from "../utils/payslip.js";
import { monthKeyOf, monthKeyLabel } from "../utils/bonuses.js";
import { exportMonthToExcel } from "../utils/exportUtils";
import { parseAmount, sendSalaryToPocketFlow } from "../utils/pocketflow.js";
import { SALARY_SCREENS } from "./screens.generated.js";
import { payslipScreenData } from "./payslipData.js";

const NO_ENGINE = { app: {}, data: {}, runAction() {} };

export default function SandboxPayslipSheet({ visible, onClose, shifts, config, displayDate }) {
  const [openKey, setOpenKey] = useState(0);
  const [webViewVisible, setWebViewVisible] = useState(false);
  const live = useRef({});
  live.current = { shifts, config, displayDate };

  useEffect(() => {
    if (visible) setOpenKey((k) => k + 1);
  }, [visible]);

  const html = () => {
    const { shifts: s, config: c, displayDate: d } = live.current;
    return payslipHtml(payslipFigures({ shifts: s, config: c, displayDate: d }), c);
  };
  const sharePdf = async () => {
    try {
      const { uri } = await Print.printToFileAsync({ html: html() });
      await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: t("שתף תלוש שכר") });
    } catch (e) {
      Alert.alert(t("שגיאה"), t("לא ניתן לשתף את ה-PDF"));
    }
  };
  const exportExcel = async () => {
    const { shifts: s, config: c, displayDate: d } = live.current;
    const date = d ? new Date(d) : new Date();
    const monthKey = monthKeyOf(date);
    try {
      const { stats } = payslipFigures({ shifts: s, config: c, displayDate: d });
      await exportMonthToExcel({ shifts: s, stats, monthKey, title: monthKeyLabel(monthKey), jobName: c.hasMultipleJobs ? c.jobName : null });
    } catch (e) {
      Alert.alert(t("שגיאה"), t("לא ניתן לייצא את הקובץ"));
    }
  };
  const sendPocket = async (text) => {
    const amount = parseAmount(text);
    if (!amount) return;
    const { shifts: s, config: c, displayDate: d } = live.current;
    const { stats } = payslipFigures({ shifts: s, config: c, displayDate: d });
    const opened = await sendSalaryToPocketFlow({ amount, monthKey: monthKeyOf(d ? new Date(d) : new Date()), hours: Number(stats.totalHours) || 0, jobName: c.hasMultipleJobs ? c.jobName : null });
    if (!opened) Alert.alert("PocketFlow", t("PocketFlow אינו מותקן במכשיר הזה."));
  };

  const onAction = (spec) => {
    switch (spec.action) {
      case "payslipClose":
        onClose?.();
        return true;
      case "payslipOpen":
        setWebViewVisible(true);
        return true;
      case "payslipShare":
        sharePdf();
        return true;
      case "payslipExcel":
        exportExcel();
        return true;
      case "payslipPocket":
        sendPocket(String(spec.args?.amount ?? ""));
        return true;
      default:
        return false;
    }
  };

  void getThemeName();
  void getLanguage();
  const screen = payslipScreenData({ visible, openKey, shifts: shifts || [], config: config || {}, displayDate, pocket: Platform.OS === "ios" });

  return (
    <>
      <View style={{ position: "absolute", width: 1, height: 1, left: 0, top: 0 }}>
        <ReactAppBlock code={SALARY_SCREENS.payslip} height={1} engine={NO_ENGINE} data={{ screen }} builtIn onAction={onAction} />
      </View>
      {/* The full payslip page */}
      <SwipeSheet visible={webViewVisible} onClose={() => setWebViewVisible(false)} backgroundColor={T.cardBg}>
        {({ dragHandlers }) => (
          <SafeAreaView style={{ flex: 1, backgroundColor: T.cardBg }}>
            <View
              style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: T.divider, backgroundColor: T.cardBg }}
              {...dragHandlers}
            >
              <TouchableOpacity onPress={() => setWebViewVisible(false)} activeOpacity={0.7}>
                <Text style={{ color: T.accent, fontSize: 15 }}>{t("סגור")}</Text>
              </TouchableOpacity>
              <Text style={{ color: T.text, fontSize: 16, fontWeight: "700" }}>{t("תלוש שכר")}</Text>
              <TouchableOpacity onPress={sharePdf} activeOpacity={0.7}>
                <Text style={{ color: T.accent, fontSize: 15, fontWeight: "600" }}>{t("שתף")}</Text>
              </TouchableOpacity>
            </View>
            {webViewVisible ? <WebView source={{ html: html() }} style={{ flex: 1 }} originWhitelist={["*"]} showsVerticalScrollIndicator={false} /> : null}
          </SafeAreaView>
        )}
      </SwipeSheet>
    </>
  );
}
