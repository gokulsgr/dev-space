// Generic scan state used by every feature screen: runs an async scan, tracks
// selection, and applies the destructive action (trash) after confirmation.
// Mirrors the old Swift ScanStore.

import { useCallback, useMemo, useState } from "react";
import { api } from "./api";
import type { ScanItem, ScanSection, TrashTarget } from "./types";

export interface ScanController {
  sections: ScanSection[];
  selection: Set<string>;
  busy: boolean;
  /** False until the first scan is run — lets the UI show a "Scan" call to
   *  action instead of auto-scanning when a tab opens. */
  hasScanned: boolean;
  status: string;
  selectedItems: ScanItem[];
  selectedBytes: number;
  hasSelectable: boolean;
  rescan: () => Promise<void>;
  toggle: (id: string) => void;
  /** Select a single item within a group, clearing the group's other selections
   *  first. Used for no-batch (irreplaceable) sections so risky items can only
   *  ever be acted on one at a time. */
  selectExclusive: (id: string, siblingIds: string[]) => void;
  /** Bulk select/deselect a set of ids (per-section "Select all"). */
  setMany: (ids: string[], selected: boolean) => void;
  applySelected: () => Promise<void>;
}

/** Result of a custom apply action: which ids were removed + a status line. */
export interface ApplyResult {
  removedIds: string[];
  summary: string;
}

/** Override how the destructive action is performed (default: move to Trash). */
export type ApplyFn = (items: ScanItem[]) => Promise<ApplyResult>;

/** `scan` returns the sections; called on mount and on every rescan.
 *  `apply` overrides the destructive action (Trash Bins uses permanent empty). */
export function useScan(scan: () => Promise<ScanSection[]>, apply?: ApplyFn): ScanController {
  const [sections, setSections] = useState<ScanSection[]>([]);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [status, setStatus] = useState("");

  const allItems = useMemo(() => sections.flatMap((s) => s.items), [sections]);

  const selectedItems = useMemo(
    () => allItems.filter((i) => selection.has(i.id)),
    [allItems, selection],
  );

  const selectedBytes = useMemo(
    () => selectedItems.reduce((sum, i) => sum + i.sizeBytes, 0),
    [selectedItems],
  );

  const hasSelectable = useMemo(
    () => sections.some((s) => s.selectable && s.items.length > 0),
    [sections],
  );

  const rescan = useCallback(async () => {
    setBusy(true);
    setHasScanned(true);
    setStatus("Scanning…");
    setSelection(new Set());
    try {
      const result = await scan();
      setSections(result);
      const count = result.reduce((n, s) => n + s.items.length, 0);
      setStatus(count === 0 ? "Nothing found." : `${count} item(s) found.`);
    } catch (e) {
      setStatus(`Scan failed: ${String(e)}`);
      setSections([]);
    } finally {
      setBusy(false);
    }
  }, [scan]);

  const toggle = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const setMany = useCallback((ids: string[], selected: boolean) => {
    setSelection((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (selected ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);

  const selectExclusive = useCallback((id: string, siblingIds: string[]) => {
    setSelection((prev) => {
      const next = new Set(prev);
      const wasSelected = next.has(id);
      siblingIds.forEach((s) => next.delete(s)); // clear this group
      if (!wasSelected) next.add(id); // clicking a selected item deselects it
      return next;
    });
  }, []);

  const applySelected = useCallback(async () => {
    const items = selectedItems.filter((i) => i.path);
    if (items.length === 0) return;
    setBusy(true);
    setStatus("Working…");
    try {
      const result = apply
        ? await apply(items)
        : await defaultTrashApply(items);
      const removed = new Set(result.removedIds);

      setSections((prev) =>
        prev.map((s) => ({ ...s, items: s.items.filter((i) => !removed.has(i.id)) })),
      );
      setSelection((prev) => {
        const next = new Set(prev);
        removed.forEach((id) => next.delete(id));
        return next;
      });
      setStatus(result.summary);
    } catch (e) {
      setStatus(`Failed: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }, [selectedItems, apply]);

  return {
    sections,
    selection,
    busy,
    hasScanned,
    status,
    selectedItems,
    selectedBytes,
    hasSelectable,
    rescan,
    toggle,
    selectExclusive,
    setMany,
    applySelected,
  };
}

/** Default destructive action: move items to the macOS Trash. */
async function defaultTrashApply(items: ScanItem[]): Promise<ApplyResult> {
  const targets: TrashTarget[] = items.map((i) => ({ id: i.id, path: i.path! }));
  const outcomes = await api.trashItems(targets);
  const removedIds = outcomes.filter((o) => o.succeeded).map((o) => o.id);
  const failed = outcomes.filter((o) => !o.succeeded);
  const removed = new Set(removedIds);
  const freed = items.filter((i) => removed.has(i.id)).reduce((sum, i) => sum + i.sizeBytes, 0);
  let summary = `Moved ${removedIds.length} item(s) to Trash.`;
  if (failed.length) summary += ` ${failed.length} failed (${failed[0].error ?? "unknown"}).`;
  if (removedIds.length) summary += ` Freed ~${formatFreed(freed)}.`;
  return { removedIds, summary };
}

function formatFreed(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}
