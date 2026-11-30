// Help me (calm orientation, read aloud), Call family, and Settings.
import { useEffect, useState } from "react";
import type { Member } from "@contracts";
import { browserZone } from "../../services/time";
import { orientation, longDate, partOfDay } from "../../speech/recite";
import {
  canListenOnline,
  onlineSpeechAllowed,
  setOnlineSpeechAllowed,
  canSpeak,
  getSpeechRate,
  installLocalSpeech,
  localSpeechStatus,
  setSpeechRate,
  speak,
  stopSpeaking,
  type LocalSpeechStatus,
} from "../../speech/webSpeech";
import { LANGS, getLang, localeOf, setLang, useLang, useT, type Lang } from "../../i18n";
import { nanoExplain, nanoPrepare, nanoStatus, nanoTry, cloudUnderstandingAllowed, setCloudUnderstandingAllowed, understandingMode } from "../../services/understand";
import { runUnderstandingTest } from "../../services/understandTest";
import { itemName, sayTime } from "../../services/assistantIndic";
import { useApp } from "../context";
import { useCollection } from "../hooks";
import { Icon } from "../icons";
import { useDay } from "./MyDay";
import { SpeakButton, Switch } from "./parts";
import { useDiarist } from "./store";

function phoneKey(uid: string, contact: string) {
  return `anchor-phone-${uid}-${contact}`;
}
function getPhone(uid: string, contact: string): string {
  try {
    return localStorage.getItem(phoneKey(uid, contact)) ?? "";
  } catch {
    return "";
  }
}

function usePhotoFor() {
  const { familyMemories } = useDiarist();
  return (name: string) =>
    familyMemories.find(
      (m) => m.photoUrl && m.value.toLowerCase().includes(name.toLowerCase()),
    )?.photoUrl;
}

