import SettingsModal from "./SettingsModal.js";
import ShiftDetailsModal from "./ShiftDetailsModal.js";
import AddShiftModal from "./AddShiftModal.js";
import PayslipModal from "./PayslipModal.js";
import SandboxShiftSheet from "../sandbox/ShiftSheet.js";
import SandboxPayslipSheet from "../sandbox/PayslipSheet.js";
import SandboxSettingsSheet from "../sandbox/SettingsSheet.js";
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
    </>
  );
}
