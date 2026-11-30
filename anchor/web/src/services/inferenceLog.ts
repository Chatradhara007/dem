// Records every model call so the Diagnostics drawer can show the real route the SDK reported.
import type { Source } from "./types";

export interface InferenceRecord {
  at: string; // ISO
  feature: "family-importer" | "private-capture" | "private-recall";
  source: Source | "NONE"; // NONE = model unavailable, manual fallback used
  ms: number;
  ok: boolean;
  note?: string;
}

const records: InferenceRecord[] = [];
const listeners = new Set<(r: InferenceRecord[]) => void>();

export function logInference(r: InferenceRecord) {
  records.unshift(r);
  records.splice(20);
  listeners.forEach((l) => l([...records]));
}

export function subscribeInference(cb: (r: InferenceRecord[]) => void): () => void {
  listeners.add(cb);
  cb([...records]);
  return () => listeners.delete(cb);
}

/** Times an async call and logs it. */
export async function timed<T>(
  feature: InferenceRecord["feature"],
  fn: () => Promise<T>,
  sourceOf: (result: T) => InferenceRecord["source"],
): Promise<T> {
  const start = performance.now();
  try {
    const result = await fn();
    logInference({ at: new Date().toISOString(), feature, source: sourceOf(result), ms: Math.round(performance.now() - start), ok: true });
    return result;
  } catch (err) {
    logInference({
      at: new Date().toISOString(),
      feature,
      source: "NONE",
      ms: Math.round(performance.now() - start),
      ok: false,
      note: (err as Error)?.message,
    });
    throw err;
  }
}
