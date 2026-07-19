import { useCallback, useEffect, useRef, useState } from "react";
import { api, formatBytes } from "../api";
import { useScan } from "../useScan";
import { ScanScreen } from "../components/ScanScreen";
import type { AppEntry } from "../types";

/** Top level: list installed apps; drill into one to uninstall it + its files. */
export function UninstallerScreen() {
  const [apps, setApps] = useState<AppEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AppEntry | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setApps(await api.listApps());
    } finally {
      setBusy(false);
    }
  }, []);

  if (selected) {
    return (
      <AppDetail
        app={selected}
        onBack={() => setSelected(null)}
        onUninstalled={() => {
          setSelected(null);
          void load();
        }}
      />
    );
  }

  const filtered = (apps ?? []).filter((a) =>
    a.name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>Uninstaller</h1>
          <p className="muted">Remove an app and all the files it left behind.</p>
        </div>
        <div className="header-controls">
          {apps && (
            <input
              className="search"
              placeholder="Filter apps…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <button className={apps ? "" : "primary"} onClick={() => void load()} disabled={busy}>
            {busy ? "Scanning…" : apps ? "↻ Rescan" : "List apps"}
          </button>
        </div>
      </header>

      <div className="screen-body">
        {busy && !apps ? (
          <div className="centered muted">Finding installed apps…</div>
        ) : !apps ? (
          <div className="centered muted">
            <div className="empty-emoji">📦</div>
            <div>List your installed apps to uninstall one cleanly.</div>
            <button className="primary" onClick={() => void load()}>
              List apps
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="centered muted">No apps match “{query}”.</div>
        ) : (
          <div className="rows">
            {filtered.map((app) => (
              <div key={app.path} className="row clickable" onClick={() => setSelected(app)}>
                <div className="row-text">
                  <div className="row-title">{app.name}</div>
                  <div className="row-subtitle ellipsis">{app.bundleId || app.path}</div>
                </div>
                <span className="mono muted row-size">{formatBytes(app.sizeBytes)}</span>
                <span className="chev">›</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface DetailProps {
  app: AppEntry;
  onBack: () => void;
  onUninstalled: () => void;
}

function AppDetail({ app, onBack, onUninstalled }: DetailProps) {
  const ctrl = useScan(
    useCallback(() => api.appFiles(app.path, app.bundleId, app.name), [app]),
  );

  // The user explicitly picked this app, so scan its files immediately and
  // pre-select everything (the whole point is a clean, complete removal).
  const preselected = useRef(false);
  useEffect(() => {
    preselected.current = false;
    void ctrl.rescan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);

  useEffect(() => {
    if (!preselected.current && ctrl.hasScanned && !ctrl.busy && ctrl.sections.length > 0) {
      preselected.current = true;
      ctrl.setMany(ctrl.sections.flatMap((s) => s.items.map((i) => i.id)), true);
    }
  }, [ctrl]);

  // When everything is gone, bounce back to the list.
  useEffect(() => {
    if (ctrl.hasScanned && !ctrl.busy && ctrl.sections.every((s) => s.items.length === 0) && preselected.current) {
      onUninstalled();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctrl.sections, ctrl.busy, ctrl.hasScanned]);

  return (
    <ScanScreen
      ctrl={ctrl}
      title={`Uninstall ${app.name}`}
      subtitle={app.bundleId || app.path}
      actionTitle="Uninstall (to Trash)"
      needsFda
      accessory={<button onClick={onBack}>← All apps</button>}
    />
  );
}
