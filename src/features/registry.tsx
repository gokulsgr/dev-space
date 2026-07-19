import type { ReactNode } from "react";
import { XcodeScreen } from "./XcodeScreen";
import { NodeModulesScreen } from "./NodeModulesScreen";
import { ToolchainsScreen, NpmGlobalsScreen, OrphansScreen } from "./SimpleScreens";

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
  { id: "xcode", title: "Xcode", icon: "🔨", render: () => <XcodeScreen /> },
  { id: "node", title: "node_modules", icon: "📦", render: () => <NodeModulesScreen /> },
  { id: "toolchains", title: "Toolchains", icon: "🧰", render: () => <ToolchainsScreen /> },
  { id: "npm", title: "npm Globals", icon: "🌐", render: () => <NpmGlobalsScreen /> },
  { id: "orphans", title: "Orphans", icon: "🧹", render: () => <OrphansScreen /> },
];
