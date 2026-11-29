// Picks the backend once at startup.
//   VITE_USE_MOCKS=true (default)        -> fixtures
//   VITE_USE_MOCKS=false + Role 1 files  -> live
//   VITE_USE_MOCKS=false, files missing  -> fixtures, with a visible warning
import { createFixtureBackend } from "./fixtures";
import { createLiveBackend, liveFirebaseAvailable } from "./live";
import type { Backend } from "./types";

export interface BackendChoice {
  backend: Backend;
  warning?: string;
}

export async function loadBackend(): Promise<BackendChoice> {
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
