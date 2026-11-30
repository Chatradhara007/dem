// Voice input that never leaves the device, plus read-aloud.
//
// Chrome's default SpeechRecognition sends audio to a server. By default we only listen with
// on-device recognition (processLocally = true). Online voice typing is an explicit opt-in.

import { getLang, speechLang } from "../i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;

function ctor(): SR | undefined {
  const w = globalThis as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export type LocalSpeechStatus = "available" | "downloadable" | "downloading" | "unavailable";

export async function localSpeechStatus(lang = speechLang()): Promise<LocalSpeechStatus> {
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
export async function installLocalSpeech(lang = speechLang()): Promise<boolean> {
  const Rec = ctor();
  if (!Rec || typeof Rec.install !== "function") return false;
  try {
    // Chrome can take minutes (or never finish) for the pack; don't hang the UI on it.
    const done = Rec.install({ langs: [lang], processLocally: true }).then(Boolean).catch(() => false);
    return await Promise.race([done, new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]);
  } catch {
    return false;
  }
}

/**
 * Makes on-device listening ready, downloading the language pack the first time (call from a tap).
 * Returns true when Chrome can listen without sending audio anywhere.
 */
export async function ensureLocalSpeech(lang = speechLang(), onStatus?: (s: LocalSpeechStatus) => void): Promise<boolean> {
  let s = await localSpeechStatus(lang);
  onStatus?.(s);
  if (s === "available") return true;
  if (s === "unavailable") return false;
  onStatus?.("downloading");
  await installLocalSpeech(lang);
  for (let i = 0; i < 4; i++) {
    s = await localSpeechStatus(lang);
    if (s === "available") break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  onStatus?.(s);
  return s === "available";
}

// ---------- opt-in online voice typing ----------
// Only used if the person explicitly allows it (Settings or the prompt in Talk) because
// on-device listening isn't available. The audio is transcribed by Chrome's speech service;
// the words are still saved only on this device.
const ONLINE_KEY = "anchor-online-speech";
export function onlineSpeechAllowed(): boolean {
  try {
    return localStorage.getItem(ONLINE_KEY) === "1";
  } catch {
    return false;
  }
}
export function setOnlineSpeechAllowed(v: boolean) {
  try {
    localStorage.setItem(ONLINE_KEY, v ? "1" : "0");
  } catch {
    /* storage blocked */
  }
}
export function canListenOnline(): boolean {
  return Boolean(ctor());
}

export interface ListenHandle {
  stop(): void;
}

/** Starts on-device recognition. Throws if local processing isn't supported. */
export function listenLocally(opts: {
  lang?: string;
  /** Keep listening across pauses (voice notes). Default false (one question). */
  continuous?: boolean;
  /** true = Chrome's online recognition (only after the person opted in). */
  online?: boolean;
  onText: (text: string, isFinal: boolean) => void;
  onEnd: () => void;
  onError: (message: string) => void;
}): ListenHandle {
  const Rec = ctor();
  if (!Rec) throw new Error("Speech recognition is not supported in this browser.");
  const rec = new Rec();
  if (!opts.online) {
    if (!("processLocally" in rec)) throw new Error("On-device speech recognition is not supported in this browser.");
    rec.processLocally = true; // never send audio to a server
  }
  rec.lang = opts.lang ?? speechLang();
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

/** Is there any voice on this computer that can speak this language? */
export function hasVoiceFor(lang = speechLang()): boolean {
  return Boolean(pickVoice(lang));
}

/**
 * On-device voices only: an answer read out by an online voice would send diary words to a server.
 * Online voices are used only if the person turned on online voice typing (same opt-in).
 */
function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (!canSpeak()) return undefined;
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang.slice(0, 2).toLowerCase()));
  const local = voices.filter((v) => v.localService);
  const pick = local.find((v) => /natural|enhanced|premium/i.test(v.name)) ?? local[0];
  if (pick) return pick;
  return onlineSpeechAllowed() ? voices[0] : undefined;
}

/**
 * Calm read-aloud. Prefers a local (on-device) voice. Long text is split into sentences so
 * Chrome doesn't cut it off, with a short pause between them. Resolves when finished or stopped.
 */
let finishCurrent: (() => void) | null = null;

export function speak(text: string, opts: { id?: string; lang?: string } = {}): Promise<void> {
  if (!canSpeak() || !text.trim()) return Promise.resolve();
  const lang = opts.lang ?? speechLang(getLang());
  const id = opts.id ?? "speech";
  finishCurrent?.(); // a new message replaces the old one; let its caller continue
  window.speechSynthesis.cancel();
  const parts = text.match(/[^.!?।]+[.!?।]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  const voice = pickVoice(lang);
  // No voice for this language on this computer (and online voices not allowed): stay silent
  // rather than reading Telugu or Hindi with an English voice. The words are on screen.
  if (!voice && !lang.startsWith("en")) return Promise.resolve();
  setSpeaking(id);
  return new Promise((resolve) => {
    let i = 0;
    let done = false;
    let watchdog: number | undefined;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(watchdog);
      if (finishCurrent === finish) finishCurrent = null;
      if (speakingId === id) setSpeaking(null);
      resolve();
    };
    finishCurrent = finish;
    const next = () => {
      window.clearTimeout(watchdog);
      if (done) return;
      if (speakingId !== id || i >= parts.length) return finish();
      const part = parts[i++];
      const u = new SpeechSynthesisUtterance(part);
      u.lang = lang;
      u.rate = rate;
      if (voice) u.voice = voice;
      let advanced = false;
      const advance = () => {
        if (advanced) return;
        advanced = true;
        next();
      };
      u.onend = () => window.setTimeout(advance, 220);
      u.onerror = () => finish();
      // Some Chrome voices never fire onend; don't let the conversation hang on it.
      watchdog = window.setTimeout(advance, 2500 + (part.length * 95) / rate);
      window.speechSynthesis.speak(u);
    };
    next();
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
  finishCurrent?.();
  setSpeaking(null);
}

if (canSpeak()) {
  // Chrome loads voices asynchronously; touching the list early makes the first read-aloud use the right voice.
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => window.speechSynthesis.getVoices());
}
