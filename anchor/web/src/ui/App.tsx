import { useEffect, useState } from "react";
import { loadBackend, type Backend, type SessionUser } from "../services";
import { AppContext } from "./context";
import DiaristApp from "./diarist/DiaristApp";
import FamilyApp from "./family/FamilyApp";
import { Icon } from "./icons";
import Login from "./Login";
import NotMember from "./NotMember";

// Restore display settings before first paint of the app.
try {
  document.documentElement.dataset.textSize = localStorage.getItem("anchor-text-size") || "normal";
  document.documentElement.dataset.contrast = localStorage.getItem("anchor-contrast") || "normal";
  document.documentElement.dataset.theme = localStorage.getItem("anchor-theme") || "linen";
  document.documentElement.lang = localStorage.getItem("anchor-lang") || "en";
} catch {
  /* storage blocked */
}

export default function App() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [warning, setWarning] = useState<string | undefined>();
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined); // undefined = still checking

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

  if (!backend || user === undefined) {
    return (
      <main className="centered" aria-busy="true">
        <span className="brand" style={{ fontSize: "1.6rem" }}>
          <Icon name="anchor" size={34} /> Anchor
        </span>
      </main>
    );
  }

  if (!user) return <Login backend={backend} warning={warning} />;

  return (
    <AppContext.Provider value={{ backend, user }}>
      {warning && (
        <p className="banner warn" style={{ borderRadius: 0 }}>
          {warning}
        </p>
      )}
      {user.role === "diarist" ? (
        <DiaristApp key={user.uid} />
      ) : user.role === "contributor" ? (
        <FamilyApp key={user.uid} />
      ) : (
        <NotMember />
      )}
    </AppContext.Provider>
  );
}
