import { useEffect, useState } from "react";
import { loadBackend, type Backend, type SessionUser } from "../services";
import { AppContext } from "./context";
import CaregiverWorkspace from "./CaregiverWorkspace";
import DiagnosticsDrawer from "./DiagnosticsDrawer";
import FamilyImporter from "./FamilyImporter";
import LocalDiaryDemo from "./LocalDiaryDemo";
import Login from "./Login";

type Tab = "workspace" | "importer" | "diary";

function usePersisted<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      return (localStorage.getItem(key) as T) || initial;
    } catch {
      return initial;
    }
  });
  return [
    v,
    (next) => {
      setV(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        /* storage blocked */
      }
    },
  ];
}

export default function App() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [warning, setWarning] = useState<string | undefined>();
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined); // undefined = still checking
  const [tab, setTab] = useState<Tab>("workspace");
  const [diagOpen, setDiagOpen] = useState(false);
  const [textSize, setTextSize] = usePersisted<"normal" | "large">("anchor-text-size", "normal");
  const [contrast, setContrast] = usePersisted<"normal" | "high">("anchor-contrast", "normal");
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);

  useEffect(() => {
    loadBackend().then(({ backend, warning }) => {
      setBackend(backend);
      setWarning(warning);
    });
  }, []);

  useEffect(() => {
    if (!backend) return;
    return backend.auth.onChange(setUser);
  }, [backend]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
    document.documentElement.dataset.contrast = contrast;
  }, [textSize, contrast]);

  // Default tab per role: caregivers land on the workspace, the diarist on their private diary.
  useEffect(() => {
    if (user?.role === "diarist") setTab("diary");
    if (user?.role === "contributor") setTab("workspace");
  }, [user?.uid, user?.role]);

  if (!backend || user === undefined) {
    return (
      <main className="centered" aria-busy="true">
        <p>Loading Anchor…</p>
      </main>
    );
  }

  const a11yControls = (
    <div className="a11y-controls" role="group" aria-label="Display settings">
      <button type="button" className="ghost" aria-pressed={textSize === "large"} onClick={() => setTextSize(textSize === "large" ? "normal" : "large")}>
        {textSize === "large" ? "Normal text" : "Larger text"}
      </button>
      <button type="button" className="ghost" aria-pressed={contrast === "high"} onClick={() => setContrast(contrast === "high" ? "normal" : "high")}>
        {contrast === "high" ? "Normal contrast" : "High contrast"}
      </button>
    </div>
  );

  if (!user) {
    return (
      <>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="app-header">
          <span className="brand">Anchor</span>
          {a11yControls}
        </header>
        <main id="main">
          {warning && <p className="banner warn">{warning}</p>}
          <Login backend={backend} />
        </main>
      </>
    );
  }

  return (
    <AppContext.Provider value={{ backend, user }}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        <span className="brand">Anchor</span>
        <span className={`badge ${backend.mode === "live" ? "badge-live" : "badge-fixture"}`} title="Where shared data comes from">
          {backend.mode === "live" ? "Live Firebase" : "Fixture data"}
        </span>
        {!online && <span className="badge badge-offline">Offline</span>}
        <nav aria-label="Sections" className="tabs">
          <button type="button" aria-current={tab === "workspace" ? "page" : undefined} onClick={() => setTab("workspace")}>
            Caregiver workspace
          </button>
          <button type="button" aria-current={tab === "importer" ? "page" : undefined} onClick={() => setTab("importer")}>
            Family message
          </button>
          <button type="button" aria-current={tab === "diary" ? "page" : undefined} onClick={() => setTab("diary")}>
            Private diary
          </button>
        </nav>
        <div className="header-right">
          {a11yControls}
          <button type="button" className="ghost" aria-expanded={diagOpen} aria-controls="diagnostics" onClick={() => setDiagOpen(!diagOpen)}>
            Diagnostics
          </button>
          <span className="who">
            {user.displayName}
            {user.role ? ` · ${user.role === "diarist" ? "Diarist" : "Family contributor"}` : ""}
          </span>
          <button type="button" className="ghost" onClick={() => backend.auth.signOut()}>
            Sign out
          </button>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        {warning && <p className="banner warn">{warning}</p>}
        {user.role === null && (
          <p className="banner warn" role="alert">
            This account isn't a member of the demo family circle. Shared panels will be empty.
          </p>
        )}
        {tab === "workspace" && <CaregiverWorkspace />}
        {tab === "importer" && <FamilyImporter />}
        {tab === "diary" && <LocalDiaryDemo key={user.uid} />}
      </main>

      <DiagnosticsDrawer open={diagOpen} onClose={() => setDiagOpen(false)} />
    </AppContext.Provider>
  );
}
