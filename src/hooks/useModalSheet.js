import { useCallback, useEffect, useRef } from "react";

/**
 * Drives a @gorhom/bottom-sheet v5 BottomSheetModal from a `visible` prop.
 *
 * Only call dismiss() on a sheet that is actually presented. In v5,
 * dismiss() on a sheet that never opened (or already closed) leaves its
 * status at DISMISSING, and from then on the modal's portal refuses to
 * render, so every later present() shows nothing. That is why settings,
 * add shift and shift details stopped opening after the Expo 58 upgrade.
 *
 * Spread the result on the modal: <BottomSheetModal {...sheet} ...>.
 */
export default function useModalSheet(visible, onClose) {
  const ref = useRef(null);
  const presented = useRef(false);

  useEffect(() => {
    if (visible && !presented.current) {
      presented.current = true;
      ref.current?.present();
    } else if (!visible && presented.current) {
      presented.current = false;
      ref.current?.dismiss();
    }
  }, [visible]);

  const onDismiss = useCallback(() => {
    presented.current = false;
    onClose?.();
  }, [onClose]);

  return { ref, onDismiss };
}
