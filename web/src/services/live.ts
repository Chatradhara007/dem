// Live backend: thin adapter over Role 1's web/src/firebase/{init,aiService,apiClient,sharedSync}.ts.
// Those files are loaded with import.meta.glob, so the app still builds without them.
// If Role 1 renames a function or changes a shape, fix it HERE only: screens never import web/src/firebase.
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import type { CaptureExtraction, FamilyVisitDraft, Member, RecallQuery } from "@contracts";
import { chromeNanoStatus, chromePrepareNano } from "./chromeNano";
import { AppApiError } from "./errors";
import { timed } from "./inferenceLog";
import type { Backend, EntityCandidate, SessionUser, Source } from "./types";

const modules = import.meta.glob("../firebase/*.ts");
const REQUIRED = ["init", "aiService", "apiClient", "sharedSync"] as const;

export function liveFirebaseAvailable(): boolean {
  return REQUIRED.every((n) => `../firebase/${n}.ts` in modules);
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Role 1's ApiError(status, detail) -> the app's error codes (see services/errors.ts). */
function toAppError(err: any): never {
  const status: number = err?.status ?? 0;
  const msg: string = err?.message ?? "Request failed";
  const code =
    status === 401
      ? /app.?check/i.test(msg)
        ? "APP_CHECK_FAILED"
        : "UNAUTHENTICATED"
      : status === 403
        ? /app.?check/i.test(msg)
          ? "APP_CHECK_FAILED"
          : "FORBIDDEN_ROLE"
        : status === 404
          ? "NOT_FOUND"
          : status === 409
            ? /transition/i.test(msg)
              ? "INVALID_TRANSITION"
              : "CONFLICT_REVISION_MISMATCH"
            : status === 422 || status === 400
              ? "VALIDATION_ERROR"
              : "";
  if (status) throw new AppApiError(status, code, msg);
  throw err;
}
const call = <T,>(p: Promise<T>): Promise<T> => p.catch(toAppError);

const ACTION_TO_STATUS = { approve: "approved", reject: "rejected", revise: "revised", revoke: "revoked" } as const;
const RECALL_INTENT: Record<string, RecallQuery["intent"]> = {
  CURRENT_LOCATION: "find_item",
  PERSON_INFO: "find_person",
  PAST_ACTIVITY: "what_happened",
  SCHEDULE: "what_happened",
};

function matchCandidate(mention: string | undefined, candidates: EntityCandidate[]): string {
  const m = (mention ?? "").trim().toLowerCase();
  if (!m) return "";
  const hit = candidates.filter((c) => c.names.some((n) => n.toLowerCase() === m || m.includes(n.toLowerCase())));
  return hit.length === 1 ? hit[0].id : "";
}

/** FastAPI writes updatedAt as a Firestore server timestamp; the UI expects ISO strings. */
function plain<T>(row: any): T {
  if (!row || typeof row !== "object") return row;
  const out: any = Array.isArray(row) ? [] : {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v && typeof (v as any).toDate === "function" ? (v as any).toDate().toISOString() : v;
  }
  return out as T;
}

export async function createLiveBackend(circleId: string): Promise<Backend> {
  const [init, aiSvc, apiC, sync] = (await Promise.all(REQUIRED.map((n) => modules[`../firebase/${n}.ts`]()))) as any[];

  const SUBSCRIBE: Record<string, (c: string, cb: (rows: any[]) => void, onErr?: (e: Error) => void) => () => void> = {
    members: sync.subscribeMembers,
    sharedMemories: sync.subscribeSharedMemories,
    proposals: sync.subscribeProposals,
    tasks: sync.subscribeTasks,
    occurrences: sync.subscribeOccurrences,
  };

  function watchCollection<T>(c: string, name: string, cb: (rows: T[]) => void): () => void {
    const sub = SUBSCRIBE[name];
    if (!sub) {
      console.warn(`[live] no subscription for collection "${name}"`);
      cb([]);
      return () => undefined;
    }
    return sub(c, (rows) => cb(rows.map((r) => plain<T>(r))), (e) => {
      // Usually "permission-denied": the signed-in user isn't a member of this circle.
      console.warn(`[live] ${name}:`, e.message);
      cb([]);
    });
  }
  function watchPreference<T>(c: string, rid: string, cb: (p: T | null) => void): () => void {
    return sync.subscribePreferences(c, rid, (p: any) => cb(p ? plain<T>(p) : null), (e: Error) => {
      console.warn("[live] preferences:", e.message);
      cb(null);
    });
  }

  // Reads the caller's role from circles/{circleId}/members/{uid}.
  type Lookup = { member: Member | null; problem?: SessionUser["memberProblem"] };
  function lookupMember(uid: string): Promise<Lookup> {
    return new Promise((resolve) => {
      let done = false;
      let unsub: (() => void) | undefined;
      const finish = (r: Lookup) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        setTimeout(() => unsub?.(), 0);
        resolve(r);
      };
      const timer = setTimeout(() => finish({ member: null, problem: "timeout" }), 10000);
      unsub = sync.subscribeMembers(
        circleId,
        (rows: any[]) => {
          const m = rows.map((r) => plain<Member>(r)).find((x) => x.uid === uid) ?? null;
          finish(m ? { member: m } : { member: null, problem: "not-found" });
        },
        (e: Error & { code?: string }) => {
          console.warn("[live] members:", e.code, e.message);
          finish({ member: null, problem: /permission/i.test(`${e.code} ${e.message}`) ? "permission-denied" : "not-found" });
        },
      );
    });
  }

  return {
    mode: "live",
    circleId,

    auth: {
      onChange(cb) {
        return onAuthStateChanged(init.auth, async (fb) => {
          if (!fb) return cb(null);
          const { member, problem } = await lookupMember(fb.uid);
          const role = member?.role as string | undefined;
          const user: SessionUser = {
            uid: fb.uid,
            email: fb.email ?? "",
            displayName: member?.displayName ?? fb.displayName ?? fb.email ?? "Signed in",
            role: role === "diarist" ? "diarist" : role === "contributor" || role === "guardian" ? "contributor" : null,
            memberProblem: member ? undefined : problem,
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
      // Chrome's own Prompt API status is more precise (downloadable vs downloading) than getNanoReadiness.
      getNanoStatus: chromeNanoStatus,
      prepareNano: chromePrepareNano,

      draftFamilyVisit: (message, todayISO) =>
        timed(
          "family-importer",
          async () => {
            const r = await aiSvc.draftFromFamilyMessage(message, todayISO);
            const d = r.draft ?? {};
            const draft: FamilyVisitDraft = {
              personName: d.personName ?? "",
              proposedVisitTitle: d.proposedVisitTitle ?? "",
              dayOrDatePhrase: d.dayOrDatePhrase ?? "",
              timePhrase: d.timePhrase || undefined,
              isTimeUnresolved: Boolean(d.isTimeUnresolved ?? !d.timePhrase),
            };
            const source: Source = r.inferenceSource === "ON_DEVICE" ? "ON_DEVICE" : "IN_CLOUD";
            return { draft, source };
          },
          (r) => r.source,
        ),

      // ONLY_ON_DEVICE in Role 1's code: if Nano isn't ready it throws -> null -> manual search. Never cloud.
      parsePrivateRecall: (question, candidates) =>
        timed(
          "private-recall",
          async (): Promise<RecallQuery | null> => {
            try {
              const r = await aiSvc.interpretPrivateRecall(
                question,
                candidates.map((c) => ({ id: c.id, label: c.names[0] ?? c.id, aliases: c.names.slice(1) })),
              );
              const p = r.parsed ?? {};
              const ids = new Set(candidates.map((c) => c.id));
              const id = p.candidateEntityId && ids.has(p.candidateEntityId) ? p.candidateEntityId : matchCandidate(p.entityMention, candidates);
              return {
                intent: RECALL_INTENT[p.intent] ?? "unknown",
                entityMention: p.entityMention ?? "",
                candidateEntityId: id,
                timeReference: p.timeReference ?? "",
              };
            } catch {
              return null;
            }
          },
          (r) => (r ? "ON_DEVICE" : "NONE"),
        ),

      parsePrivateCapture: (text, candidates) =>
        timed(
          "private-capture",
          async (): Promise<CaptureExtraction | null> => {
            try {
              const r = await aiSvc.interpretPrivateCapture(text);
              const d = r.draft ?? {};
              const isLocation = d.hasFactUpdate && (!d.attribute || /locat|where|place/i.test(d.attribute));
              return {
                entityMention: d.entityMention ?? "",
                candidateEntityId: matchCandidate(d.entityMention, candidates),
                locationValue: isLocation ? (d.value ?? "") : "",
                eventTimePhrase: d.relativeDatePhrase || d.datePhrase || "",
              };
            } catch {
              return null;
            }
          },
          (r) => (r ? "ON_DEVICE" : "NONE"),
        ),
    },

    api: {
      proposeMemory: (c, b) =>
        call(
          apiC.proposeMemory(c, {
            recipientId: b.recipientId,
            // Role 1's API accepts person | place | routine | family.
            category: b.category === "person" || b.category === "place" || b.category === "routine" ? b.category : "family",
            value: b.value,
            source: "Added in the family workspace",
            photoUrl: b.photoUrl ?? null,
          }),
        ),
      updateMemory: (c, id, b) =>
        call(apiC.updateMemory(c, id, { approvalStatus: ACTION_TO_STATUS[b.action], baseRevision: b.baseRevision, value: b.value })),
      proposeVisit: (c, b) =>
        call(
          apiC.proposeVisit(c, {
            recipientId: b.recipientId,
            title: b.title,
            startDate: b.startDate,
            scheduledTime: b.scheduledTime,
            zone: b.zone,
            source: b.source.originalText || b.source.kind,
          }),
        ),
      putPreference: (c, rid, b) =>
        call(
          apiC.setCheckInTimes(c, rid, {
            mode: b.mode,
            times: b.times,
            intervalMinutes: b.intervalMinutes ?? null,
            zone: b.zone,
            quietHours: b.quietHours,
            enabled: b.enabled,
            baseRevision: b.baseRevision,
          }),
        ),
    },

    live: { watchCollection, watchPreference },
  };
}
