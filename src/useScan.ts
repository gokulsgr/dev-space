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

/** `scan` returns the sections; called on mount and on every rescan. */
export function useScan(scan: () => Promise<ScanSection[]>): ScanController {
  const [sections, setSections] = useState<ScanSection[]>([]);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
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
    setStatus("Moving to Trash…");
    try {
      const targets: TrashTarget[] = items.map((i) => ({ id: i.id, path: i.path! }));
      const outcomes = await api.trashItems(targets);
      const removed = new Set(outcomes.filter((o) => o.succeeded).map((o) => o.id));
      const failed = outcomes.filter((o) => !o.succeeded);

      setSections((prev) =>
        prev.map((s) => ({ ...s, items: s.items.filter((i) => !removed.has(i.id)) })),
      );
      setSelection((prev) => {
        const next = new Set(prev);
        removed.forEach((id) => next.delete(id));
        return next;
      });

      const freed = items
        .filter((i) => removed.has(i.id))
        .reduce((sum, i) => sum + i.sizeBytes, 0);
      let msg = `Moved ${removed.size} item(s) to Trash.`;
      if (failed.length) msg += ` ${failed.length} failed (${failed[0].error ?? "unknown"}).`;
      setStatus(msg + (removed.size ? ` Freed ~${formatFreed(freed)}.` : ""));
    } catch (e) {
      setStatus(`Failed: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }, [selectedItems]);

  return {
    sections,
    selection,
    busy,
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

function formatFreed(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}
