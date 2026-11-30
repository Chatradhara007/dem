// Fixture backend: lets the whole web app run with no Firebase and no FastAPI.
// Everything here is labelled FIXTURE in the UI. It must never claim ON_DEVICE / IN_CLOUD.
import seed from "@shared/fixtures/seedData.json";
import type {
  CheckInPreference,
  Member,
  Occurrence,
  Proposal,
  SharedMemory,
  Task,
} from "@contracts";
import { chromeNanoStatus, chromePrepareNano } from "./chromeNano";
import { AppApiError } from "./errors";
import { timed } from "./inferenceLog";
import type { Backend, SessionUser } from "./types";

const CIRCLE = seed.circleId;
const now = () => new Date().toISOString();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------- in-memory "Firestore" ----------------
type Coll = "members" | "sharedMemories" | "proposals" | "tasks" | "occurrences" | "preferences";
const store: Record<Coll, Map<string, Record<string, unknown>>> = {
  members: new Map(),
  sharedMemories: new Map(),
  proposals: new Map(),
  tasks: new Map(),
  occurrences: new Map(),
  preferences: new Map(),
};
const listeners: Record<Coll, Set<() => void>> = {
  members: new Set(),
  sharedMemories: new Set(),
  proposals: new Set(),
  tasks: new Set(),
  occurrences: new Set(),
  preferences: new Set(),
};

function emit(c: Coll) {
  // async like a real snapshot
  setTimeout(() => listeners[c].forEach((l) => l()), 50);
}

for (const m of seed.members) store.members.set(m.uid, { uid: m.uid, role: m.role as Member["role"], displayName: m.displayName } satisfies Member);
for (const m of seed.sharedMemories) {
  store.sharedMemories.set(m.id, { ...m, circleId: CIRCLE, updatedAt: now() } as SharedMemory as unknown as Record<string, unknown>);
}
store.preferences.set(seed.checkInPreference.recipientId, {
  ...seed.checkInPreference,
  updatedAt: now(),
} as unknown as Record<string, unknown>);

function checkCircle(circleId: string) {
  if (circleId !== CIRCLE) throw new AppApiError(403, "FORBIDDEN_ROLE", "Unknown circle");
}

