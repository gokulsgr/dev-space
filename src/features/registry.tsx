import type { ReactNode } from "react";
import { StorageScreen } from "./StorageScreen";
import { DiskMapScreen } from "./DiskMapScreen";
import { XcodeScreen } from "./XcodeScreen";
import { NodeModulesScreen } from "./NodeModulesScreen";
import { ToolchainsScreen, NpmGlobalsScreen, OrphansScreen } from "./SimpleScreens";
import {
  SystemJunkScreen,
  DownloadsScreen,
  LargeFilesScreen,
  TrashBinsScreen,
} from "./StorageScreens";
import { UninstallerScreen } from "./UninstallerScreen";
import { AppsPrivacyScreen, StartupScreen } from "./MoreScreens";

export interface FeatureTab {
  id: string;
  title: string;
  icon: string;
  render: () => ReactNode;
}

/**
 * The tab registry. To add a feature:
 *   1. add a `scan_*` command in Rust (src-tauri/src/lib.rs + features/)
 *   2. add a wrapper in src/api.ts
 *   3. build a screen with useScan + ScanScreen
 *   4. append ONE entry here.
 * See ADDING-A-FEATURE.md.
 */
export const FEATURES: FeatureTab[] = [
  { id: "storage", title: "Storage", icon: "💾", render: () => <StorageScreen /> },
  { id: "diskmap", title: "Disk Map", icon: "🗺️", render: () => <DiskMapScreen /> },
  { id: "xcode", title: "Xcode", icon: "🔨", render: () => <XcodeScreen /> },
  { id: "node", title: "node_modules", icon: "📦", render: () => <NodeModulesScreen /> },
  { id: "junk", title: "System Junk", icon: "🧽", render: () => <SystemJunkScreen /> },
  { id: "privacy", title: "Apps & Privacy", icon: "🕵️", render: () => <AppsPrivacyScreen /> },
  { id: "large", title: "Large & Old Files", icon: "🗂️", render: () => <LargeFilesScreen /> },
  { id: "downloads", title: "Downloads", icon: "⬇️", render: () => <DownloadsScreen /> },
  { id: "uninstaller", title: "Uninstaller", icon: "📦", render: () => <UninstallerScreen /> },
  { id: "startup", title: "Startup Items", icon: "🚀", render: () => <StartupScreen /> },
  { id: "trash", title: "Trash Bins", icon: "🗑️", render: () => <TrashBinsScreen /> },
  { id: "toolchains", title: "Toolchains", icon: "🧰", render: () => <ToolchainsScreen /> },
  { id: "npm", title: "npm Globals", icon: "🌐", render: () => <NpmGlobalsScreen /> },
  { id: "orphans", title: "Orphans", icon: "🧹", render: () => <OrphansScreen /> },
];
