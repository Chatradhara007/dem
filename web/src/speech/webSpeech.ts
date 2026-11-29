// Voice input that never leaves the device, plus read-aloud.
//
// Chrome's default SpeechRecognition sends audio to a server. We only offer the mic when
// on-device recognition is available (processLocally = true). Otherwise the UI shows typing only.

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;

function ctor(): SR | undefined {
  const w = globalThis as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export type LocalSpeechStatus = "available" | "downloadable" | "downloading" | "unavailable";

export async function localSpeechStatus(lang = "en-US"): Promise<LocalSpeechStatus> {
  const Rec = ctor();
  if (!Rec || typeof Rec.available !== "function") return "unavailable"; // can't guarantee local processing
  try {
    const s = await Rec.available({ langs: [lang], processLocally: true });
    return s === "available" || s === "downloadable" || s === "downloading" ? s : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Downloads the on-device language pack. Call from a click handler. */
export async function installLocalSpeech(lang = "en-US"): Promise<boolean> {
  const Rec = ctor();
  if (!Rec || typeof Rec.install !== "function") return false;
  try {
    return Boolean(await Rec.install({ langs: [lang], processLocally: true }));
  } catch {
    return false;
  }
}

export interface ListenHandle {
  stop(): void;
}

/** Starts on-device recognition. Throws if local processing isn't supported. */
export function listenLocally(opts: {
  lang?: string;
  /** Keep listening across pauses (voice notes). Default false (one question). */
  continuous?: boolean;
  onText: (text: string, isFinal: boolean) => void;
  onEnd: () => void;
  onError: (message: string) => void;
}): ListenHandle {
  const Rec = ctor();
  if (!Rec) throw new Error("Speech recognition is not supported in this browser.");
  const rec = new Rec();
  if (!("processLocally" in rec)) throw new Error("On-device speech recognition is not supported in this browser.");
  rec.processLocally = true; // never send audio to a server
  rec.lang = opts.lang ?? "en-US";
  rec.interimResults = true;
  rec.continuous = Boolean(opts.continuous);
  rec.maxAlternatives = 1;
  rec.onresult = (e: any) => {
    let text = "";
    let isFinal = false;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      if (e.results[i].isFinal) isFinal = true;
    }
    opts.onText(text.trim(), isFinal);
  };
  rec.onerror = (e: any) => {
    const map: Record<string, string> = {
      "not-allowed": "Microphone permission was denied. You can type instead.",
      "no-speech": "I didn't hear anything. Try again or type instead.",
      "language-not-supported": "This language isn't installed for on-device listening.",
      network: "On-device listening isn't ready. You can type instead.",
    };
    opts.onError(map[e.error] ?? `Listening stopped (${e.error}). You can type instead.`);
  };
  rec.onend = () => opts.onEnd();
  rec.start();
  return { stop: () => rec.stop() };
}

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

// ---------- read-aloud ----------
let rate = 0.9;
try {
  const saved = Number(localStorage.getItem("anchor-speech-rate"));
  if (saved >= 0.6 && saved <= 1.3) rate = saved;
} catch {
  /* storage blocked */
}
export function getSpeechRate() {
  return rate;
}
export function setSpeechRate(r: number) {
  rate = r;
  try {
    localStorage.setItem("anchor-speech-rate", String(r));
  } catch {
    /* storage blocked */
  }
}

const speakingListeners = new Set<(id: string | null) => void>();
let speakingId: string | null = null;
function setSpeaking(id: string | null) {
  speakingId = id;
  speakingListeners.forEach((l) => l(id));
}
/** Which piece of text is being read right now (the id passed to speak), or null. */
export function subscribeSpeaking(cb: (id: string | null) => void): () => void {
  speakingListeners.add(cb);
  cb(speakingId);
  return () => speakingListeners.delete(cb);
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith(lang.slice(0, 2)));
  // Prefer voices that run on this device; among them, a natural-sounding one if present.
  const local = voices.filter((v) => v.localService);
  return local.find((v) => /natural|enhanced|premium/i.test(v.name)) ?? local[0] ?? undefined;
}

/**
 * Calm read-aloud. Prefers a local (on-device) voice. Long text is split into sentences so
 * Chrome doesn't cut it off, with a short pause between them. Resolves when finished or stopped.
 */
export function speak(text: string, opts: { id?: string; lang?: string } = {}): Promise<void> {
  if (!canSpeak() || !text.trim()) return Promise.resolve();
  const lang = opts.lang ?? "en-US";
  const id = opts.id ?? "speech";
  window.speechSynthesis.cancel();
  const parts = text.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  const voice = pickVoice(lang);
  setSpeaking(id);
  return new Promise((resolve) => {
    let i = 0;
    const next = () => {
      if (speakingId !== id) return resolve();
      if (i >= parts.length) {
        setSpeaking(null);
        return resolve();
      }
      const u = new SpeechSynthesisUtterance(parts[i++]);
      u.lang = lang;
      u.rate = rate;
      if (voice) u.voice = voice;
      u.onend = () => setTimeout(next, 220);
      u.onerror = () => {
        if (speakingId === id) setSpeaking(null);
        resolve();
      };
      window.speechSynthesis.speak(u);
    };
    next();
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
  setSpeaking(null);
}

if (canSpeak()) {
  // Chrome loads voices asynchronously; touching the list early makes the first read-aloud use the right voice.
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => window.speechSynthesis.getVoices());
}
