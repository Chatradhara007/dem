// The one interface every Role 3 screen talks to.
// Two implementations: fixtures.ts (no Firebase needed) and live.ts (wraps Role 1's web/src/firebase/*).
import type {
  CaptureExtraction,
  CheckInPreference,
  FamilyVisitDraft,
  InferenceSource,
  NanoStatus,
  RecallQuery,
  Role,
  SharedMemory,
} from "@contracts";

/** FIXTURE = no model ran. Never shown as ON_DEVICE / IN_CLOUD. */
export type Source = InferenceSource | "FIXTURE";

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  role: Role | null; // null = signed in but not a member of the demo circle
  /** Why the membership lookup failed (live mode), shown on the "not a member" screen. */
  memberProblem?: "not-found" | "permission-denied" | "timeout";
}

export interface AuthService {
  onChange(cb: (user: SessionUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
}

export interface EntityCandidate {
  id: string;
  names: string[];
}

export interface AiService {
  getNanoStatus(): Promise<NanoStatus>;
  /** Call only from a click handler (user activation). */
  prepareNano(onProgress?: (fraction: number) => void): Promise<NanoStatus>;
  draftFamilyVisit(message: string, todayISO: string, zone: string): Promise<{ draft: FamilyVisitDraft; source: Source }>;
  /** null = on-device model unavailable -> caller uses manual search. Never falls back to cloud. */
  parsePrivateRecall(question: string, candidates: EntityCandidate[]): Promise<RecallQuery | null>;
  parsePrivateCapture(text: string, candidates: EntityCandidate[]): Promise<CaptureExtraction | null>;
}

export interface ProposeMemoryBody {
  id: string;
  category: SharedMemory["category"];
  value: string;
  recipientId: string;
  photoUrl?: string;
}

export interface UpdateMemoryBody {
  action: "approve" | "reject" | "revise" | "revoke";
  baseRevision: number;
  value?: string;
}

export interface ProposeVisitBody {
  id: string;
  title: string;
  startDate: string;
  scheduledTime: string;
  zone: string;
  recipientId: string;
  source: { kind: "family-message" | "manual"; originalText?: string; inferenceSource?: InferenceSource };
}

export type PutPreferenceBody = Omit<CheckInPreference, "id" | "revision" | "updatedAt"> & {
  baseRevision: number;
};

export interface SharedApi {
  proposeMemory(circleId: string, body: ProposeMemoryBody): Promise<unknown>;
  updateMemory(circleId: string, memoryId: string, body: UpdateMemoryBody): Promise<unknown>;
  proposeVisit(circleId: string, body: ProposeVisitBody): Promise<unknown>;
  putPreference(circleId: string, recipientId: string, body: PutPreferenceBody): Promise<unknown>;
}

/** Only present in fixture mode, so one person can click through the Android side of the flow. */
export interface FixtureControls {
  simulateDiaristAccept(circleId: string, proposalId: string): Promise<void>;
  simulateOccurrence(circleId: string, occurrenceId: string, action: "done" | "undo"): Promise<void>;
}

export interface LiveData {
  watchCollection<T>(circleId: string, name: string, cb: (rows: T[]) => void): () => void;
  watchPreference<T>(circleId: string, recipientId: string, cb: (pref: T | null) => void): () => void;
}

export interface Backend {
  mode: "fixtures" | "live";
  circleId: string;
  auth: AuthService;
  ai: AiService;
  api: SharedApi;
  live: LiveData;
  fixtures?: FixtureControls;
}
