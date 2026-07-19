import { useCallback, useRef, useState } from "react";
import { api } from "../api";
import { useScan, type ApplyResult } from "../useScan";
import { ScanScreen } from "../components/ScanScreen";
import type { ScanItem } from "../types";

export function SystemJunkScreen() {
  const ctrl = useScan(useCallback(() => api.scanSystemJunk(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="System Junk"
      subtitle="Application caches, logs, and saved state under ~/Library. Safe to clear — apps rebuild them."
      needsFda
    />
  );
}

export function DownloadsScreen() {
  const ctrl = useScan(useCallback(() => api.scanDownloads(), []));
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Downloads"
      subtitle="Everything in ~/Downloads, largest first. Old installers are usually safe to remove."
      needsFda
    />
  );
}

const THRESHOLDS = [
  { label: "> 100 MB", bytes: 100_000_000 },
  { label: "> 500 MB", bytes: 500_000_000 },
  { label: "> 1 GB", bytes: 1_000_000_000 },
];

export function LargeFilesScreen() {
  const [root, setRoot] = useState<string | null>(null);
  const [minBytes, setMinBytes] = useState(THRESHOLDS[0].bytes);
  const rootRef = useRef<string | null>(root);
  const minRef = useRef(minBytes);
  rootRef.current = root;
  minRef.current = minBytes;

  const ctrl = useScan(
    useCallback(() => api.scanLargeFiles(rootRef.current, minRef.current), []),
  );

  const pick = async () => {
    const chosen = await api.pickFolder();
    if (chosen) {
      setRoot(chosen);
      rootRef.current = chosen;
      await ctrl.rescan();
    }
  };

  const changeThreshold = async (bytes: number) => {
    setMinBytes(bytes);
    minRef.current = bytes;
    await ctrl.rescan();
  };

  return (
    <ScanScreen
      ctrl={ctrl}
      title="Large & Old Files"
      subtitle={root ? `Scanning ${root}` : "Scanning your home folder. Pick another folder to narrow it."}
      needsFda
      accessory={
        <>
          <select
            value={minBytes}
            onChange={(e) => void changeThreshold(Number(e.target.value))}
          >
            {THRESHOLDS.map((t) => (
              <option key={t.bytes} value={t.bytes}>
                {t.label}
              </option>
            ))}
          </select>
          <button onClick={pick}>📁 Choose Folder</button>
        </>
      }
    />
  );
}

export function TrashBinsScreen() {
  // Custom apply: emptying the Trash is PERMANENT, not a move-to-Trash.
  const emptyApply = useCallback(async (items: ScanItem[]): Promise<ApplyResult> => {
    const paths = items.map((i) => i.path!).filter(Boolean);
    const outcomes = await api.emptyTrashBins(paths);
    const okPaths = new Set(outcomes.filter((o) => o.succeeded).map((o) => o.id));
    const removedIds = items.filter((i) => i.path && okPaths.has(i.path)).map((i) => i.id);
    const failed = outcomes.filter((o) => !o.succeeded).length;
    let summary = `Emptied ${removedIds.length} Trash location(s) permanently.`;
    if (failed) summary += ` ${failed} failed.`;
    return { removedIds, summary };
  }, []);

  const ctrl = useScan(useCallback(() => api.scanTrashBins(), []), emptyApply);
  return (
    <ScanScreen
      ctrl={ctrl}
      title="Trash Bins"
      subtitle="Empty the macOS Trash to reclaim space. Unlike other tabs, this is permanent."
      actionTitle="Empty Permanently"
      permanent
      needsFda
    />
  );
}
