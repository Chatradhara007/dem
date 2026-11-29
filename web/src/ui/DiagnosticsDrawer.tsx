import { useEffect, useRef, useState } from "react";
import type { NanoStatus } from "@contracts";
import { subscribeInference, type InferenceRecord } from "../services/inferenceLog";
import { installLocalSpeech, localSpeechStatus, type LocalSpeechStatus } from "../speech/webSpeech";
import { useApp } from "./context";
import SourceBadge from "./SourceBadge";

const NANO_TEXT: Record<NanoStatus, string> = {
  available: "Ready — runs on this computer",
  downloadable: "Not downloaded yet",
  downloading: "Downloading…",
  unavailable: "Not available in this browser (cloud fallback will be used for family messages)",
};

export default function DiagnosticsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { backend } = useApp();
  const [nano, setNano] = useState<NanoStatus | "checking">("checking");
  const [progress, setProgress] = useState<number | null>(null);
  const [speech, setSpeech] = useState<LocalSpeechStatus | "checking">("checking");
  const [log, setLog] = useState<InferenceRecord[]>([]);
  const [api, setApi] = useState<"unknown" | "ok" | "down" | "n/a">("unknown");
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  async function refresh() {
    setNano(await backend.ai.getNanoStatus());
    setSpeech(await localSpeechStatus());
    const base = import.meta.env.VITE_API_BASE_URL;
    if (backend.mode === "fixtures" || !base) setApi("n/a");
    else {
      try {
        const r = await fetch(`${base}/healthz`);
        setApi(r.ok ? "ok" : "down");
      } catch {
        setApi("down");
      }
    }
  }

  useEffect(() => subscribeInference(setLog), []);
  useEffect(() => {
    if (open) {
      refresh();
      closeRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function prepare() {
    setError(null);
    setProgress(0);
    try {
      setNano("downloading");
      setNano(await backend.ai.prepareNano((f) => setProgress(f)));
    } catch (err) {
      setError((err as Error).message);
      setNano(await backend.ai.getNanoStatus());
    } finally {
      setProgress(null);
    }
  }

  async function prepareSpeech() {
    setSpeech("downloading");
    await installLocalSpeech();
    setSpeech(await localSpeechStatus());
  }

  if (!open) return null;

  return (
    <aside id="diagnostics" className="drawer" role="dialog" aria-modal="false" aria-labelledby="diag-title">
      <div className="row between">
        <h2 id="diag-title">Diagnostics</h2>
        <button ref={closeRef} type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>

      <section>
        <h3>On-device AI (Gemini Nano in Chrome)</h3>
        <p>
          <strong>{nano === "checking" ? "Checking…" : NANO_TEXT[nano]}</strong>
        </p>
        {progress !== null && (
          <progress max={1} value={progress} aria-label="Model download progress">
            {Math.round(progress * 100)}%
          </progress>
        )}
        {(nano === "downloadable" || nano === "downloading") && (
          <button type="button" onClick={prepare} disabled={progress !== null}>
            Prepare on-device AI
          </button>
        )}
        {nano === "unavailable" && (
          <p className="muted small">
            Needs desktop Chrome 139+ with chrome://flags/#prompt-api-for-gemini-nano-multimodal-input enabled, then a relaunch.
          </p>
        )}
        {error && <p className="error">{error}</p>}
      </section>

      <section>
        <h3>On-device listening</h3>
        <p>
          <strong>
            {speech === "checking"
              ? "Checking…"
              : speech === "available"
                ? "Ready — audio stays on this computer"
                : speech === "unavailable"
                  ? "Not available — typing only"
                  : speech === "downloading"
                    ? "Downloading language pack…"
                    : "Language pack not installed"}
          </strong>
        </p>
        {speech === "downloadable" && (
          <button type="button" className="secondary" onClick={prepareSpeech}>
            Install on-device listening
          </button>
        )}
      </section>

      <section>
        <h3>Connections</h3>
        <ul className="plain">
          <li>Shared data: {backend.mode === "live" ? "Live Firebase" : "Fixture data (no network)"}</li>
          <li>Anchor API: {api === "n/a" ? "not used in fixture mode" : api === "ok" ? "reachable" : api === "down" ? "not reachable" : "…"}</li>
          <li>Network: {navigator.onLine ? "online" : "offline"}</li>
        </ul>
      </section>

      <section>
        <h3>Recent AI calls</h3>
        <p className="muted small">Routes come from the SDK's inferenceSource. Private diary calls are on-device only.</p>
        {log.length === 0 ? (
          <p className="muted">No calls yet.</p>
        ) : (
          <table className="log">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Feature</th>
                <th scope="col">Route</th>
                <th scope="col">ms</th>
              </tr>
            </thead>
            <tbody>
              {log.map((r, i) => (
                <tr key={i} className={r.ok ? "" : "failed"}>
                  <td>{new Date(r.at).toLocaleTimeString()}</td>
                  <td>{r.feature}</td>
                  <td>
                    {r.ok ? <SourceBadge source={r.source} /> : <span className="badge badge-warn">Failed</span>}
                    {!r.ok && <span className="small error" style={{ display: "block", wordBreak: "break-word" }}>{/app.?check/i.test(r.note ?? "") ? "App Check rejected this browser. Register the debug token (see console) in Firebase → App Check → Manage debug tokens." : r.note}</span>}
                  </td>
                  <td>{r.ms}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </aside>
  );
}
