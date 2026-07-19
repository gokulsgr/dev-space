import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useScan } from "../useScan";
import { useIsActive } from "../active";
import { ScanScreen } from "../components/ScanScreen";

export function NodeModulesScreen() {
  const [root, setRoot] = useState<string | null>(null);
  const [includeExtra, setIncludeExtra] = useState(false);

  // Refs so the scan closure always reads the latest values without
  // re-creating the controller on every keystroke.
  const rootRef = useRef<string | null>(root);
  const extraRef = useRef(includeExtra);
  rootRef.current = root;
  extraRef.current = includeExtra;

  const ctrl = useScan(
    useCallback(() => {
      if (!rootRef.current) return Promise.resolve([]);
      return api.scanNodeModules(rootRef.current, extraRef.current);
    }, []),
  );

  const pick = useCallback(async () => {
    const chosen = await api.pickFolder();
    if (chosen) {
      setRoot(chosen);
      rootRef.current = chosen;
      await ctrl.rescan();
    }
  }, [ctrl]);

  // ⌘O opens the folder picker — only while this tab is visible.
  const active = useIsActive();
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void pick();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick, active]);

  const toggleExtra = async (value: boolean) => {
    setIncludeExtra(value);
    extraRef.current = value;
    if (rootRef.current) await ctrl.rescan();
  };

  return (
    <ScanScreen
      ctrl={ctrl}
      title="node_modules & build artifacts"
      subtitle={root ? `Scanning ${root}` : "Pick a folder to recursively find reclaimable installs."}
      accessory={
        <>
          <label
            className="checkbox"
            title="Also find regenerable build outputs: .next, dist, build, target, .venv, __pycache__, .turbo"
          >
            <input
              type="checkbox"
              checked={includeExtra}
              onChange={(e) => void toggleExtra(e.target.checked)}
            />
            Also dist/build/.venv…
          </label>
          <button onClick={pick}>📁 Choose Folder</button>
        </>
      }
    />
  );
}
