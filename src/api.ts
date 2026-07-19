// Thin typed wrappers over the Rust commands. Every backend call lives here so
// components never touch `invoke` directly.

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppEntry,
  ScanSection,
  StorageOverview,
  TreeNode,
  TrashOutcome,
  TrashTarget,
  VolumeInfo,
} from "./types";

export const api = {
  fullDiskAccessGranted: () => invoke<boolean>("full_disk_access_granted"),
  openFullDiskAccessSettings: () => invoke<void>("open_full_disk_access_settings"),

  scanXcode: () => invoke<ScanSection[]>("scan_xcode"),
  deleteUnavailableSimulators: () => invoke<string>("delete_unavailable_simulators"),

  scanNodeModules: (root: string, includeExtra: boolean) =>
    invoke<ScanSection[]>("scan_node_modules", { root, includeExtra }),

  scanToolchains: () => invoke<ScanSection[]>("scan_toolchains"),
  scanNpmGlobals: () => invoke<ScanSection[]>("scan_npm_globals"),
  scanOrphans: () => invoke<ScanSection[]>("scan_orphans"),

  storageOverview: () => invoke<StorageOverview>("storage_overview"),
  scanSystemJunk: () => invoke<ScanSection[]>("scan_system_junk"),
  scanDownloads: () => invoke<ScanSection[]>("scan_downloads"),
  scanLargeFiles: (root: string | null, minBytes: number) =>
    invoke<ScanSection[]>("scan_large_files", { root, minBytes }),
  scanTrashBins: () => invoke<ScanSection[]>("scan_trash_bins"),
  emptyTrashBins: (paths: string[]) => invoke<TrashOutcome[]>("empty_trash_bins", { paths }),

  scanDiskMap: (root: string | null, minBytes: number) =>
    invoke<TreeNode | null>("scan_disk_map", { root, minBytes }),
  revealInFinder: (path: string) => invoke<void>("reveal_in_finder", { path }),
  quickLook: (path: string) => invoke<void>("quick_look", { path }),
  listRoots: () => invoke<VolumeInfo[]>("list_roots"),

  listApps: () => invoke<AppEntry[]>("list_apps"),
  appFiles: (appPath: string, bundleId: string, name: string) =>
    invoke<ScanSection[]>("app_files", { appPath, bundleId, name }),
  scanAppsPrivacy: () => invoke<ScanSection[]>("scan_apps_privacy"),
  scanStartup: () => invoke<ScanSection[]>("scan_startup"),

  trashItems: (targets: TrashTarget[]) => invoke<TrashOutcome[]>("trash_items", { targets }),

  // Native folder picker for the node_modules feature.
  pickFolder: () =>
    open({ directory: true, multiple: false, title: "Choose a folder to scan" }) as Promise<
      string | null
    >,
};

/** Human-readable file size, Finder-style (1 KB = 1000 bytes). */
export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value >= 100 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
