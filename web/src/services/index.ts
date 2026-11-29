// Picks the backend once at startup.
//   VITE_USE_MOCKS=true (default)        -> fixtures
//   VITE_USE_MOCKS=false + Role 1 files  -> live
//   VITE_USE_MOCKS=false, files missing  -> fixtures, with a visible warning
import { chromeNanoStatus } from "./chromeNano";
import { createFixtureBackend } from "./fixtures";
import { createLiveBackend, liveFirebaseAvailable } from "./live";
import type { Backend } from "./types";

export interface BackendChoice {
  backend: Backend;
  warning?: string;
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      try {
        resolve(fallback());
      } catch (e) {
        reject(e);
      }
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Safety net around every model call. Firebase AI Logic's ONLY_ON_DEVICE calls can wait forever
 * when Gemini Nano isn't downloaded, which froze Talk on "Thinking…". Private calls are skipped
 * unless Nano is ready and are capped at a few seconds; the app then uses its local rules.
 */
function guarded(backend: Backend): Backend {
  const ai = backend.ai;
  const live = backend.mode === "live";
  let nanoReady: { ok: boolean; at: number } | null = null;
  async function nanoOk(): Promise<boolean> {
    if (!live) return true;
    if (nanoReady && Date.now() - nanoReady.at < 30_000) return nanoReady.ok;
    const s = await withTimeout(chromeNanoStatus(), 1500, () => "unavailable" as const).catch(() => "unavailable" as const);
    nanoReady = { ok: s === "available", at: Date.now() };
    return nanoReady.ok;
  }
  return {
    ...backend,
    ai: {
      ...ai,
      getNanoStatus: () => withTimeout(ai.getNanoStatus(), 3000, () => "unavailable" as const),
      parsePrivateRecall: async (q, c) => ((await nanoOk()) ? withTimeout(ai.parsePrivateRecall(q, c), 4000, () => null).catch(() => null) : null),
      parsePrivateCapture: async (t, c) => ((await nanoOk()) ? withTimeout(ai.parsePrivateCapture(t, c), 4000, () => null).catch(() => null) : null),
      draftFamilyVisit: (m, today, zone) =>
        withTimeout(ai.draftFamilyVisit(m, today, zone), 30_000, () => {
          throw new Error("The AI took too long to answer. Check the connection and try again.");
        }),
    },
  };
}

export async function loadBackend(): Promise<BackendChoice> {
  const choice = await pickBackend();
  return { ...choice, backend: guarded(choice.backend) };
}

async function pickBackend(): Promise<BackendChoice> {
  const wantMocks = (import.meta.env.VITE_USE_MOCKS ?? "true") !== "false";
  const circleId = import.meta.env.VITE_CIRCLE_ID || "demo-circle-1";
  if (wantMocks) return { backend: createFixtureBackend() };
  if (!liveFirebaseAvailable()) {
    return {
      backend: createFixtureBackend(),
      warning: "VITE_USE_MOCKS=false but web/src/firebase/{init,aiService,apiClient}.ts are missing — running on fixtures.",
    };
  }
  try {
    return { backend: await createLiveBackend(circleId) };
  } catch (err) {
    console.error(err);
    return {
      backend: createFixtureBackend(),
      warning: `Firebase failed to start (${(err as Error).message}) — running on fixtures.`,
    };
  }
}

export type * from "./types";