// ---------------- auth ----------------
let current: SessionUser | null = (() => {
  try {
    const raw = sessionStorage.getItem("anchor-fixture-user");
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
})();
const authListeners = new Set<(u: SessionUser | null) => void>();

function setUser(u: SessionUser | null) {
  current = u;
  try {
    if (u) sessionStorage.setItem("anchor-fixture-user", JSON.stringify(u));
    else sessionStorage.removeItem("anchor-fixture-user");
  } catch {
    /* storage blocked: fine */
  }
  authListeners.forEach((l) => l(u));
}

function requireUser(): SessionUser {
  if (!current) throw new AppApiError(401, "UNAUTHENTICATED", "Not signed in");
  return current;
}

function requireRole(...roles: string[]) {
  const u = requireUser();
  if (!u.role || !roles.includes(u.role)) throw new AppApiError(403, "FORBIDDEN_ROLE", "Not allowed");
  return u;
}

// ---------------- fixture "AI" ----------------
// Deterministic text rules, so the importer UI can be built and tested without a model.
function fixtureVisitDraft(message: string) {
  const day = message.match(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)?.[0] ?? "";
  const clock = message.match(/\b(\d{1,2})(:\d{2})?\s*(am|pm)\b/i)?.[0];
  const vague = message.match(/\b(after lunch|in the morning|in the evening|in the afternoon|at \w+)\b/i)?.[0];
  return {
    personName: "Anya",
    proposedVisitTitle: "Anya visits",
    dayOrDatePhrase: day,
    timePhrase: clock ?? vague ?? undefined,
    isTimeUnresolved: !clock,
  };
}

export function createFixtureBackend(): Backend {
  return {
    mode: "fixtures",
    circleId: CIRCLE,

    auth: {
      onChange(cb) {
        authListeners.add(cb);
        cb(current);
        return () => authListeners.delete(cb);
      },
      async signIn(email) {
        await wait(200);
        const m = seed.members.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
        if (!m) throw new AppApiError(401, "UNAUTHENTICATED", "Use diarist@anchor-demo.test or guardian@anchor-demo.test in fixture mode.");
        setUser({ uid: m.uid, email: m.email, displayName: m.displayName, role: m.role as "diarist" | "contributor" });
      },
      async signOut() {
        setUser(null);
      },
    },

    ai: {
      getNanoStatus: chromeNanoStatus,
      prepareNano: chromePrepareNano,
      async draftFamilyVisit(message) {
        return timed(
          "family-importer",
          async () => {
            await wait(500);
            return { draft: fixtureVisitDraft(message), source: "FIXTURE" as const };
          },
          (r) => r.source,
        );
      },
      // No model in fixture mode: return null so the UI exercises the manual path honestly.
      async parsePrivateRecall() {
        return timed("private-recall", async () => null, () => "NONE");
      },
      async parsePrivateCapture() {
        return timed("private-capture", async () => null, () => "NONE");
      },
    },

    api: {
      async proposeMemory(circleId, body) {
        checkCircle(circleId);
        const u = requireRole("contributor");
        await wait(250);
        if (!body.value.trim()) throw new AppApiError(422, "VALIDATION_ERROR", "Write the memory first.");
        const mem: SharedMemory = {
          id: body.id,
          circleId,
          authorId: u.uid,
          authorName: u.displayName,
          recipientId: body.recipientId,
          category: body.category,
          value: body.value.trim(),
          source: `${u.displayName} added this family memory`,
          photoUrl: body.photoUrl,
          approvalStatus: "proposed",
          revision: 1,
          updatedAt: now(),
        };
        store.sharedMemories.set(mem.id, mem as unknown as Record<string, unknown>);
        emit("sharedMemories");
        return mem;
      },

      async updateMemory(circleId, id, body) {
        checkCircle(circleId);
        const u = requireUser();
        await wait(250);
        const mem = store.sharedMemories.get(id) as unknown as SharedMemory | undefined;
        if (!mem) throw new AppApiError(404, "NOT_FOUND", "Memory not found");
        if (mem.revision !== body.baseRevision) throw new AppApiError(409, "CONFLICT_REVISION_MISMATCH", "Memory changed");
        const allowed: Record<string, { role: string; from: string[]; to: SharedMemory["approvalStatus"] }> = {
          approve: { role: "diarist", from: ["proposed", "revised"], to: "approved" },
          reject: { role: "diarist", from: ["proposed", "revised"], to: "rejected" },
          revise: { role: "contributor", from: ["rejected", "proposed"], to: "revised" },
          revoke: { role: "contributor", from: ["approved", "proposed", "revised"], to: "revoked" },
        };
        const rule = allowed[body.action];
        if (u.role !== rule.role) throw new AppApiError(403, "FORBIDDEN_ROLE", "Not allowed");
        if (!rule.from.includes(mem.approvalStatus)) throw new AppApiError(422, "INVALID_TRANSITION", `Memory is ${mem.approvalStatus}`);
        const next: SharedMemory = {
          ...mem,
          approvalStatus: rule.to,
          value: body.value?.trim() || mem.value,
          revision: mem.revision + 1,
          updatedAt: now(),
        };
        store.sharedMemories.set(id, next as unknown as Record<string, unknown>);
        emit("sharedMemories");
        return next;
      },

      async proposeVisit(circleId, body) {
        checkCircle(circleId);
        const u = requireRole("contributor");
        await wait(300);
        if (!body.startDate || !/^\d{2}:\d{2}$/.test(body.scheduledTime) || !body.zone) {
          throw new AppApiError(422, "VALIDATION_ERROR", "A visit needs a date, an exact time and a time zone.");
        }
        const p: Proposal = {
          id: body.id,
          circleId,
          authorId: u.uid,
          recipientId: body.recipientId,
          title: body.title,
          startDate: body.startDate,
          scheduledTime: body.scheduledTime,
          zone: body.zone,
          status: "pending",
          revision: 1,
          source: body.source.originalText || body.source.kind,
          updatedAt: now(),
        };
        store.proposals.set(p.id, p as unknown as Record<string, unknown>);
        emit("proposals");
        return p;
      },

      async putPreference(circleId, recipientId, body) {
        checkCircle(circleId);
        const u = requireRole("contributor", "diarist");
        await wait(250);
        const existing = store.preferences.get(recipientId) as unknown as CheckInPreference | undefined;
        const rev = existing?.revision ?? 0;
        if (rev !== body.baseRevision) throw new AppApiError(409, "CONFLICT_REVISION_MISMATCH", "Preference changed");
        const { baseRevision: _ignored, ...rest } = body;
        void u;
        const next: CheckInPreference = { ...rest, id: recipientId, recipientId, revision: rev + 1, updatedAt: now() };
        store.preferences.set(recipientId, next as unknown as Record<string, unknown>);
        emit("preferences");
        return next;
      },
    },

    live: {
      watchCollection<T>(circleId: string, name: string, cb: (rows: T[]) => void) {
        const c = name as Coll;
        if (circleId !== CIRCLE || !store[c]) {
          cb([]);
          return () => {};
        }
        const push = () => cb([...store[c].values()] as T[]);
        listeners[c].add(push);
        push();
        return () => listeners[c].delete(push);
      },
      watchPreference<T>(circleId: string, recipientId: string, cb: (p: T | null) => void) {
        if (circleId !== CIRCLE) {
          cb(null);
          return () => {};
        }
        const push = () => cb((store.preferences.get(recipientId) as T) ?? null);
        listeners.preferences.add(push);
        push();
        return () => listeners.preferences.delete(push);
      },
    },

    fixtures: {
      // Stands in for the Android diarist pressing Accept (FastAPI accept transaction).
      async simulateDiaristAccept(circleId, proposalId) {
        checkCircle(circleId);
        await wait(300);
        const p = store.proposals.get(proposalId) as unknown as Proposal | undefined;
        if (!p || p.status !== "pending") return;
        const taskId = `task-${proposalId}`;
        const occId = `occ-${proposalId}`;
        store.proposals.set(proposalId, { ...p, status: "accepted", revision: p.revision + 1, updatedAt: now() } as unknown as Record<string, unknown>);
        // Same shape FastAPI writes (Role 1): the task copies the proposal's fields.
        const task: Task = {
          id: taskId,
          circleId,
          authorId: p.authorId,
          recipientId: p.recipientId,
          title: p.title,
          startDate: p.startDate,
          scheduledTime: p.scheduledTime,
          zone: p.zone,
          source: p.source,
          status: "accepted",
          revision: 1,
          updatedAt: now(),
        };
        store.tasks.set(taskId, task as unknown as Record<string, unknown>);
        const occ: Occurrence = {
          id: occId,
          taskId,
          scheduledAt: `${p.startDate}T${p.scheduledTime}:00`,
          status: "scheduled",
          acknowledgedAt: null,
          doneAt: null,
          snoozeUntil: null,
          revision: 1,
        };
        store.occurrences.set(occId, occ as unknown as Record<string, unknown>);
        emit("proposals");
        emit("tasks");
        emit("occurrences");
      },
      // Stands in for the Android diarist pressing Done / Undo.
      async simulateOccurrence(circleId, occurrenceId, action) {
        checkCircle(circleId);
        await wait(200);
        const o = store.occurrences.get(occurrenceId) as unknown as Occurrence | undefined;
        if (!o) return;
        const next: Occurrence =
          action === "done"
            ? { ...o, status: "done", doneAt: now(), revision: o.revision + 1 }
            : { ...o, status: o.acknowledgedAt ? "acknowledged" : "scheduled", doneAt: null, revision: o.revision + 1 };
        store.occurrences.set(occurrenceId, next as unknown as Record<string, unknown>);
        emit("occurrences");
      },
    },
  };
}
