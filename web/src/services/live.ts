// Live backend: thin wrapper over Role 1's web/src/firebase/{init,aiService,apiClient}.ts.
// Those files are loaded with import.meta.glob, so this app still builds before Role 1 merges.
// If Role 1 changes a function name, fix it HERE only — screens never import web/src/firebase directly.
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import type { Member, NanoStatus } from "@shared/contracts/types";
import { chromeNanoStatus, chromePrepareNano } from "./chromeNano";
import { timed } from "./inferenceLog";
import type { Backend, EntityCandidate, SessionUser } from "./types";

const modules = import.meta.glob("../firebase/*.ts");
const REQUIRED = ["init", "aiService", "apiClient"] as const;

export function liveFirebaseAvailable(): boolean {
  return REQUIRED.every((n) => `../firebase/${n}.ts` in modules);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function createLiveBackend(circleId: string): Promise<Backend> {
  const [init, aiSvc, apiC] = (await Promise.all(REQUIRED.map((n) => modules[`../firebase/${n}.ts`]()))) as any[];

  const watchCollection = apiC.watchCollection as <T>(c: string, name: string, cb: (rows: T[]) => void) => () => void;
  const watchPreference = apiC.watchPreference as <T>(c: string, rid: string, cb: (p: T | null) => void) => () => void;

  // Reads the caller's role once from circles/{circleId}/members (rules allow member reads).
  function lookupMember(uid: string): Promise<Member | null> {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => finish(null), 8000);
      const unsub = watchCollection<Member>(circleId, "members", (rows) => finish(rows.find((m) => m.uid === uid) ?? null));
      function finish(m: Member | null) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        // unsub may not be assigned yet if the first snapshot is synchronous
        setTimeout(() => unsub?.(), 0);
        resolve(m);
      }
    });
  }

  const ai = aiSvc as {
    getNanoStatus?: () => Promise<NanoStatus>;
    prepareNano?: (p?: (n: number) => void) => Promise<NanoStatus>;
    draftFamilyVisit: (m: string, today: string, zone: string) => Promise<{ draft: any; source: any }>;
    parsePrivateRecall: (q: string, c: EntityCandidate[]) => Promise<any | null>;
    parsePrivateCapture?: (t: string, c: EntityCandidate[]) => Promise<any | null>;
  };

  return {
    mode: "live",
    circleId,

    auth: {
      onChange(cb) {
        return onAuthStateChanged(init.auth, async (fb) => {
          if (!fb) return cb(null);
          const member = await lookupMember(fb.uid);
          const user: SessionUser = {
            uid: fb.uid,
            email: fb.email ?? "",
            displayName: member?.displayName ?? fb.displayName ?? fb.email ?? "Signed in",
            role: member?.role ?? null,
          };
          cb(user);
        });
      },
      async signIn(email, password) {
        await signInWithEmailAndPassword(init.auth, email.trim(), password);
      },
      async signOut() {
        await signOut(init.auth);
      },
    },

    ai: {
      getNanoStatus: ai.getNanoStatus ?? chromeNanoStatus,
      prepareNano: ai.prepareNano ?? chromePrepareNano,
      draftFamilyVisit: (m, today, zone) => timed("family-importer", () => ai.draftFamilyVisit(m, today, zone), (r) => r.source),
      // Private calls are ONLY_ON_DEVICE in Role 1's code: a non-null result means Nano answered.
      parsePrivateRecall: (q, c) => timed("private-recall", () => ai.parsePrivateRecall(q, c), (r) => (r ? "ON_DEVICE" : "NONE")),
      parsePrivateCapture: (t, c) =>
        timed("private-capture", async () => (ai.parsePrivateCapture ? ai.parsePrivateCapture(t, c) : null), (r) => (r ? "ON_DEVICE" : "NONE")),
    },

    api: {
      proposeMemory: (c, b) => apiC.api.proposeMemory(c, b),
      updateMemory: (c, id, b) => apiC.api.updateMemory(c, id, b),
      proposeVisit: (c, b) => apiC.api.proposeVisit(c, b),
      putPreference: (c, rid, b) => apiC.api.putPreference(c, rid, b),
    },

    live: { watchCollection, watchPreference },
  };
}
