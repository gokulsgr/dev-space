import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { api, formatBytes } from "../api";
import { squarify } from "./squarify";
import type { TreeNode } from "../types";

const THRESHOLDS = [
  { label: "Detail: 5 MB+", bytes: 5_000_000 },
  { label: "Detail: 20 MB+", bytes: 20_000_000 },
  { label: "Detail: 100 MB+", bytes: 100_000_000 },
];

/** DaisyDisk/GrandPerspective-style treemap: one scan, then drill-down + trash. */
export function DiskMapScreen() {
  const [root, setRoot] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [stack, setStack] = useState<TreeNode[]>([]); // path from root to current
  const [selected, setSelected] = useState<TreeNode | null>(null);
  const [hover, setHover] = useState<TreeNode | null>(null);
  const [minBytes, setMinBytes] = useState(THRESHOLDS[0].bytes);
  const [busy, setBusy] = useState(false);

  const rootRef = useRef<string | null>(root);
  const minRef = useRef(minBytes);
  rootRef.current = root;
  minRef.current = minBytes;

  const [hasScanned, setHasScanned] = useState(false);

  // `preservePath` keeps the current drill position after a delete by re-walking
  // the freshly-scanned tree along the same folder names. A plain scan (Scan
  // button, folder pick, threshold change) resets to the root.
  const runScan = useCallback(async (preservePath: string[] | null) => {
    setBusy(true);
    setHasScanned(true);
    setSelected(null);
    try {
      const t = await api.scanDiskMap(rootRef.current, minRef.current);
      setTree(t);
      if (!t) {
        setStack([]);
        return;
      }
      if (preservePath && preservePath.length > 1) {
        const restored: TreeNode[] = [t];
        let cur = t;
        for (let i = 1; i < preservePath.length; i++) {
          const next = cur.children.find((c) => c.isDir && c.name === preservePath[i]);
          if (!next) break;
          restored.push(next);
          cur = next;
        }
        setStack(restored);
      } else {
        setStack([t]);
      }
    } finally {
      setBusy(false);
    }
  }, []);

  const scan = useCallback(() => runScan(null), [runScan]);

  // No auto-scan — the user presses Scan (a full home scan can be slow).
  const current = stack[stack.length - 1] ?? tree;
  const canTrashCurrent = stack.length > 1 && !!current?.path;

  const pick = async () => {
    const chosen = await api.pickFolder();
    if (chosen) {
      setRoot(chosen);
      rootRef.current = chosen;
      await scan();
    }
  };

  const changeThreshold = async (bytes: number) => {
    setMinBytes(bytes);
    minRef.current = bytes;
    await scan();
  };

  const drillInto = (node: TreeNode) => {
    if (node.isDir && node.path) {
      setSelected(null);
      setStack((s) => [...s, node]);
    }
  };
  const jumpTo = (index: number) => {
    setSelected(null);
    setStack((s) => s.slice(0, index + 1));
  };

  const trashSelected = async () => {
    if (!selected?.path) return;
    await api.trashItems([{ id: selected.path, path: selected.path }]);
    await runScan(stack.map((n) => n.name)); // stay where we are
  };

  const trashCurrentFolder = async () => {
    if (!canTrashCurrent || !current?.path) return;
    await api.trashItems([{ id: current.path, path: current.path }]);
    await runScan(stack.slice(0, -1).map((n) => n.name)); // drop into parent
  };

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>Disk Map</h1>
          <p className="muted">
            {current ? `${current.name} — ${formatBytes(current.sizeBytes)}` : "Visualize what's using space."}
          </p>
        </div>
        <div className="header-controls">
          <select value={minBytes} onChange={(e) => void changeThreshold(Number(e.target.value))}>
            {THRESHOLDS.map((t) => (
              <option key={t.bytes} value={t.bytes}>
                {t.label}
              </option>
            ))}
          </select>
          <button onClick={pick}>📁 Folder</button>
          <button className={hasScanned ? "" : "primary"} onClick={() => void scan()} disabled={busy}>
            {busy ? "Scanning…" : hasScanned ? "↻ Rescan" : "Scan"}
          </button>
        </div>
      </header>

      {stack.length > 0 && (
        <div className="breadcrumb">
          {stack.map((node, i) => (
            <span key={node.path || i}>
              {i > 0 && <span className="crumb-sep">›</span>}
              <button className="link-button" onClick={() => jumpTo(i)}>
                {node.name}
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="screen-body diskmap-body">
        {busy ? (
          <div className="centered muted">Scanning… (a full home scan can take a moment)</div>
        ) : !hasScanned ? (
          <div className="centered muted">
            <div className="empty-emoji">🗺️</div>
            <div>Map your home folder (or pick another) to see what's using space.</div>
            <button className="primary" onClick={() => void scan()}>
              Scan disk
            </button>
          </div>
        ) : !current || current.children.length === 0 ? (
          <div className="centered muted">
            <div className="empty-emoji">🗺️</div>
            Nothing large enough to map here. Try a lower detail threshold or another folder.
          </div>
        ) : (
          <Treemap
            node={current}
            selected={selected}
            onHover={setHover}
            onSelect={setSelected}
            onDrill={drillInto}
          />
        )}
      </div>

      <footer className="action-bar">
        <span className="muted small ellipsis">
          {hover
            ? `${hover.name} — ${formatBytes(hover.sizeBytes)}${
                current && current.sizeBytes > 0
                  ? ` · ${((hover.sizeBytes / current.sizeBytes) * 100).toFixed(1)}%`
                  : ""
              }`
            : "Click a folder to open it · click a file to select it"}
        </span>
        <span className="spacer" />
        {selected?.path ? (
          <>
            <span className="mono ellipsis" style={{ maxWidth: 240 }}>
              {selected.name} · {formatBytes(selected.sizeBytes)}
            </span>
            <button onClick={() => api.revealInFinder(selected.path)}>Reveal</button>
            <button className="danger" onClick={() => void trashSelected()}>
              Move to Trash
            </button>
          </>
        ) : (
          canTrashCurrent && (
            <>
              <span className="mono ellipsis" style={{ maxWidth: 240 }}>
                📁 {current!.name} · {formatBytes(current!.sizeBytes)}
              </span>
              <button onClick={() => api.revealInFinder(current!.path)}>Reveal</button>
              <button className="danger" onClick={() => void trashCurrentFolder()}>
                Trash this folder
              </button>
            </>
          )
        )}
      </footer>
    </div>
  );
}

interface TreemapProps {
  node: TreeNode;
  selected: TreeNode | null;
  onHover: (n: TreeNode | null) => void;
  onSelect: (n: TreeNode) => void;
  onDrill: (n: TreeNode) => void;
}

function Treemap({ node, selected, onHover, onSelect, onDrill }: TreemapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const tiles =
    size.w > 0 && size.h > 0
      ? squarify(
          node.children.map((c) => ({ value: c.sizeBytes, item: c })),
          { x: 0, y: 0, w: size.w, h: size.h },
        )
      : [];

  return (
    <div className="treemap" ref={ref} onMouseLeave={() => onHover(null)}>
      {tiles.map((t) => {
        const n = t.item;
        const isSel = selected?.path === n.path && !!n.path;
        const labelled = t.w > 46 && t.h > 22;
        return (
          <div
            key={n.path || n.name}
            className={`tile ${n.isDir ? "dir" : "file"} ${isSel ? "sel" : ""} ${n.path ? "" : "agg"}`}
            style={{
              left: t.x,
              top: t.y,
              width: Math.max(0, t.w - 2),
              height: Math.max(0, t.h - 2),
              background: colorFor(n),
            }}
            title={`${n.name} — ${formatBytes(n.sizeBytes)}`}
            onMouseEnter={() => onHover(n)}
            onClick={(e) => {
              e.stopPropagation();
              // Single-click: open folders, select files.
              if (n.isDir && n.path) onDrill(n);
              else if (n.path) onSelect(n);
            }}
          >
            {labelled && (
              <div className="tile-label">
                <div className="tile-name ellipsis">
                  {n.isDir ? "📁 " : ""}
                  {n.name}
                </div>
                <div className="tile-size">{formatBytes(n.sizeBytes)}</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Stable per-name hue so the map looks consistent across rescans. */
function colorFor(n: TreeNode): string {
  if (!n.path) return "rgba(120,120,128,0.25)"; // aggregate "smaller items"
  let hash = 0;
  for (let i = 0; i < n.name.length; i++) hash = (hash * 31 + n.name.charCodeAt(i)) | 0;
  const hue = Math.abs(hash) % 360;
  return n.isDir ? `hsl(${hue} 55% 48%)` : `hsl(${hue} 35% 42%)`;
}
