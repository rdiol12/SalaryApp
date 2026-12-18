// CI-only probe: the plainest possible gorhom modal, to tell whether gorhom
// itself presents on this stack or only our sheets' settings break it.
import React, { useEffect, useRef } from "react";
import { Text } from "react-native";
import { BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import { SHEET_SMOKE, smokeLog } from "./sheetSmoke.js";

export default function SmokeProbeSheet() {
  const ref = useRef(null);
  useEffect(() => {
    if (!SHEET_SMOKE) return;
    const t = setTimeout(() => {
      smokeLog("probe present(), ref:", !!ref.current);
      ref.current?.present();
    }, 26000);
    return () => clearTimeout(t);
  }, []);
  if (!SHEET_SMOKE) return null;
  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={["40%"]}
      enableDynamicSizing={false}
      onChange={(i) => smokeLog("probe onChange", i)}
      onAnimate={(a, b) => smokeLog("probe onAnimate", a, b)}
    >
      <BottomSheetView style={{ height: 200, padding: 20 }}>
        <Text style={{ fontSize: 24 }}>PROBE SHEET</Text>
      </BottomSheetView>
    </BottomSheetModal>
  );
}
