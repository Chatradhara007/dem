// The diarist's app: Today / Diary / Save / Find / My day, plus Help, Call family, Settings.
import { useEffect, useState } from "react";
import {
  inQuietHours,
  nowMinutes,
  toMinutes,
  type DayItem,
} from "../../services/dayPlan";
import { formatTime12, todayInZone } from "../../services/time";
import { reminderLine } from "../../speech/recite";
import { speak, stopSpeaking } from "../../speech/webSpeech";
import { useApp } from "../context";
import DiagnosticsDrawer from "../DiagnosticsDrawer";
import { Icon, type IconName } from "../icons";
import Capture from "./Capture";
import Diary, { EntryPage } from "./Diary";
import Find from "./Find";
import Home from "./Home";
import { CallFamily, HelpMe, Settings } from "./More";
import MyDay, { iconFor, laterBy, useDay } from "./MyDay";
import { DiaristProvider, useDiarist, type Screen } from "./store";

export default function DiaristApp() {
  return (
    <DiaristProvider
      fallback={(err) => (
        <main className="centered">
          {err ? (
            <p className="error" role="alert">
              {err}
            </p>
          ) : (
            <p className="muted">Opening your diary…</p>
          )}
        </main>
      )}
    >
      <Shell />
    </DiaristProvider>
  );
}

const TITLES: Partial<Record<Screen["name"], string>> = {
  diary: "Diary",
  entry: "Diary",
  find: "Find a memory",
  day: "My day",
  help: "Help me",
  family: "Call family",
  settings: "Settings",
};

