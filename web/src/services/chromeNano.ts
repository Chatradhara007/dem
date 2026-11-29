// Direct Chrome Prompt API readiness checks. Works without Firebase, so the demo laptop
// can be prepared before Role 1's code lands. Generation itself always goes through Firebase AI Logic.
import type { NanoStatus } from "@shared/contracts/types";

type LanguageModelApi = {
  availability(options?: unknown): Promise<string>;
  create(options?: { monitor?: (m: EventTarget) => void }): Promise<{ destroy?: () => void }>;
};

function lm(): LanguageModelApi | undefined {
  return (globalThis as unknown as { LanguageModel?: LanguageModelApi }).LanguageModel;
}

export async function chromeNanoStatus(): Promise<NanoStatus> {
  const api = lm();
  if (!api) return "unavailable";
  try {
    const s = await api.availability();
    return s === "available" || s === "downloadable" || s === "downloading" ? s : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Must be called from a click handler: Chrome needs user activation to start the download. */
export async function chromePrepareNano(onProgress?: (fraction: number) => void): Promise<NanoStatus> {
  const api = lm();
  if (!api) return "unavailable";
  const session = await api.create({
    monitor(m) {
      m.addEventListener("downloadprogress", (e) => onProgress?.((e as unknown as { loaded: number }).loaded));
    },
  });
  session.destroy?.();
  return chromeNanoStatus();
}
