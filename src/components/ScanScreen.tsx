import { useEffect, useState, type ReactNode } from "react";
import type { ScanController } from "../useScan";
import type { ScanSection } from "../types";
import { api, formatBytes } from "../api";
import { useIsActive } from "../active";
import { ConfirmDialog } from "./ConfirmDialog";

interface Props {
  ctrl: ScanController;
  title: string;
  subtitle: string;
  actionTitle?: string;
  /** When true the action is permanent (Trash Bins) — confirm copy changes. */
  permanent?: boolean;
  /** When true this tab reads TCC-protected folders (~/Library, ~/.Trash,
   *  ~/Downloads). Shows an "access is off" banner when FDA isn't granted, so
   *  empty results aren't mistaken for "nothing to clean". */
  needsFda?: boolean;
  /** Feature-specific header controls (e.g. a folder picker). */
  accessory?: ReactNode;
}

/** Generic feature screen: header, sectioned selectable list, sticky action bar. */
export function ScanScreen({ ctrl, title, subtitle, actionTitle = "Move to Trash", permanent = false, needsFda = false, accessory }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [fdaGranted, setFdaGranted] = useState(true);
  const active = useIsActive();
  const nonEmpty = ctrl.sections.filter((s) => s.items.length > 0);

  // Track Full Disk Access for tabs that need it (rechecks on window focus so
  // the banner clears right after the user grants it in System Settings).
  useEffect(() => {
    if (!needsFda || !active) return;
    const check = () => void api.fullDiskAccessGranted().then(setFdaGranted);
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [needsFda, active]);

  // No auto-scan: the user triggers scans with the Scan button. This also keeps
  // switching tabs cheap, since every tab stays mounted to preserve its state.

  // Keyboard shortcuts — bound only while THIS tab is visible (all tabs stay
  // mounted, so an unguarded listener would fire in every tab at once).
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const el = e.target as HTMLElement | null;
      const typing = el?.tagName === "INPUT" || el?.tagName === "TEXTAREA";

      // While the confirm dialog is open, ↵ confirms and Esc cancels.
      if (confirming) {
        if (e.key === "Escape") {
          e.preventDefault();
          setConfirming(false);
        } else if (e.key === "Enter") {
          e.preventDefault();
          setConfirming(false);
          void ctrl.applySelected();
        }
        return;
      }
      if (typing) return;

      const batchIds = ctrl.sections
        .filter((s) => s.selectable && s.allowsBatch)
        .flatMap((s) => s.items.map((i) => i.id));

      if (mod && e.key.toLowerCase() === "a") {
        // ⌘A — select all batch-safe items (or deselect if already all).
        e.preventDefault();
        const allSelected = batchIds.length > 0 && batchIds.every((id) => ctrl.selection.has(id));
        ctrl.setMany(batchIds, !allSelected);
      } else if (mod && e.key.toLowerCase() === "r") {
        // ⌘R — rescan (intercept the webview's reload).
        e.preventDefault();
        if (!ctrl.busy) void ctrl.rescan();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        // ⌘⌫ / Delete — move selection to Trash (opens the confirm gate).
        if (ctrl.selection.size > 0 && !ctrl.busy) {
          e.preventDefault();
          setConfirming(true);
        }
      } else if (e.key === "Escape" && ctrl.selection.size > 0) {
        // Esc — clear the current selection.
        e.preventDefault();
        ctrl.setMany([...ctrl.selection], false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, confirming, ctrl]);

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
        </div>
        <div className="header-controls">
          {accessory}
          <button
            className={ctrl.hasScanned ? "" : "primary"}
            onClick={() => ctrl.rescan()}
            disabled={ctrl.busy}
          >
            {ctrl.busy ? "Scanning…" : ctrl.hasScanned ? "↻ Rescan" : "Scan"}
          </button>
        </div>
      </header>

      <div className="screen-body">
        {needsFda && !fdaGranted && (
          <div className="fda-banner">
            <span>
              ⚠️ <strong>Full Disk Access is off.</strong> Some folders (like the
              Trash and parts of your Library) can't be read, so results here may be
              incomplete — an empty list doesn't necessarily mean there's nothing.
            </span>
            <button className="primary" onClick={() => api.openFullDiskAccessSettings()}>
              Grant Access
            </button>
          </div>
        )}
        {ctrl.busy && nonEmpty.length === 0 ? (
          <div className="centered muted">Scanning…</div>
        ) : !ctrl.hasScanned ? (
          <div className="centered muted">
            <div className="empty-emoji">🔍</div>
            <div>Ready when you are.</div>
            <button className="primary" onClick={() => ctrl.rescan()}>
              Scan now
            </button>
          </div>
        ) : nonEmpty.length === 0 ? (
          <div className="centered muted">
            <div className="empty-emoji">{needsFda && !fdaGranted ? "🔒" : "✓"}</div>
            {ctrl.status || "You're all clear here."}
          </div>
        ) : (
          nonEmpty.map((section) => (
            <Section key={section.id} section={section} ctrl={ctrl} />
          ))
        )}
      </div>

      {ctrl.hasSelectable && (
        <footer className="action-bar">
          <span className="muted small">
            {ctrl.status || (
              <span className="shortcut-hint">
                <kbd>⌘A</kbd> select all · <kbd>⌘⌫</kbd> trash · <kbd>⌘R</kbd> rescan
              </span>
            )}
          </span>
          <span className="spacer" />
          {ctrl.selection.size > 0 && (
            <>
              <span className="mono">
                {ctrl.selection.size} · {formatBytes(ctrl.selectedBytes)}
              </span>
              <button className="danger" disabled={ctrl.busy} onClick={() => setConfirming(true)}>
                {actionTitle}
              </button>
            </>
          )}
        </footer>
      )}

      {confirming && (
        <ConfirmDialog
          items={ctrl.selectedItems}
          actionTitle={actionTitle}
          permanent={permanent}
          onConfirm={() => {
            setConfirming(false);
            void ctrl.applySelected();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

function Section({ section, ctrl }: { section: ScanSection; ctrl: ScanController }) {
  const siblingIds = section.items.map((i) => i.id);

  const onRowClick = (id: string) => {
    if (!section.selectable) return;
    // No-batch (irreplaceable) sections: only one item selectable at a time.
    if (section.allowsBatch) ctrl.toggle(id);
    else ctrl.selectExclusive(id, siblingIds);
  };

  // "Select all" only makes sense for batch-safe, selectable sections — it is
  // intentionally absent from risky "one at a time" sections.
  const showSelectAll = section.selectable && section.allowsBatch && section.items.length > 1;
  const allSelected = showSelectAll && siblingIds.every((id) => ctrl.selection.has(id));

  return (
    <section className="scan-section">
      <div className="section-head">
        <span>
          {section.title}
          {section.selectable && !section.allowsBatch && (
            <span className="muted"> · one at a time</span>
          )}
        </span>
        <span className="head-right">
          {showSelectAll && (
            <button
              className="link-button"
              onClick={() => ctrl.setMany(siblingIds, !allSelected)}
            >
              {allSelected ? "Deselect all" : "Select all"}
            </button>
          )}
          <span className="mono muted">{formatBytes(sectionBytes(section))}</span>
        </span>
      </div>
      <div className="rows">
        {section.items.map((item) => {
          const selected = ctrl.selection.has(item.id);
          return (
            <div
              key={item.id}
              className={`row ${section.selectable ? "clickable" : ""} ${selected ? "selected" : ""}`}
              onClick={() => onRowClick(item.id)}
            >
              {section.selectable && <span className="check">{selected ? "☑" : "☐"}</span>}
              <div className="row-text">
                <div className="row-title">
                  {item.isRisky && <span className="risk-badge">⚠</span>}
                  {item.title}
                </div>
                <div className="row-subtitle ellipsis">{item.subtitle}</div>
              </div>
              <span className="mono muted row-size">{formatBytes(item.sizeBytes)}</span>
            </div>
          );
        })}
      </div>
      {section.footnote && <p className="section-note muted small">{section.footnote}</p>}
    </section>
  );
}

function sectionBytes(section: ScanSection): number {
  return section.items.reduce((sum, i) => sum + i.sizeBytes, 0);
}