function Shell() {
  const { backend, user } = useApp();
  const { screen, go, captureOpen, openCapture } = useDiarist();
  const [diagOpen, setDiagOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Leaving a screen stops whatever it was reading.
  useEffect(() => () => stopSpeaking(), [screen]);

  const isHome = screen.name === "home";
  const back: Screen | null =
    screen.name === "entry"
      ? { name: "diary" }
      : isHome
        ? null
        : { name: "home" };

  const nav: { s: Screen; icon: IconName; label: string }[] = [
    { s: { name: "home" }, icon: "home", label: "Today" },
    { s: { name: "diary" }, icon: "diary", label: "Diary" },
    { s: { name: "find" }, icon: "search", label: "Find" },
    { s: { name: "day" }, icon: "calendar", label: "My day" },
  ];
  const sideNav: { s: Screen; icon: IconName; label: string }[] = [
    ...nav,
    { s: { name: "help" }, icon: "help", label: "Help me" },
    { s: { name: "family" }, icon: "phone", label: "Call family" },
  ];
  const current = (n: Screen["name"]) =>
    screen.name === n || (n === "diary" && screen.name === "entry");

  return (
    <div className="d-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="d-side" aria-label="Anchor">
        <span className="brand">
          <Icon name="anchor" size={30} /> Anchor
        </span>
        <button
          type="button"
          className="side-save"
          onClick={() => openCapture()}
        >
          <Icon name="plus" size={26} /> Save a memory
        </button>
        <nav aria-label="Main">
          {sideNav.map((n) => (
            <button
              key={n.label}
              type="button"
              aria-current={current(n.s.name) ? "page" : undefined}
              onClick={() => go(n.s)}
            >
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <span className="privacy-pill">
            <Icon name="lock" size={14} /> Your diary stays on this device
          </span>
          <button
            type="button"
            aria-current={screen.name === "settings" ? "page" : undefined}
            onClick={() => go({ name: "settings" })}
          >
            <Icon name="settings" /> Settings
          </button>
          <div className="me">
            <span className="avatar">{user.displayName[0]}</span>
            <span className="grow">
              {user.displayName}
              <small>{backend.mode === "live" ? "Live" : "Demo data"}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="d-app">
        <header className={`d-top ${scrolled ? "scrolled" : ""}`}>
          {back ? (
            <>
              <button
                type="button"
                className={`icon-btn ${screen.name === "entry" ? "" : "mobile-only"}`}
                aria-label="Back"
                onClick={() => go(back)}
              >
                <Icon name="back" />
              </button>
              <h1 className="title">{TITLES[screen.name]}</h1>
            </>
          ) : (
            <>
              <span className="brand mobile-only" style={{ flex: 1 }}>
                <Icon name="anchor" size={28} /> Anchor
              </span>
              <span className="desktop-only title" style={{ flex: 1 }} />
            </>
          )}
          {!online && <span className="badge badge-offline">Offline</span>}
          {backend.mode === "fixtures" && isHome && (
            <span className="badge badge-fixture">Demo data</span>
          )}
          <span
            className="privacy-pill mobile-only"
            title="Your diary never leaves this device"
          >
            <Icon name="lock" size={14} /> Private
          </span>
          <button
            type="button"
            className="icon-btn mobile-only"
            aria-label="Settings"
            onClick={() => go({ name: "settings" })}
          >
            <Icon name="settings" />
          </button>
        </header>

        <main
          id="main"
          className="d-main"
          key={screen.name === "entry" ? `entry-${screen.id}` : screen.name}
          tabIndex={-1}
        >
          {screen.name === "home" && <Home />}
          {screen.name === "diary" && <Diary />}
          {screen.name === "entry" && <EntryPage id={screen.id} />}
          {screen.name === "find" && <Find initial={screen.q} />}
          {screen.name === "day" && <MyDay />}
          {screen.name === "help" && <HelpMe />}
          {screen.name === "family" && <CallFamily />}
          {screen.name === "settings" && (
            <Settings onDiagnostics={() => setDiagOpen(true)} />
          )}
        </main>

        <nav className="d-nav" aria-label="Main (mobile)">
          {nav.slice(0, 2).map((n) => (
            <button
              key={n.label}
              type="button"
              aria-current={current(n.s.name) ? "page" : undefined}
              onClick={() => go(n.s)}
            >
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
          <span className="nav-save-wrap">
            <button
              type="button"
              className="nav-save"
              aria-label="Save a memory"
              onClick={() => openCapture()}
            >
              <Icon name="plus" size={30} />
            </button>
            Save
          </span>
          {nav.slice(2).map((n) => (
            <button
              key={n.label}
              type="button"
              aria-current={current(n.s.name) ? "page" : undefined}
              onClick={() => go(n.s)}
            >
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
        </nav>

        {captureOpen && <Capture />}
        <Reminders />
        <DiagnosticsDrawer open={diagOpen} onClose={() => setDiagOpen(false)} />
      </div>
    </div>
  );
}

/** While Anchor is open: at a check-in or plan time, show a gentle card and say it out loud. */
function Reminders() {
  const { user } = useApp();
  const { settings, pref, zone, openCapture, go } = useDiarist();
  const { items, states, mark, recap } = useDay();
  const [due, setDue] = useState<DayItem | null>(null);

  useEffect(() => {
    if (!settings.reminders) return;
    const check = () => {
      if (inQuietHours(pref, zone)) return;
      const now = nowMinutes(zone);
      const today = todayInZone(zone);
      for (const it of items) {
        const st = states[it.id];
        if (st?.status === "done") continue;
        const laterDue =
          st?.status === "later" && Date.parse(st.until) <= Date.now();
        const onTime =
          now >= toMinutes(it.time) && now <= toMinutes(it.time) + 1 && !st;
        if (!onTime && !laterDue) continue;
        const key = `anchor-fired-${user.uid}-${today}-${it.id}-${laterDue && st?.status === "later" ? st.until : "t"}`;
        try {
          if (sessionStorage.getItem(key)) continue;
          sessionStorage.setItem(key, "1");
        } catch {
          /* storage blocked: may repeat, acceptable */
        }
        setDue(it);
        speak(reminderLine(user.displayName, it), { id: "reminder" });
        break;
      }
    };
    check();
    const t = setInterval(check, 20_000);
    return () => clearInterval(t);
  }, [items, states, settings.reminders, pref, zone, user]);

  if (!due) return null;
  const close = () => {
    stopSpeaking();
    setDue(null);
  };
  return (
    <div className="reminder" role="alertdialog" aria-labelledby="rem-t">
      <div className="rt" id="rem-t">
        <span className="ic">
          <Icon name={iconFor(due)} />
        </span>
        <span>
          {due.kind === "checkin" ? "Time for a check-in" : due.title}
          <br />
          <span className="muted small">{formatTime12(due.time)}</span>
        </span>
      </div>
      {due.kind === "checkin" ? (
        <div className="action-bar" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              mark(due.id, { status: "done" });
              close();
              go({ name: "day" });
              setTimeout(() => speak(recap(), { id: "day-recap" }), 60); // after the screen change
            }}
          >
            Hear my day
          </button>
          <button
            type="button"
            onClick={() => {
              mark(due.id, { status: "done" });
              close();
              openCapture();
            }}
          >
            Save a memory
          </button>
        </div>
      ) : (
        <div className="action-bar" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              mark(due.id, laterBy(30));
              close();
            }}
          >
            <Icon name="clock" /> Later
          </button>
          <button
            type="button"
            onClick={() => {
              mark(due.id, { status: "done" });
              close();
            }}
          >
            <Icon name="check" /> Done
          </button>
        </div>
      )}
    </div>
  );
}
