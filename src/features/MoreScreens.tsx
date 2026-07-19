import { useCallback } from "react";
import { api } from "../api";
import { useScan } from "../useScan";
import { ScanScreen } from "../components/ScanScreen";

export function AppsPrivacyScreen() {
  const ctrl = useScan(useCallback(() => api.scanAppsPrivacy(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Apps & Privacy"
      subtitle="Browser caches, Mail downloads, and Photos caches. Safe to clear — apps refill them."
      needsFda
    />
  );
}

export function StartupScreen() {
  const ctrl = useScan(useCallback(() => api.scanStartup(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Startup Items"
      subtitle="Programs that launch at login (your LaunchAgents). Move one to Trash to stop it."
      actionTitle="Remove (to Trash)"
      needsFda
    />
  );
}
