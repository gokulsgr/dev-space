import { useEffect, useState } from "react";
import { FEATURES } from "./features/registry";
import { FullDiskAccessGate } from "./components/FullDiskAccessGate";
import { NavContext } from "./nav";
import { ActiveContext } from "./active";
import { applyTheme, loadTheme, type Theme } from "./theme";
import { api } from "./api";
import "./App.css";

const THEMES: { id: Theme; icon: string; label: string }[] = [
  { id: "system", icon: "🌓", label: "System" },
  { id: "light", icon: "☀️", label: "Light" },
  { id: "dark", icon: "🌙", label: "Dark" },
];

const GATE_KEY = "devspace.sawFdaGate";

export default function App() {
  const [sawGate, setSawGate] = useState(() => localStorage.getItem(GATE_KEY) === "1");
  const [activeId, setActiveId] = useState(FEATURES[0].id);
  const [theme, setTheme] = useState<Theme>(() => loadTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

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
              <span className="nav-label">{f.title}</span>
            </li>
          ))}
        </ul>
        <div className="theme-switch">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={theme === t.id ? "theme-btn on" : "theme-btn"}
              title={t.label}
              onClick={() => setTheme(t.id)}
            >
              {t.icon}
            </button>
          ))}
        </div>
        <button className="fda-link" onClick={() => api.openFullDiskAccessSettings()}>
          🔒 Full Disk Access…
        </button>
      </nav>
      <main className="detail">
        {/* All tabs stay mounted so their scan results & selection persist when
            you switch away and back. Only the active one is shown. */}
        {FEATURES.map((f) => (
          <ActiveContext.Provider key={f.id} value={f.id === activeId}>
            <div className="detail-inner" style={{ display: f.id === activeId ? "flex" : "none" }}>
              {f.render()}
            </div>
          </ActiveContext.Provider>
        ))}
      </main>
    </div>
    </NavContext.Provider>
  );
}
