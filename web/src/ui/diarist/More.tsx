// Help me (calm orientation, read aloud), Call family, and Settings.
import { useEffect, useState } from "react";
import type { Member } from "@shared/contracts/types";
import { browserZone } from "../../services/time";
import { orientation, longDate, partOfDay } from "../../speech/recite";
import {
  canSpeak,
  getSpeechRate,
  installLocalSpeech,
  localSpeechStatus,
  setSpeechRate,
  speak,
  stopSpeaking,
  type LocalSpeechStatus,
} from "../../speech/webSpeech";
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
  const text = () =>
    orientation({
      name: user.displayName,
      zone,
      family: familyMemories.filter((m) => m.category === "person"),
      next,
      visits,
    });

  // Opening Help reads it out straight away (the tap that opened it allows audio).
  useEffect(() => {
    speak(text(), { id: "help" });
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const people = familyMemories.filter((m) => m.category === "person");
  return (
    <div className="split">
      <div className="stack">
        <section className="help-hero">
          <p className="big">You are safe, {user.displayName}.</p>
          <p>
            Today is {longDate(zone)}. It is {partOfDay(zone)}.
          </p>
          <SpeakButton id="help" text={text} label="Read this to me again" />
        </section>

        <button
          type="button"
          className="list-btn"
          onClick={() => go({ name: "family" })}
        >
          <span
            className="ic"
            style={{ background: "var(--ok-bg)", color: "var(--ok)" }}
          >
            <Icon name="phone" />
          </span>
          <span className="t">
            Call family
            <small>Talk to someone you know</small>
          </span>
          <Icon name="chevron" className="chev" />
        </button>
      </div>
      <div className="stack-sm">
        {people.length > 0 && (
          <>
            <div className="section-head" style={{ marginTop: 0 }}>
              <h2>Your family</h2>
            </div>
            {people.map((m) => (
              <div key={m.id} className="person-card">
                {m.photoUrl ? (
                  <img className="avatar lg" src={m.photoUrl} alt="" />
                ) : (
                  <span className="avatar lg">{m.authorName[0]}</span>
                )}
                <span className="pt">{m.value}</span>
              </div>
            ))}
          </>
        )}

        <button
          type="button"
          className="list-btn"
          onClick={() => go({ name: "find", q: "Where are my glasses?" })}
        >
          <span className="ic">
            <Icon name="search" />
          </span>
          <span className="t">
            Find my things
            <small>Glasses, keys, bag…</small>
          </span>
          <Icon name="chevron" className="chev" />
        </button>
        <button
          type="button"
          className="list-btn"
          onClick={() => go({ name: "day" })}
        >
          <span className="ic">
            <Icon name="calendar" />
          </span>
          <span className="t">
            What happens today
            <small>{next ? `Next: ${next.title}` : "See today’s plan"}</small>
          </span>
          <Icon name="chevron" className="chev" />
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

export function Settings({ onDiagnostics }: { onDiagnostics: () => void }) {
  const { backend, user } = useApp();
  const { settings, setSettings, diary, media, reload, toast, implementation } =
    useDiarist();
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
