import { useCallback } from "react";
import { api } from "../api";
import { useScan } from "../useScan";
import { ScanScreen } from "../components/ScanScreen";

export function ToolchainsScreen() {
  const ctrl = useScan(useCallback(() => api.scanToolchains(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Installed Toolchains"
      subtitle="A read-only inventory of Homebrew, node, and other runtimes on this Mac."
    />
  );
}

export function NpmGlobalsScreen() {
  const ctrl = useScan(useCallback(() => api.scanNpmGlobals(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Global npm Packages"
      subtitle="Everything installed with `npm i -g`, grouped by the node version that owns it."
      actionTitle="Remove (to Trash)"
    />
  );
}

export function OrphansScreen() {
  const ctrl = useScan(useCallback(() => api.scanOrphans(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Orphans & Leftovers"
      subtitle="Folders from apps you removed, plus Homebrew and node leftovers."
      needsFda
    />
  );
}
