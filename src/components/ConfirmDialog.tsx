import type { ScanItem } from "../types";
import { formatBytes } from "../api";

interface Props {
  items: ScanItem[];
  actionTitle: string;
  /** When true, the action is permanent (Trash Bins) — copy changes to match. */
  permanent?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation gate shown before ANY destructive action. */
export function ConfirmDialog({ items, actionTitle, permanent = false, onConfirm, onCancel }: Props) {
  const total = items.reduce((sum, i) => sum + i.sizeBytes, 0);
  const hasRisky = items.some((i) => i.isRisky) || permanent;

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className={hasRisky ? "modal-title risky" : "modal-title"}>
          {hasRisky ? "⚠️ " : "🗑 "}
          Confirm — {items.length} item(s), {formatBytes(total)}
        </h2>

        {permanent ? (
          <p className="warn">
            This <strong>permanently</strong> empties the selected Trash location(s).
            The items cannot be recovered afterwards.
          </p>
        ) : (
          hasRisky && (
            <p className="warn">
              Some items are hard or impossible to regenerate (e.g. Xcode Archives,
              simulator state). Double-check before continuing.
            </p>
          )
        )}

        <div className="modal-list">
          {items.map((item) => (
            <div className="modal-row" key={item.id}>
              <span className="ellipsis">{item.title}</span>
              <span className="mono muted">{formatBytes(item.sizeBytes)}</span>
            </div>
          ))}
        </div>

        <p className="muted small">
          {permanent
            ? "This does not go to the Trash — it empties it. There is no undo."
            : "Items move to the macOS Trash and can be recovered. Nothing is permanently deleted."}
        </p>

        <div className="modal-actions">
          <button onClick={onCancel}>Cancel</button>
          <button className="danger" onClick={onConfirm}>
            {actionTitle}
          </button>
        </div>
      </div>
    </div>
  );
}
