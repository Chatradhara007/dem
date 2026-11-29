// State shared by every diarist screen: the private diary, its photos/voice notes,
// navigation, settings and the little "Saved" toast.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CheckInPreference, DiaryEntry, Entity, Proposal, SharedMemory } from "@contracts";
import { openLocalDiary, type LocalDiary } from "../../services/localDiary";
import { openMedia, type MediaRecord, type MediaStore } from "../../services/media";
import { browserZone } from "../../services/time";
import { useApp } from "../context";
import { useCollection } from "../hooks";

export type Screen =
  | { name: "home" }
  | { name: "talk"; ask?: string; listen?: boolean }
  | { name: "people" }
  | { name: "things" }
  | { name: "diary" }
  | { name: "entry"; id: string }
  | { name: "find"; q?: string }
  | { name: "day" }
  | { name: "help" }
  | { name: "family" }
  | { name: "settings" };

export interface DiaristSettings {
  autoSpeak: boolean; // read answers aloud automatically
  reminders: boolean; // spoken check-ins and routine reminders while Anchor is open
}

interface Ctx {
  diary: LocalDiary;
  media: MediaStore;
  implementation: "role2" | "interim";
  entries: DiaryEntry[];
  entities: Entity[];
  mediaById: Map<string, MediaRecord>;
  reload: () => Promise<void>;
  zone: string;
  screen: Screen;
  go: (s: Screen) => void;
  captureOpen: boolean;
  openCapture: (mode?: "text" | "voice" | "photo") => void;
  captureMode: "text" | "voice" | "photo" | null;
  closeCapture: () => void;
  toast: (msg: string) => void;
  settings: DiaristSettings;
  setSettings: (s: Partial<DiaristSettings>) => void;
  pref: CheckInPreference | null;
  proposals: Proposal[];
  familyMemories: SharedMemory[];
  pendingMemories: SharedMemory[];
}

const DiaristCtx = createContext<Ctx | null>(null);

export function useDiarist(): Ctx {
  const c = useContext(DiaristCtx);
  if (!c) throw new Error("useDiarist outside DiaristProvider");
  return c;
}

function loadSettings(uid: string): DiaristSettings {
  try {
    return { autoSpeak: true, reminders: true, ...JSON.parse(localStorage.getItem(`anchor-settings-${uid}`) ?? "{}") };
  } catch {
    return { autoSpeak: true, reminders: true };
  }
}

export function DiaristProvider({ children, fallback }: { children: ReactNode; fallback: (err: string | null) => ReactNode }) {
  const { user, backend } = useApp();
  const [diary, setDiary] = useState<LocalDiary | null>(null);
  const [implementation, setImpl] = useState<"role2" | "interim">("interim");
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [entities, setEntities] = useState<Entity[]>([]);
  const [mediaById, setMediaById] = useState<Map<string, MediaRecord>>(new Map());
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [captureMode, setCaptureMode] = useState<"text" | "voice" | "photo" | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [settings, setSettingsState] = useState<DiaristSettings>(() => loadSettings(user.uid));
  const [pref, setPref] = useState<CheckInPreference | null>(null);
  const media = useMemo(() => openMedia(user.uid), [user.uid]);
  const zone = pref?.zone ?? browserZone();

  const proposals = useCollection<Proposal>("proposals") ?? [];
  const shared = useCollection<SharedMemory>("sharedMemories") ?? [];
  const mine = shared.filter((m) => m.recipientId === user.uid);
  const familyMemories = mine.filter((m) => m.approvalStatus === "approved");
  const pendingMemories = mine.filter((m) => m.approvalStatus === "proposed" || m.approvalStatus === "revised");

  useEffect(() => backend.live.watchPreference<CheckInPreference>(backend.circleId, user.uid, setPref), [backend, user.uid]);

  const reload = useCallback(async () => {
    if (!diary) return;
    const [es, ents, ms] = await Promise.all([diary.listEntries(), diary.listEntities(), media.all().catch(() => [])]);
    setEntries(es);
    setEntities(ents);
    setMediaById(new Map(ms.map((m) => [m.entryId, m])));
  }, [diary, media]);

  useEffect(() => {
    let alive = true;
    openLocalDiary(user.uid)
      .then(({ diary, implementation }) => {
        if (!alive) return;
        setDiary(diary);
        setImpl(implementation);
      })
      .catch((err) => setError(`This browser can't store private notes (${(err as Error).message}).`));
    return () => {
      alive = false;
    };
  }, [user.uid]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const go = useCallback((s: Screen) => {
    setScreen(s);
    window.scrollTo({ top: 0 });
  }, []);

  if (!diary) return <>{fallback(error)}</>;

  const value: Ctx = {
    diary,
    media,
    implementation,
    entries,
    entities,
    mediaById,
    reload,
    zone,
    screen,
    go,
    captureOpen,
    captureMode,
    openCapture: (mode) => {
      setCaptureMode(mode ?? null);
      setCaptureOpen(true);
    },
    closeCapture: () => setCaptureOpen(false),
    toast: setToastMsg,
    settings,
    setSettings: (s) => {
      const next = { ...settings, ...s };
      setSettingsState(next);
      try {
        localStorage.setItem(`anchor-settings-${user.uid}`, JSON.stringify(next));
      } catch {
        /* storage blocked */
      }
    },
    pref,
    proposals,
    familyMemories,
    pendingMemories,
  };

  return (
    <DiaristCtx.Provider value={value}>
      {children}
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </DiaristCtx.Provider>
  );
}

/** When something happened: the event time if known, else when it was written. */
export function whenOf(e: DiaryEntry): string {
  return e.eventTime ?? e.recordedAt;
}

export function dayKey(iso: string, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function dayLabel(iso: string, zone: string, now = new Date()): string {
  const key = dayKey(iso, zone);
  const today = dayKey(now.toISOString(), zone);
  const yest = dayKey(new Date(now.getTime() - 86400000).toISOString(), zone);
  const pretty = new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: zone });
  if (key === today) return `${pretty} (Today)`;
  if (key === yest) return `${pretty} (Yesterday)`;
  return pretty;
}
