import SettingsModal from "./SettingsModal.js";
import ShiftDetailsModal from "./ShiftDetailsModal.js";
import AddShiftModal from "./AddShiftModal.js";
import PayslipModal from "./PayslipModal.js";
import SandboxShiftSheet from "../sandbox/ShiftSheet.js";
import SandboxPayslipSheet from "../sandbox/PayslipSheet.js";
import SandboxSettingsSheet from "../sandbox/SettingsSheet.js";
import SandboxOnboardingScreen from "../sandbox/OnboardingScreen.js";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import { View } from "react-native";
import { darkTheme as T } from "../../../shared/theme.js";
import { getLanguage } from "../../../shared/i18n";
import { usesSandboxScreen } from "../sandbox/SandboxScreens.js";
import AboutModal from "./AboutModal.js";

export default function ModalManager({
  modals,
  setModals,
  config,
  fullConfig,
  shiftsByJob,
  backupPayload,
  monthlyShifts,
  displayDate,
  selectedDate,
  editingData,
  setEditingData,
  onSaveShift,
  onDuplicateShift,
  onRestore,
  onSaveConfig,
  onThemeChange,
}) {
  const closeSettings = () =>
    setModals((prev) => ({ ...prev, settings: false }));
  const closeAdd = () => {
    setModals((prev) => ({ ...prev, add: false }));
    setEditingData(null);
  };
  const closeQuickAdd = () =>
    setModals((prev) => ({ ...prev, quickAdd: false }));
  const closePayslip = () => setModals((prev) => ({ ...prev, payslip: false }));
  const closeAbout = () => setModals((prev) => ({ ...prev, about: false }));
  const closeOnboardingPreview = () => setModals((prev) => ({ ...prev, onboardingPreview: false }));

  return (
    <>
      {usesSandboxScreen(config, "shift") ? (
        <>
          <SandboxShiftSheet
            mode="details"
            visible={!!modals.add}
            date={selectedDate}
            existingData={editingData}
            onSave={onSaveShift}
            onDuplicate={onDuplicateShift}
            templates={config.shiftTemplates || []}
            presets={config.presets}
            config={config}
            onClose={closeAdd}
          />
          <SandboxShiftSheet
            mode="add"
            visible={!!modals.quickAdd}
            date={selectedDate}
            onSave={onSaveShift}
            templates={config.shiftTemplates || []}
            presets={config.presets || []}
            config={config}
            onClose={closeQuickAdd}
          />
        </>
      ) : (
        <>
        <ShiftDetailsModal
          visible={modals.add}
          date={selectedDate}
          existingData={editingData}
          onSave={onSaveShift}
          onDuplicate={onDuplicateShift}
          templates={config.shiftTemplates || []}
          config={config}
          onClose={closeAdd}
        />

        <AddShiftModal
          visible={modals.quickAdd}
          date={selectedDate}
          onSave={onSaveShift}
          templates={config.shiftTemplates || []}
          presets={config.presets || []}
          jobName={config.hasMultipleJobs ? config.jobName : null}
          config={config}
          onClose={closeQuickAdd}
        />
        </>
      )}

      {(() => {
        const Settings = usesSandboxScreen(config, "settings") ? SandboxSettingsSheet : SettingsModal;
        return (
          <Settings
            visible={!!modals.settings}
            // A section name when opened from a side menu shortcut.
            initialSection={typeof modals.settings === "string" ? modals.settings : null}
            fullConfig={fullConfig}
            shiftsByJob={shiftsByJob}
            backupPayload={backupPayload}
            displayDate={displayDate}
            onRestore={(data) => {
              onRestore(data);
              // The open settings still hold the old config: close them so a
              // later "save" cannot write it back over the restored data.
              closeSettings();
            }}
            onSave={onSaveConfig}
            onThemeChange={onThemeChange}
            onPreviewOnboarding={() => setModals((prev) => ({ ...prev, settings: false, onboardingPreview: true }))}
            onClose={closeSettings}
          />
        );
      })()}

      {usesSandboxScreen(config, "payslip") ? (
        <SandboxPayslipSheet
          visible={!!modals.payslip}
          onClose={closePayslip}
          shifts={monthlyShifts}
          config={config}
          displayDate={displayDate}
        />
      ) : (
        <PayslipModal
          visible={modals.payslip}
          onClose={closePayslip}
          shifts={monthlyShifts}
          config={config}
          displayDate={displayDate}
        />
      )}

      <AboutModal visible={!!modals.about} onClose={closeAbout} />

      {/* The sandbox first launch, opened from Settings to look at: nothing
          is saved, and the last button closes it. */}
      <SwipeSheet visible={!!modals.onboardingPreview} onClose={closeOnboardingPreview} backgroundColor={T.cardBg}>
        {({ dragHandlers }) => (
          <View style={{ flex: 1 }}>
            <View {...dragHandlers} style={{ alignItems: "center", paddingTop: 10, paddingBottom: 8 }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: T.textMuted }} />
            </View>
            {modals.onboardingPreview ? (
              <SandboxOnboardingScreen preview language={getLanguage()} onClose={closeOnboardingPreview} />
            ) : null}
          </View>
        )}
      </SwipeSheet>
    </>
  );
}
