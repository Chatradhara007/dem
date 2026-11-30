// Small building blocks shared by the diarist screens.
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { formatDuration } from "../../speech/recorder";
import { canListenOnline, canSpeak, listenLocally, localSpeechStatus, onlineSpeechAllowed, speak, stopSpeaking, subscribeSpeaking, type ListenHandle } from "../../speech/webSpeech";
import { Icon } from "../icons";

/** Object URL for a Blob, revoked when the blob changes or the component unmounts. */
export function useObjectUrl(blob?: Blob): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function useSpeakingId(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => subscribeSpeaking(setId), []);
  return id;
}

export function Eq() {
  return (
    <span className="eq" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** "Read aloud" button that turns into "Stop" while its own text is being spoken. */
export function SpeakButton({
  id,
  text,
  label = "Read aloud",
  className = "",
}: {
  id: string;
  text: string | (() => string);
  label?: string;
  className?: string;
}) {
  const speaking = useSpeakingId() === id;
  if (!canSpeak()) return null;
  return (
    <button
      type="button"
      className={`speak-btn ${speaking ? "speaking" : ""} ${className}`}
      aria-pressed={speaking}
      onClick={() => (speaking ? stopSpeaking() : speak(typeof text === "function" ? text() : text, { id }))}
    >
      {speaking ? <Eq /> : <Icon name="speaker" />}
      {speaking ? "Stop" : label}
    </button>
  );
}

/** Play button + waveform for a saved voice note. */
export function AudioPill({ blob, peaks, durationMs }: { blob: Blob; peaks?: number[]; durationMs?: number }) {
  const url = useObjectUrl(blob);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const bars = peaks?.length ? peaks : Array(40).fill(0.4);

  useEffect(() => () => audio.current?.pause(), []);

  function toggle(e: MouseEvent) {
    e.stopPropagation();
    if (!url) return;
    if (!audio.current) {
      const a = new Audio(url);
      a.ontimeupdate = () => setProgress(a.duration && isFinite(a.duration) ? a.currentTime / a.duration : a.currentTime / ((durationMs ?? 1000) / 1000));
      a.onended = () => {
        setPlaying(false);
        setProgress(0);
      };
      audio.current = a;
    }
    if (playing) {
      audio.current.pause();
      setPlaying(false);
    } else {
      stopSpeaking();
      audio.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }

  return (
    <div className="audio-pill" onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={toggle} aria-label={playing ? "Pause voice note" : "Play voice note"}>
        <Icon name={playing ? "pause" : "play"} size={20} />
      </button>
      <span className="wave" aria-hidden="true">
        {bars.map((p, i) => (
          <i key={i} className={i / bars.length < progress ? "on" : ""} style={{ height: `${Math.round(p * 100)}%` }} />
        ))}
      </span>
      {durationMs !== undefined && <span className="dur">{formatDuration(durationMs)}</span>}
    </div>
  );
}

/** Mic for short spoken questions. Only shown when Chrome can listen on this device. */
export function AskMic({ onText, onFinal }: { onText: (t: string) => void; onFinal?: (t: string) => void }) {
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(false);
  const [listening, setListening] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const handle = useRef<ListenHandle | null>(null);
  const last = useRef("");

  useEffect(() => {
    localSpeechStatus().then((s) => {
      if (s === "available") return setReady(true);
      if (onlineSpeechAllowed() && canListenOnline()) {
        setOnline(true);
        setReady(true);
      }
    });
    return () => handle.current?.stop();
  }, []);

  if (!ready) return null;

  function toggle() {
    if (listening) return handle.current?.stop();
    setMsg(null);
    stopSpeaking();
    last.current = "";
    try {
      let quiet: number | undefined;
      const wait = (ms: number) => {
        window.clearTimeout(quiet);
        quiet = window.setTimeout(() => handle.current?.stop(), ms);
      };
      handle.current = listenLocally({
        online,
        continuous: true,
        onText: (t) => {
          last.current = t;
          onText(t);
          wait(2600); // stop only after a real pause, not mid-sentence
        },
        onEnd: () => {
          setListening(false);
          if (last.current) onFinal?.(last.current);
        },
        onError: (m) => {
          setMsg(m);
          setListening(false);
        },
      });
      setListening(true);
      wait(9000);
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <>
      <button
        type="button"
        className={`mic-btn ${listening ? "listening" : ""}`}
        aria-pressed={listening}
        aria-label={listening ? "Stop listening" : "Ask by voice"}
        onClick={toggle}
      >
        <Icon name={listening ? "stop" : "mic"} />
      </button>
      {msg && (
        <span className="sr-only" role="alert">
          {msg}
        </span>
      )}
    </>
  );
}

export function Sheet({ title, onClose, children, onBack }: { title: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, input, textarea")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={ref} className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <span className="grabber" aria-hidden="true" />
        <div className="sheet-head">
          {onBack && (
            <button type="button" className="icon-btn" aria-label="Back" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
}

export function Empty({ icon, title, children }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="ic">
        <Icon name={icon} size={34} />
      </span>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
