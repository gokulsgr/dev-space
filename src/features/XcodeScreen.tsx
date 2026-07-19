import { useCallback, useState } from "react";
import { api } from "../api";
import { useScan } from "../useScan";
import { ScanScreen } from "../components/ScanScreen";

export function XcodeScreen() {
  const ctrl = useScan(useCallback(() => api.scanXcode(), []));
  const [deleting, setDeleting] = useState(false);

  const deleteUnavailable = async () => {
    setDeleting(true);
    try {
      await api.deleteUnavailableSimulators();
      await ctrl.rescan();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ScanScreen
      ctrl={ctrl}
      title="Xcode & Simulators"
      subtitle="DerivedData, DeviceSupport, and simulator storage — usually the biggest win."
      accessory={
        <button
          disabled={deleting || ctrl.busy}
          onClick={deleteUnavailable}
          title="Runs `xcrun simctl delete unavailable`"
        >
          Delete unavailable sims
        </button>
      }
    />
  );
}
