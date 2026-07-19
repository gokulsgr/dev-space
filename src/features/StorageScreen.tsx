import { useCallback, useEffect, useState } from "react";
import { api, formatBytes } from "../api";
import { useNavigate } from "../nav";
import { useIsActive } from "../active";
import type { StorageOverview } from "../types";

/** Whole-disk dashboard: capacity bar + reclaimable summary + category
 *  breakdown, each row jumping to the tab that can clean it. */
export function StorageScreen() {
  const [data, setData] = useState<StorageOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [fdaGranted, setFdaGranted] = useState(true);
  const navigate = useNavigate();
  const active = useIsActive();

  const load = useCallback(async () => {
    setBusy(true);
    setHasScanned(true);
    try {
      setData(await api.storageOverview());
    } finally {
      setBusy(false);
    }
  }, []);

  // No auto-load — the user presses Measure. Only track FDA while visible.
  useEffect(() => {
    if (!active) return;
    const check = () => void api.fullDiskAccessGranted().then(setFdaGranted);
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [active]);

  const usedPct = data && data.totalBytes > 0 ? (data.usedBytes / data.totalBytes) * 100 : 0;

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>Storage</h1>
          <p className="muted">Where your disk space is going, and what DevSpace can reclaim.</p>
        </div>
        <button className={hasScanned ? "" : "primary"} onClick={() => void load()} disabled={busy}>
          {busy ? "Measuring…" : hasScanned ? "↻ Rescan" : "Measure"}
        </button>
      </header>

      <div className="screen-body">
        {!fdaGranted && (
          <div className="fda-banner">
            <span>
              ⚠️ <strong>Full Disk Access is off.</strong> Trash and some cache sizes
              can't be measured, so the breakdown below undercounts.
            </span>
            <button className="primary" onClick={() => api.openFullDiskAccessSettings()}>
              Grant Access
            </button>
          </div>
        )}
        {busy ? (
          <div className="centered muted">Measuring disk…</div>
        ) : !hasScanned ? (
          <div className="centered muted">
            <div className="empty-emoji">💾</div>
            <div>See where your space is going.</div>
            <button className="primary" onClick={() => void load()}>
              Measure disk
            </button>
          </div>
        ) : !data ? (
          <div className="centered muted">No data.</div>
        ) : (
          <>
            <div className="capacity-card">
              <div className="capacity-row">
                <span className="big mono">{formatBytes(data.freeBytes)} free</span>
                <span className="muted">
                  {formatBytes(data.usedBytes)} used of {formatBytes(data.totalBytes)}
                </span>
              </div>
              <div className="capacity-bar">
                <div className="capacity-fill" style={{ width: `${usedPct}%` }} />
              </div>
              <div className="reclaimable">
                <span className="dot" /> DevSpace can reclaim about{" "}
                <strong>{formatBytes(data.reclaimableBytes)}</strong> across the tabs below.
              </div>
            </div>

            <div className="section-head">
              <span>Breakdown</span>
            </div>
            <div className="rows">
              {data.categories.map((c) => (
                <div
                  key={c.id}
                  className={`row ${c.tab ? "clickable" : ""}`}
                  onClick={() => c.tab && navigate(c.tab)}
                >
                  <div className="row-text">
                    <div className="row-title">{c.label}</div>
                    {c.tab && <div className="row-subtitle muted">Open the {c.tab} tab →</div>}
                  </div>
                  <span className="mono muted row-size">{formatBytes(c.sizeBytes)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
