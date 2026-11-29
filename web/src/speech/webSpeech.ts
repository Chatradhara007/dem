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
  rec.continuous = false;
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

/** Calm read-aloud. Prefers a local (on-device) voice when one exists. */
export function speak(text: string, lang = "en-US") {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.9;
  const local = window.speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith(lang.slice(0, 2)));
  if (local) u.voice = local;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
