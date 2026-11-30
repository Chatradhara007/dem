// Voice notes: records audio with MediaRecorder. The audio stays in this browser (IndexedDB);
// nothing here touches the network. A live level meter drives the waveform while recording,
// and the sampled levels are kept as the note's waveform for playback.

export interface Recording {
  blob: Blob;
  mime: string;
  durationMs: number;
  peaks: number[]; // 0..1, ~48 bars
}

export interface RecorderHandle {
  stop(): Promise<Recording>;
  cancel(): void;
}

export function canRecord(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

function pickMime(): string {
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return "";
}

export function downsample(levels: number[], bars = 48): number[] {
  if (levels.length === 0) return Array(bars).fill(0.08);
  const out: number[] = [];
  const step = levels.length / bars;
  for (let i = 0; i < bars; i++) {
    const slice = levels.slice(Math.floor(i * step), Math.max(Math.floor((i + 1) * step), Math.floor(i * step) + 1));
    const peak = slice.length ? Math.max(...slice) : 0;
    out.push(Math.max(0.08, Math.min(1, peak)));
  }
  return out;
}

/** Asks for the mic (needs a click first) and starts recording. onLevel gets 0..1 about 12x a second. */
export async function startRecording(onLevel: (level: number) => void, maxMs = 120_000): Promise<RecorderHandle> {
  if (!canRecord()) throw new Error("This browser can't record audio. You can type instead.");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    throw new Error("Microphone permission was denied. You can type instead.");
  }
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const AC: typeof AudioContext | undefined = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = AC ? new AC() : null;
  const analyser = ctx?.createAnalyser();
  if (ctx && analyser) {
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
  }
  const buf = new Uint8Array(analyser?.fftSize ?? 0);
  const levels: number[] = [];
  const started = Date.now();
  const timer = window.setInterval(() => {
    if (!analyser) return;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += ((v - 128) / 128) ** 2;
    const level = Math.min(1, Math.sqrt(sum / buf.length) * 3.2);
    levels.push(level);
    onLevel(level);
  }, 80);
  const auto = window.setTimeout(() => rec.state === "recording" && rec.stop(), maxMs);

  const cleanup = () => {
    window.clearInterval(timer);
    window.clearTimeout(auto);
    stream.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => undefined);
  };

  const done = new Promise<Recording>((resolve) => {
    rec.onstop = () => {
      cleanup();
      const type = rec.mimeType || mime || "audio/webm";
      resolve({ blob: new Blob(chunks, { type }), mime: type, durationMs: Date.now() - started, peaks: downsample(levels) });
    };
  });
  rec.start(250);

  return {
    stop: () => {
      if (rec.state === "recording") rec.stop();
      return done;
    },
    cancel: () => {
      rec.onstop = null;
      if (rec.state === "recording") rec.stop();
      cleanup();
    },
  };
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
