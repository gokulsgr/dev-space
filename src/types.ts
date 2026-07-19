// Mirrors the serde types in src-tauri/src/models.rs (camelCase).

export interface ScanItem {
  id: string;
  title: string;
  subtitle: string;
  path: string | null;
  sizeBytes: number;
  isRisky: boolean;
}

export interface ScanSection {
  id: string;
  title: string;
  footnote: string | null;
  items: ScanItem[];
  allowsBatch: boolean;
  selectable: boolean;
}

export interface TrashOutcome {
  id: string;
  succeeded: boolean;
  error: string | null;
}

export interface TrashTarget {
  id: string;
  path: string;
}

export interface StorageCategory {
  id: string;
  label: string;
  sizeBytes: number;
  tab: string | null;
}

export interface StorageOverview {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  reclaimableBytes: number;
  categories: StorageCategory[];
}

export interface TreeNode {
  name: string;
  path: string;
  sizeBytes: number;
  isDir: boolean;
  children: TreeNode[];
}

export interface AppEntry {
  name: string;
  bundleId: string;
  path: string;
  sizeBytes: number;
}

export interface VolumeInfo {
  name: string;
  path: string;
}
