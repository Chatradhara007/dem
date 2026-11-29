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
import { getLang, t, useT } from "../../i18n";
import { itemName, sayTime } from "../../services/assistantIndic";
import { speak, stopSpeaking } from "../../speech/webSpeech";
import { useApp } from "../context";
import DiagnosticsDrawer from "../DiagnosticsDrawer";
import { Icon, type IconName } from "../icons";
import Capture from "./Capture";
import Diary, { EntryPage } from "./Diary";
import Find from "./Find";
import Home from "./Home";
import Talk from "./Talk";
import MyPeople from "./MyPeople";
import MyThings from "./MyThings";
import { HelpMe, Settings } from "./More";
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

const TITLE_KEYS: Partial<Record<Screen["name"], Parameters<typeof t>[0]>> = {
  talk: "talk",
  people: "myPeople",
  things: "myThings",
  day: "myDay",
  help: "helpMe",
  family: "myPeople",
  settings: "settings",
};
const EN_TITLES: Partial<Record<Screen["name"], string>> = { diary: "Diary", entry: "Diary", find: "Search notes" };

/**
 * Today Board layout: no sidebar. A top bar with a big Home button, and a bottom bar that is
 * always visible with labels (Day, People, Talk, Things, Help). Nothing is hidden off-screen.
 */
function Shell() {
  const { backend } = useApp();
  const { screen, go, captureOpen } = useDiarist();
  const tr = useT();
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
  const title = TITLE_KEYS[screen.name] ? tr(TITLE_KEYS[screen.name]!) : EN_TITLES[screen.name] ?? "";
  const bar: { s: Screen; icon: IconName; label: string }[] = [
    { s: { name: "day" }, icon: "calendar", label: tr("myDay") },
    { s: { name: "people" }, icon: "people", label: tr("people") },
    { s: { name: "things" }, icon: "glasses", label: tr("things") },
    { s: { name: "help" }, icon: "help", label: tr("help") },
  ];
  const current = (n: Screen["name"]) => screen.name === n;

  return (
    <div className="b-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className={`b-top ${scrolled ? "scrolled" : ""}`}>
        {isHome ? (
          <span className="brand">
            <Icon name="anchor" size={30} /> Anchor
          </span>
        ) : (
          <button type="button" className="home-btn" onClick={() => go({ name: screen.name === "entry" ? "diary" : "home" })}>
            <Icon name={screen.name === "entry" ? "back" : "home"} size={28} />
            {screen.name === "entry" ? tr("open") : tr("home")}
          </button>
        )}
        {!isHome && <h1 className="b-title">{title}</h1>}
        <span className="grow" />
        {!online && <span className="badge badge-offline">Offline</span>}
        {backend.mode === "fixtures" && isHome && <span className="badge badge-fixture">Demo</span>}
        <span className="privacy-pill" title="Your diary never leaves this device">
          <Icon name="lock" size={16} />
        </span>
        <button type="button" className="icon-btn big" aria-label={tr("settings")} onClick={() => go({ name: "settings" })}>
          <Icon name="settings" size={28} />
        </button>
      </header>

      <main id="main" className="b-main" key={JSON.stringify(screen)} tabIndex={-1}>
        {screen.name === "home" && <Home />}
        {screen.name === "talk" && <Talk ask={screen.ask} listen={screen.listen} />}
        {screen.name === "people" && <MyPeople />}
        {screen.name === "things" && <MyThings />}
        {screen.name === "diary" && <Diary />}
        {screen.name === "entry" && <EntryPage id={screen.id} />}
        {screen.name === "find" && <Find initial={screen.q} />}
        {screen.name === "day" && <MyDay />}
        {screen.name === "help" && <HelpMe />}
        {screen.name === "family" && <MyPeople />}
        {screen.name === "settings" && <Settings onDiagnostics={() => setDiagOpen(true)} />}
      </main>

      <nav className="b-bar" aria-label="Main">
        {bar.slice(0, 2).map((n) => (
          <button key={n.label} type="button" aria-current={current(n.s.name) ? "page" : undefined} onClick={() => go(n.s)}>
            <Icon name={n.icon} size={30} />
            {n.label}
          </button>
        ))}
        <button type="button" className="b-talk" aria-current={current("talk") ? "page" : undefined} onClick={() => go({ name: "talk", listen: true })}>
          <span className="b-talk-ic">
            <Icon name="mic" size={36} />
          </span>
          {tr("talk")}
        </button>
        {bar.slice(2).map((n) => (
          <button key={n.label} type="button" aria-current={current(n.s.name) ? "page" : undefined} onClick={() => go(n.s)}>
            <Icon name={n.icon} size={30} />
            {n.label}
          </button>
        ))}
      </nav>

      {captureOpen && <Capture />}
      <Reminders />
      <DiagnosticsDrawer open={diagOpen} onClose={() => setDiagOpen(false)} />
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
        // Appointments also get a heads-up 30 minutes before.
        const early = it.kind === "event" && !st && now >= toMinutes(it.time) - 30 && now <= toMinutes(it.time) - 29;
        if (!onTime && !laterDue && !early) continue;
        const key = `anchor-fired-${user.uid}-${today}-${it.id}-${early ? "pre" : laterDue && st?.status === "later" ? st.until : "t"}`;
        try {
          if (sessionStorage.getItem(key)) continue;
          sessionStorage.setItem(key, "1");
        } catch {
          /* storage blocked: may repeat, acceptable */
        }
        setDue(it);
        speak(
          reminderText(user.displayName, it, early),
          { id: "reminder" },
        );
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

function reminderText(name: string, it: DayItem, early: boolean): string {
  const l = getLang();
  if (l === "en") return early ? `${name}, in 30 minutes: ${it.title}, at ${formatTime12(it.time)}.` : reminderLine(name, it);
  const what = itemName(it, l);
  if (l === "hi") return early ? `${name}, 30 मिनट में: ${what}, ${sayTime(it.time, l)}।` : `${name}, ${sayTime(it.time, l)} — ${what} का समय है।`;
  return early ? `${name}, 30 నిమిషాల్లో: ${what}, ${sayTime(it.time, l)}.` : `${name}, ${sayTime(it.time, l)} — ${what} సమయం.`;
}
