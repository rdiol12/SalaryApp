/**
 * Safe wrapper around expo-quick-actions. The native module only exists in a
 * build made after it was added; in an older build (or web/tests) every call
 * here does nothing instead of crashing the app.
 */
let QA = null;
try {
  // eslint-disable-next-line global-require
  QA = require("expo-quick-actions");
} catch (e) {
  QA = null;
}

export const initialQuickAction = () => {
  try {
    return (QA && QA.initial) || null;
  } catch (e) {
    return null;
  }
};

export const setQuickActionItems = async (items) => {
  try {
    if (QA && QA.setItems) await QA.setItems(items);
  } catch (e) {
    // not supported on this device/build
  }
};

export const addQuickActionListener = (listener) => {
  try {
    if (QA && QA.addListener) return QA.addListener(listener);
  } catch (e) {
    // ignore
  }
  return { remove: () => {} };
};
