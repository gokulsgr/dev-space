import { useEffect, useState } from "react";
import { api } from "../api";

interface Props {
  onContinue: () => void;
}

/** First-run explainer. DevSpace works partially without Full Disk Access, but
 * scanning ~/Library (orphans) needs it. Soft gate — the user may proceed. */
export function FullDiskAccessGate({ onContinue }: Props) {
  const [granted, setGranted] = useState(false);

  const recheck = () => api.fullDiskAccessGranted().then(setGranted);

  useEffect(() => {
    recheck();
    const onFocus = () => recheck();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return (
    <div className="gate">
      <div className="gate-icon">{granted ? "🛡️" : "🔒"}</div>
      <h1>{granted ? "Full Disk Access granted" : "Grant Full Disk Access"}</h1>
      <p className="muted gate-text">
        DevSpace never uses <code>sudo</code> and always moves files to the Trash
        (recoverable). To scan Library folders and developer caches, macOS requires
        Full Disk Access for this app.
      </p>

      {!granted && (
        <ol className="gate-steps">
          <li>Click “Open Settings” below</li>
          <li>Enable DevSpace under Full Disk Access</li>
          <li>Return here — status rechecks automatically</li>
        </ol>
      )}

      <div className="gate-actions">
        {!granted && (
          <>
            <button className="primary" onClick={() => api.openFullDiskAccessSettings()}>
              Open Settings
            </button>
            <button onClick={recheck}>Recheck</button>
          </>
        )}
        <button className={granted ? "primary" : ""} onClick={onContinue}>
          {granted ? "Continue" : "Continue anyway"}
        </button>
      </div>
    </div>
  );
}
