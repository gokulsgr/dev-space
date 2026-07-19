import { useEffect, useState } from "react";
import { FEATURES } from "./features/registry";
import { FullDiskAccessGate } from "./components/FullDiskAccessGate";
import { NavContext } from "./nav";
import { api } from "./api";
import "./App.css";

const GATE_KEY = "devspace.sawFdaGate";

export default function App() {
  const [sawGate, setSawGate] = useState(() => localStorage.getItem(GATE_KEY) === "1");
  const [activeId, setActiveId] = useState(FEATURES[0].id);

  // ⌘1–⌘5 switch tabs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < FEATURES.length) {
          e.preventDefault();
          setActiveId(FEATURES[idx].id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!sawGate) {
    return (
      <FullDiskAccessGate
        onContinue={() => {
          localStorage.setItem(GATE_KEY, "1");
          setSawGate(true);
        }}
      />
    );
  }

  const active = FEATURES.find((f) => f.id === activeId) ?? FEATURES[0];

  return (
    <NavContext.Provider value={setActiveId}>
    <div className="app">
      <nav className="sidebar">
        <div className="brand">DevSpace</div>
        <ul>
          {FEATURES.map((f) => (
            <li
              key={f.id}
              className={f.id === activeId ? "active" : ""}
              onClick={() => setActiveId(f.id)}
            >
              <span className="nav-icon">{f.icon}</span>
              {f.title}
            </li>
          ))}
        </ul>
        <button className="fda-link" onClick={() => api.openFullDiskAccessSettings()}>
          🔒 Full Disk Access…
        </button>
      </nav>
      <main className="detail">
        {/* key remounts the screen per tab so each gets a fresh scan */}
        <div key={active.id} className="detail-inner">
          {active.render()}
        </div>
      </main>
    </div>
    </NavContext.Provider>
  );
}