export function HelpMe() {
  const { user } = useApp();
  const { zone, familyMemories, go } = useDiarist();
  const { next, visits } = useDay();
  const lang = useLang();
  const tr = useT();
  const people = familyMemories.filter((m) => m.category === "person");
  const date = new Date().toLocaleDateString(localeOf(lang), { weekday: "long", day: "numeric", month: "long", timeZone: zone });
  const text = () => {
    if (lang === "en") return orientation({ name: user.displayName, zone, family: people, next, visits });
    const parts = [tr("youAreSafe", { name: user.displayName }), lang === "hi" ? `आज ${date} है।` : `ఈ రోజు ${date}.`];
    if (people[0]) parts.push(people[0].value);
    if (next) parts.push(lang === "hi" ? `अगला: ${itemName(next, lang)}, ${sayTime(next.time, lang)}।` : `తరువాత: ${itemName(next, lang)}, ${sayTime(next.time, lang)}.`);
    return parts.join(" ");
  };

  // Opening Help reads it out straight away (the tap that opened it allows audio).
  useEffect(() => {
    speak(text(), { id: "help" });
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="help-board">
      <section className="help-hero">
        <p className="big">{tr("youAreSafe", { name: user.displayName })}</p>
        <p>{date}</p>
        <SpeakButton id="help" text={text} label={tr("readAgain")} />
      </section>
      {people[0] && (
        <div className="person-card">
          {people[0].photoUrl ? <img className="avatar lg" src={people[0].photoUrl} alt="" /> : <span className="avatar lg">{people[0].authorName[0]}</span>}
          <span className="pt">{people[0].value}</span>
        </div>
      )}
      <div className="help-acts">
        <button type="button" className="pic-tile people" onClick={() => go({ name: "people" })}>
          <Icon name="phone" size={48} />
          {tr("call")}
        </button>
        <button type="button" className="pic-tile things" onClick={() => go({ name: "things" })}>
          <Icon name="glasses" size={48} />
          {tr("myThings")}
        </button>
        <button type="button" className="pic-tile day" onClick={() => go({ name: "day" })}>
          <Icon name="calendar" size={48} />
          {tr("myDay")}
        </button>
      </div>
    </div>
  );
}

export function CallFamily() {
  const { user } = useApp();
  const members = useCollection<Member>("members") ?? [];
  const photoFor = usePhotoFor();
  const others = members.filter((m) => m.uid !== user.uid);
  const [editing, setEditing] = useState<string | null>(null);
  const [num, setNum] = useState("");
  const [, bump] = useState(0);

  return (
    <>
      <p className="muted">
        Tap the green button to call. Phone numbers are kept only on this
        device.
      </p>
      {others.length === 0 && <p className="muted">No family members yet.</p>}
      <div className="people-grid">
        {others.map((m) => {
          const phone = getPhone(user.uid, m.uid);
          const photo = photoFor(m.displayName);
          return (
            <div key={m.uid} className="stack-sm">
              <div className="person-card">
                {photo ? (
                  <img className="avatar lg" src={photo} alt="" />
                ) : (
                  <span className="avatar lg">{m.displayName[0]}</span>
                )}
                <span className="pt">
                  <strong>{m.displayName}</strong>
                  <span className="muted">
                    {phone || "No number saved yet"}
                  </span>
                </span>
                {phone ? (
                  <a
                    className="btn call-btn"
                    href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                    aria-label={`Call ${m.displayName}`}
                  >
                    <Icon name="phone" />
                  </a>
                ) : null}
              </div>
              {editing === m.uid ? (
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    try {
                      localStorage.setItem(
                        phoneKey(user.uid, m.uid),
                        num.trim(),
                      );
                    } catch {
                      /* storage blocked */
                    }
                    setEditing(null);
                    bump((n) => n + 1);
                  }}
                >
                  <label className="grow">
                    <span className="sr-only">
                      Phone number for {m.displayName}
                    </span>
                    <input
                      type="tel"
                      value={num}
                      onChange={(e) => setNum(e.target.value)}
                      placeholder="+91 …"
                      autoFocus
                    />
                  </label>
                  <button type="submit">Save</button>
                </form>
              ) : (
                <button
                  type="button"
                  className="ghost small"
                  style={{ justifySelf: "start" }}
                  onClick={() => {
                    setNum(phone);
                    setEditing(m.uid);
                  }}
                >
                  {phone ? "Change number" : `Add ${m.displayName}’s number`}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

const THEMES = [
  { id: "linen", label: "Warm Linen", bg: "#f7f1e6", fg: "#a8482a" },
  { id: "garden", label: "Garden Calm", bg: "#eef2ec", fg: "#2f6b4f" },
  { id: "clear", label: "Clear Day", bg: "#ffffff", fg: "#0b5f66" },
  { id: "evening", label: "Evening Comfort", bg: "#1d1a17", fg: "#e3a548" },
  { id: "classic", label: "Classic Blue", bg: "#eef3fa", fg: "#1d5fd8" },
];

export function Settings({ onDiagnostics }: { onDiagnostics: () => void }) {
  const { backend, user } = useApp();
  const { settings, setSettings, diary, media, reload, toast, implementation, go, openCapture } = useDiarist();
  const [textSize, setTextSize] = useState(
    document.documentElement.dataset.textSize ?? "normal",
  );
  const [contrast, setContrast] = useState(
    document.documentElement.dataset.contrast ?? "normal",
  );
  const [rate, setRate] = useState(getSpeechRate());
  const [speech, setSpeech] = useState<LocalSpeechStatus | "checking">(
    "checking",
  );
  const [online, setOnline] = useState(onlineSpeechAllowed());
  const [cloudAi, setCloudAi] = useState(cloudUnderstandingAllowed());
  const [mode, setMode] = useState<"nano" | "cloud" | "device">("device");
  const [bench, setBench] = useState<string | null>(null);
  const [nano, setNano] = useState("checking…");
  const [nanoMsg, setNanoMsg] = useState<string | null>(null);
  useEffect(() => {
    void nanoStatus().then(setNano);
  }, []);
  useEffect(() => {
    void understandingMode(getLang()).then(setMode);
  }, []);
  const lang = useLang();
  const tr = useT();
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "linen");

  useEffect(() => {
    localSpeechStatus().then(setSpeech);
  }, []);

  function setA11y(key: "textSize" | "contrast", v: string) {
    document.documentElement.dataset[key] = v;
    try {
      localStorage.setItem(
        key === "textSize" ? "anchor-text-size" : "anchor-contrast",
        v,
      );
    } catch {
      /* storage blocked */
    }
    if (key === "textSize") setTextSize(v);
    else setContrast(v);
  }

  async function seedDemo() {
    await diary.seedDemo(browserZone());
    await seedExtras(diary, media);
    await reload();
    toast("Demo memories added.");
  }

  return (
    <div className="narrow stack">
      <section className="settings-group pick">
        <h2 className="pick-title">{tr("diary")}</h2>
        <div className="pick-row">
          <button type="button" onClick={() => go({ name: "diary" })}>
            <Icon name="diary" /> {tr("diary")}
          </button>
          <button type="button" onClick={() => go({ name: "find" })}>
            <Icon name="search" /> Search
          </button>
          <button type="button" onClick={() => openCapture()}>
            <Icon name="photo" /> Photo / note
          </button>
        </div>
      </section>
      <section className="settings-group pick">
        <h2 className="pick-title">{tr("language")}</h2>
        <div className="pick-row">
          {LANGS.map((l) => (
            <button key={l.id} type="button" aria-pressed={lang === l.id} onClick={() => setLang(l.id as Lang)}>
              {l.label}
            </button>
          ))}
        </div>
      </section>
      <section className="settings-group pick">
        <h2 className="pick-title">{tr("theme")}</h2>
        <div className="pick-row themes">
          {THEMES.map((th) => (
            <button
              key={th.id}
              type="button"
              aria-pressed={theme === th.id}
              onClick={() => {
                document.documentElement.dataset.theme = th.id;
                try {
                  localStorage.setItem("anchor-theme", th.id);
                } catch {
                  /* storage blocked */
                }
                setTheme(th.id);
              }}
            >
              <span className="swatch" style={{ background: th.bg, borderColor: th.fg }}>
                <span style={{ background: th.fg }} />
              </span>
              {th.label}
            </button>
          ))}
        </div>
      </section>
      <div className="settings-group">
        <div className="set-row">
          <span className="st">
            Larger text
            <small>Makes everything easier to read</small>
          </span>
          <Switch
            label="Larger text"
            checked={textSize === "large"}
            onChange={(v) => setA11y("textSize", v ? "large" : "normal")}
          />
        </div>
        <div className="set-row">
          <span className="st">High contrast</span>
          <Switch
            label="High contrast"
            checked={contrast === "high"}
            onChange={(v) => setA11y("contrast", v ? "high" : "normal")}
          />
        </div>
      </div>

      <div className="settings-group">
        <div className="set-row">
          <span className="st">
            Read answers aloud
            <small>Anchor speaks the answer when you ask a question</small>
          </span>
          <Switch
            label="Read answers aloud"
            checked={settings.autoSpeak}
            onChange={(v) => setSettings({ autoSpeak: v })}
          />
        </div>
        <div className="set-row">
          <span className="st">
            Spoken reminders
            <small>
              Check-ins and your plan, said out loud while Anchor is open. Quiet
              hours are respected.
            </small>
          </span>
          <Switch
            label="Spoken reminders"
            checked={settings.reminders}
            onChange={(v) => setSettings({ reminders: v })}
          />
        </div>
        {canSpeak() && (
          <div className="set-row">
            <label className="st" style={{ display: "grid" }}>
              Speaking speed
              <input
                type="range"
                min={0.6}
                max={1.2}
                step={0.05}
                value={rate}
                style={{ minHeight: 0, padding: 0, border: 0 }}
                onChange={(e) => {
                  setRate(Number(e.target.value));
                  setSpeechRate(Number(e.target.value));
                }}
              />
            </label>
            <button
              type="button"
              className="secondary small"
              onClick={() =>
                speak(`Hello ${user.displayName}. This is how I sound.`, {
                  id: "test",
                })
              }
            >
              Test
            </button>
          </div>
        )}
        <div className="set-row">
          <span className="st">
            Voice on this device
            <small>
              {speech === "available"
                ? "Ready. Your voice is understood on this computer."
                : speech === "checking"
                  ? "Checking…"
                  : speech === "unavailable"
                    ? "Not supported here. You can still record voice notes and type."
                    : "Needs a one-time download."}
            </small>
          </span>
          {(speech === "downloadable" || speech === "downloading") && (
            <button
              type="button"
              className="secondary small"
              onClick={async () => {
                setSpeech("downloading");
                await installLocalSpeech();
                setSpeech(await localSpeechStatus());
              }}
            >
              Download
            </button>
          )}
        </div>
      </div>

      {canListenOnline() && speech !== "available" && (
        <div className="settings-group">
          <div className="set-row">
            <span className="st">
              Online voice typing
              <small>Only if listening on this computer isn't ready. Chrome turns your voice into words online; the words are saved only here.</small>
            </span>
            <Switch
              label="Online voice typing"
              checked={online}
              onChange={(v) => {
                setOnline(v);
                setOnlineSpeechAllowed(v);
              }}
            />
          </div>
        </div>
      )}

      <div className="settings-group">
        <div className="set-row">
          <span className="st">
            Anchor's AI: {mode === "nano" ? "Gemini Nano on this computer" : mode === "cloud" ? "Gemini online" : "off — basic offline answers only"}
            <small>
              {mode === "nano"
                ? "Anchor thinks and answers privately on this computer."
                : mode === "cloud"
                  ? "Gemini Nano isn't ready here (or doesn't speak this language), so Gemini online is used."
                  : "No AI model is available. Turn on “Gemini online”, or get Gemini Nano ready in Chrome."}
            </small>
          </span>
        </div>
        <div className="set-row">
          <span className="st">
            Gemini Nano: {nano === "available" ? "ready" : nano === "no-api" ? "not offered by this Chrome" : nano}
            <small>{nanoMsg ?? nanoExplain(nano)}</small>
          </span>
          <span className="row">
            {(nano === "downloadable" || nano === "downloading") && (
              <button
                type="button"
                className="secondary small"
                onClick={() => {
                  setNanoMsg("Starting…");
                  void nanoPrepare((pct) => setNanoMsg(`Downloading Gemini Nano… ${pct}%`)).then((m) => {
                    setNanoMsg(m);
                    void nanoStatus().then(setNano);
                    void understandingMode(getLang()).then(setMode);
                  });
                }}
              >
                Get Gemini Nano
              </button>
            )}
            <button type="button" className="secondary small" onClick={() => { setNanoMsg("Asking Gemini Nano…"); void nanoTry().then(setNanoMsg); }}>
              Try it
            </button>
          </span>
        </div>
        <div className="set-row">
          <span className="st">
            Gemini online
            <small>Hybrid AI: Gemini Nano answers on this computer when it can. When it can't (Hindi, Telugu, not ready, or not sure), Gemini online answers through Firebase. It then sees what you said, the conversation, today's plan, your family's notes and your diary notes. Turn this off to keep everything on this computer.</small>
          </span>
          <Switch
            label="Gemini online"
            checked={cloudAi}
            onChange={(v) => {
              setCloudAi(v);
              setCloudUnderstandingAllowed(v);
              void understandingMode(getLang()).then(setMode);
            }}
          />
        </div>
        <div className="set-row">
          <span className="st">
            Test understanding
            <small>{bench ?? "Tries 100 everyday sentences and shows how many Anchor understood."}</small>
          </span>
          <button type="button" className="secondary small" onClick={() => { setBench("Testing…"); void runUnderstandingTest(getLang(), (s) => setBench(s)); }}>
            Run test
          </button>
        </div>
      </div>

      <div className="settings-group">
        <div className="set-row">
          <Icon name="lock" />
          <span className="st">
            Private by design
            <small>
              Your diary, photos and voice notes stay in this browser for this
              account.{" "}
              {implementation === "interim" ? "(interim local store)" : ""}
            </small>
          </span>
        </div>
        <div className="set-row">
          <span className="st">Demo memories</span>
          <button type="button" className="secondary small" onClick={seedDemo}>
            Load
          </button>
        </div>
        <div className="set-row">
          <span className="st">Delete all my private memories</span>
          <button
            type="button"
            className="ghost danger small"
            onClick={async () => {
              if (
                window.confirm(
                  "Delete every private memory, photo and voice note on this device for this account?",
                )
              ) {
                await diary.clearAll();
                await media.clear();
                // Also the plan, appointments, ticks and saved phone numbers kept for this account.
                try {
                  Object.keys(localStorage)
                    .filter((k) => k.startsWith("anchor-") && k.includes(user.uid))
                    .forEach((k) => localStorage.removeItem(k));
                } catch {
                  /* storage blocked */
                }
                await reload();
                toast("Deleted.");
              }
            }}
          >
            Delete
          </button>
        </div>
        <div className="set-row">
          <span className="st">
            Diagnostics
            <small>On-device AI status and the route of every AI call</small>
          </span>
          <button
            type="button"
            className="secondary small"
            onClick={onDiagnostics}
          >
            Open
          </button>
        </div>
        <div className="set-row">
          <span className="st">
            Signed in as {user.displayName}
            <small>
              {backend.mode === "live"
                ? "Live Firebase"
                : "Fixture data (no Firebase)"}
            </small>
          </span>
          <button
            type="button"
            className="ghost small"
            onClick={() => backend.auth.signOut()}
          >
            <Icon name="logout" size={20} /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/** Extra demo memories with a photo, so the timeline and Find look like real use. Fictional. */
async function seedExtras(
  diary: ReturnType<typeof useDiarist>["diary"],
  media: ReturnType<typeof useDiarist>["media"],
) {
  const existing = await diary.listEntries();
  if (existing.some((e) => e.originalText.startsWith("Tea with Anya"))) return;
  const zone = browserZone();
  const extras: { text: string; daysAgo: number; photo?: string }[] = [
    {
      text: "Tea with Anya. She told me about her garden in Pune.",
      daysAgo: 3,
      photo: "/photos/anya.svg",
    },
    {
      text: "A quiet morning at home. I read a book on the balcony.",
      daysAgo: 6,
      photo: "/photos/home.svg",
    },
  ];
  for (const x of extras) {
    const d = new Date();
    d.setDate(d.getDate() - x.daysAgo);
    d.setHours(16, 0, 0, 0);
    const { entry } = await diary.saveCapture({
      text: x.text,
      inputMode: "typed",
      location: "",
      when: "now",
      zone,
      at: d.toISOString(),
    });
    if (x.photo) {
      try {
        const blob = await (await fetch(x.photo)).blob();
        await media.put({ entryId: entry.id, photo: blob });
      } catch {
        /* demo photo missing: fine */
      }
    }
  }
}
