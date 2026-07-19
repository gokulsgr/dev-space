import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, formatBytes } from "../api";
import { squarify } from "./squarify";
import { useIsActive } from "../active";
import type { TreeNode, VolumeInfo } from "../types";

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
  const [view, setView] = useState<"treemap" | "sunburst">("treemap");
  const [roots, setRoots] = useState<VolumeInfo[]>([]);
  const active = useIsActive();

  const rootRef = useRef<string | null>(root);
  const minRef = useRef(minBytes);
  rootRef.current = root;
  minRef.current = minBytes;

  const [hasScanned, setHasScanned] = useState(false);

  // Available roots (Home + mounted volumes) — cheap, load once when visible.
  useEffect(() => {
    if (active && roots.length === 0) void api.listRoots().then(setRoots);
  }, [active, roots.length]);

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

  const chooseRoot = async (path: string) => {
    setRoot(path);
    rootRef.current = path;
    await scan();
  };

  // Spacebar previews the selected item (or current folder) via Quick Look.
  const previewTarget = selected?.path ? selected : canTrashCurrent ? current : null;
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.tagName === "INPUT" || el?.tagName === "SELECT") return;
      if (e.key === " " && previewTarget?.path) {
        e.preventDefault();
        api.quickLook(previewTarget.path);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, previewTarget]);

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
          <div className="segmented">
            <button
              className={view === "treemap" ? "seg on" : "seg"}
              onClick={() => setView("treemap")}
            >
              ▦ Treemap
            </button>
            <button
              className={view === "sunburst" ? "seg on" : "seg"}
              onClick={() => setView("sunburst")}
            >
              ◍ Sunburst
            </button>
          </div>
          {roots.length > 1 && (
            <select
              value={root ?? ""}
              onChange={(e) => e.target.value && void chooseRoot(e.target.value)}
            >
              <option value="">Home</option>
              {roots
                .filter((r) => r.name !== "Home")
                .map((r) => (
                  <option key={r.path} value={r.path}>
                    {r.name}
                  </option>
                ))}
            </select>
          )}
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
        ) : view === "sunburst" ? (
          <Sunburst
            node={current}
            selected={selected}
            onHover={setHover}
            onSelect={setSelected}
            onDrill={drillInto}
          />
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
            : "Click a folder to open it · click a file to select · Space to preview"}
        </span>
        <span className="spacer" />
        {selected?.path ? (
          <>
            <span className="mono ellipsis" style={{ maxWidth: 220 }}>
              {selected.name} · {formatBytes(selected.sizeBytes)}
            </span>
            <button onClick={() => api.quickLook(selected.path)}>Preview</button>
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

// ---------------------------------------------------------------------------
// Sunburst (DaisyDisk-style concentric rings)

interface Seg {
  node: TreeNode;
  depth: number;
  a0: number;
  a1: number;
}

const MAX_RINGS = 4;
const MIN_ANGLE = 0.02; // radians — skip slivers too thin to see/click

function Sunburst({ node, selected, onHover, onSelect, onDrill }: TreemapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const size = Math.max(0, Math.min(box.w, box.h) - 16);
  const cx = size / 2;
  const cy = size / 2;
  const ring = size / 2 / (MAX_RINGS + 1);

  const segs: Seg[] = [];
  const layout = (n: TreeNode, depth: number, a0: number, a1: number) => {
    if (depth > MAX_RINGS) return;
    const total = n.children.reduce((s, c) => s + c.sizeBytes, 0) || 1;
    let a = a0;
    for (const c of n.children) {
      const span = ((a1 - a0) * c.sizeBytes) / total;
      const ca1 = a + span;
      if (span >= MIN_ANGLE) {
        segs.push({ node: c, depth, a0: a, a1: ca1 });
        if (c.isDir && c.children.length) layout(c, depth + 1, a, ca1);
      }
      a = ca1;
    }
  };
  if (size > 0) layout(node, 1, 0, Math.PI * 2);

  return (
    <div className="treemap sunburst-wrap" ref={ref} onMouseLeave={() => onHover(null)}>
      {size > 0 && (
        <svg width={size} height={size} style={{ display: "block", margin: "0 auto" }}>
          {segs.map((s) => {
            const n = s.node;
            const isSel = selected?.path === n.path && !!n.path;
            return (
              <path
                key={(n.path || n.name) + s.depth + s.a0}
                d={arc(cx, cy, ring * s.depth, ring * (s.depth + 1), s.a0, s.a1)}
                fill={colorFor(n)}
                stroke={isSel ? "#fff" : "rgba(0,0,0,0.3)"}
                strokeWidth={isSel ? 2 : 0.5}
                className="sun-seg"
                onMouseEnter={() => onHover(n)}
                onClick={() => {
                  if (n.isDir && n.path) onDrill(n);
                  else if (n.path) onSelect(n);
                }}
              >
                <title>{`${n.name} — ${formatBytes(n.sizeBytes)}`}</title>
              </path>
            );
          })}
          <circle cx={cx} cy={cy} r={ring * 0.92} fill="var(--panel-solid)" stroke="var(--border)" />
          <text x={cx} y={cy - 4} textAnchor="middle" className="sun-center-name">
            {node.name}
          </text>
          <text x={cx} y={cy + 12} textAnchor="middle" className="sun-center-size">
            {formatBytes(node.sizeBytes)}
          </text>
        </svg>
      )}
    </div>
  );
}

/** SVG arc path for a ring segment. Angles start at 12 o'clock, clockwise. */
function arc(cx: number, cy: number, rIn: number, rOut: number, a0: number, a1: number): string {
  const pt = (r: number, a: number) => [cx + r * Math.cos(a - Math.PI / 2), cy + r * Math.sin(a - Math.PI / 2)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pt(rOut, a0);
  const [x1, y1] = pt(rOut, a1);
  const [x2, y2] = pt(rIn, a1);
  const [x3, y3] = pt(rIn, a0);
  return `M${x0},${y0} A${rOut},${rOut} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${rIn},${rIn} 0 ${large} 0 ${x3},${y3} Z`;
}
