export type CircleRole = "diarist" | "contributor";
export type InferenceRoute = "ON_DEVICE" | "IN_CLOUD";
export type NanoReadiness = "ready" | "downloading" | "unavailable";

// ============================================================================
// LOCAL-ONLY PRIVATE MODELS (IndexedDB / Android SQLite — NEVER synced)
// ============================================================================

export interface DiaryEntry {
  id: string;
  accountUid: string;
  transcript: string;
  recordedAt: string; // ISO-8601 when note was spoken/typed
  eventTime: string;  // ISO-8601 when the fact actually occurred (guards backdated notes)
  sourceInput: "voice" | "typed";
  confirmed: boolean;
}

export interface MemoryFact {
  id: string;
  accountUid: string;
  entityId: string;
  entityLabel: string;
  attribute: string;   // e.g. "location", "relationship", "note"
  value: string;       // e.g. "handbag", "blue case"
  sourceQuote: string; // Exact quote shown on recall card
  entryId: string;
  recordedAt: string;
  eventTime: string;   // Newest confirmed eventTime wins
  confirmed: boolean;
}

export interface AliasRecord {
  id: string;
  accountUid: string;
  entityId: string;
  canonicalLabel: string; // e.g. "glasses"
  aliases: string[];      // e.g. ["spectacles", "reading glasses"]
  confirmed: boolean;
}

export interface OfflineAcceptOp {
  operationId: string;
  circleId: string;
  proposalId: string;
  taskId: string;
  occurrenceId: string;
  scheduledAtIso: string;
  baseRevision: number;
  queuedAt: string;
}

// ============================================================================
// SHARED CIRCLE MODELS (Cloud Firestore — Read-Only on Clients, Written by FastAPI)
// ============================================================================

export interface CircleMember {
  uid: string;
  role: CircleRole;
  displayName: string;
}

export type MemoryApprovalStatus =
  | "proposed"
  | "approved"
  | "rejected"
  | "revised"
  | "revoked";

export interface SharedMemory {
  id: string;
  circleId: string;
  authorId: string;
  authorName: string;
  recipientId: string;
  category: "person" | "place" | "routine" | "family";
  value: string;
  source: string; // e.g. "Anya added this family memory"
  photoUrl?: string | null;
  approvalStatus: MemoryApprovalStatus;
  revision: number;
  updatedAt?: string;
}

export type ProposalStatus = "pending" | "accepted" | "rejected";

export interface Proposal {
  id: string;
  circleId: string;
  authorId: string;
  recipientId: string;
  title: string;
  startDate: string;     // YYYY-MM-DD
  scheduledTime: string; // HH:mm (24h; never unresolved)
  zone: string;          // IANA timezone, e.g. "Asia/Kolkata"
  source: string;
  status: ProposalStatus;
  revision: number;
  updatedAt?: string;
}

export interface Task {
  id: string;
  circleId: string;
  authorId: string;
  recipientId: string;
  title: string;
  startDate: string;
  scheduledTime: string;
  zone: string;
  source: string;
  status: "accepted" | "cancelled";
  revision: number;
  updatedAt?: string;
}

export type OccurrenceStatus = "scheduled" | "acknowledged" | "snoozed" | "done";

export interface Occurrence {
  id: string;
  taskId: string;
  scheduledAt: string; // ISO-8601 with offset
  status: OccurrenceStatus;
  acknowledgedAt: string | null;
  doneAt: string | null;
  snoozeUntil: string | null;
  revision: number;
  updatedAt?: string;
}

export interface QuietHours {
  start: string; // HH:mm
  end: string;   // HH:mm
}

export interface CheckInPreference {
  id: string; // matches recipientId
  recipientId: string;
  mode: "fixed" | "interval";
  times?: string[];          // e.g. ["08:30", "13:00", "17:30"]
  intervalMinutes?: number | null;
  zone: string;
  quietHours: QuietHours;
  enabled: boolean;
  revision: number;
  updatedAt?: string;
}

// ============================================================================
// FASTAPI REQUEST / RESPONSE CONTRACTS
// ============================================================================

export interface AcceptProposalRequest {
  operationId: string;
  taskId: string;
  occurrenceId: string;
  scheduledAtIso: string;
  baseRevision: number;
}

export interface AcceptProposalResponse {
  status: "committed" | "already_committed";
  proposalId: string;
  taskId: string;
  occurrenceId: string;
  scheduledAt: string;
  revision: number;
}

export interface UpdateOccurrenceRequest {
  status: OccurrenceStatus;
  baseRevision: number;
  acknowledgedAt?: string | null;
  doneAt?: string | null;
  snoozeUntil?: string | null;
}

export interface UpdateOccurrenceResponse {
  occurrenceId: string;
  status: OccurrenceStatus;
  acknowledgedAt: string | null;
  doneAt: string | null;
  snoozeUntil: string | null;
  revision: number;
}