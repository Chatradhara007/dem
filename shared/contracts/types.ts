// shared/contracts/types.ts  (v1, 29 Nov 2026)
// Owner: Role 1. Mirror every change in backend/app/models.py in the same PR.

export type ISODateTime = string; // "2026-12-07T14:00:00+05:30"
export type ISODate = string; // "2026-12-07"
export type LocalTime = string; // "14:00" (24h)
export type Zone = string; // "Asia/Kolkata"
export type Role = "diarist" | "contributor";
export type InferenceSource = "ON_DEVICE" | "IN_CLOUD";
export type NanoStatus = "available" | "downloadable" | "downloading" | "unavailable";

// ---------- Local only (never sent to FastAPI or Firestore) ----------
export interface DiaryEntry {
  id: string;
  ownerId: string; // Firebase uid; local stores are partitioned by it
  originalText: string; // exact words, kept forever
  authorId: string;
  recordedAt: ISODateTime;
  eventTime?: ISODateTime;
  eventTimePrecision: "exact" | "day" | "approximate" | "unknown";
  zone: Zone;
  inputMode: "typed" | "voice";
}

export interface MemoryFact {
  id: string;
  entityId: string; // e.g. "item-glasses"
  attribute: "location" | "note";
  value: string; // "in the handbag"
  sourceEntryId: string;
  eventTime?: ISODateTime;
  confirmedAt: ISODateTime;
  supersedesId?: string;
  revision: number;
}

export interface Entity {
  id: string;
  displayName: string; // "glasses"
  kind: "person" | "item" | "place";
  aliases: string[]; // confirmed only: ["spectacles"]
  relationship?: string; // "granddaughter"
}

export interface RecallAnswer {
  status: "found" | "unknown" | "ambiguous";
  answerText: string; // "Your glasses are in the handbag."
  fact?: MemoryFact;
  sourceQuote?: { text: string; authorLabel: string; recordedAt: ISODateTime };
  candidates?: Entity[]; // when ambiguous
  olderFacts: MemoryFact[];
  inferenceSource?: InferenceSource; // undefined when the manual search fallback answered
}

// ---------- Shared (Firestore, written only by FastAPI) ----------
export type ApprovalStatus = "proposed" | "approved" | "rejected" | "revised" | "revoked";

export interface SharedMemory {
  id: string;
  circleId: string;
  authorId: string;
  authorName: string; // "Anya"
  recipientId: string;
  category: "person" | "place" | "routine" | "item" | "other";
  value: string;
  photoUrl?: string; // approved fictional photo in web/public
  approvalStatus: ApprovalStatus;
  revision: number;
  updatedAt: ISODateTime;
}

export interface CheckInPreference {
  recipientId: string;
  mode: "fixed" | "interval";
  times?: LocalTime[];
  intervalMinutes?: number;
  quietHours: { start: LocalTime; end: LocalTime };
  zone: Zone;
  enabled: boolean;
  revision: number;
  updatedBy: string;
  updatedAt: ISODateTime;
}

export type ProposalStatus = "pending" | "accepted" | "rejected";

export interface Proposal {
  id: string;
  circleId: string;
  authorId: string;
  recipientId: string;
  title: string; // "Anya visits"
  startDate: ISODate; // always resolved before submit
  scheduledTime: LocalTime; // always resolved before submit
  zone: Zone;
  status: ProposalStatus;
  revision: number;
  source: { kind: "family-message" | "manual"; originalText?: string; inferenceSource?: InferenceSource };
  updatedAt: ISODateTime;
}

export interface Task {
  id: string;
  circleId: string;
  proposalId: string;
  title: string;
  recipientId: string;
  status: "accepted";
  revision: number;
}

export type OccurrenceStatus = "scheduled" | "acknowledged" | "snoozed" | "done";

export interface Occurrence {
  id: string;
  taskId: string;
  scheduledAt: ISODateTime;
  status: OccurrenceStatus;
  previousStatus?: OccurrenceStatus; // for Undo
  acknowledgedAt?: ISODateTime;
  doneAt?: ISODateTime;
  snoozeUntil?: ISODateTime;
  revision: number;
}

export interface Member {
  uid: string;
  role: Role;
  displayName: string;
}

// ---------- AI output schemas (same shape on web and Android) ----------
export interface FamilyVisitDraft {
  personName: string;
  proposedVisitTitle: string;
  dayOrDatePhrase: string; // "Sunday"
  timePhrase?: string; // "after lunch"
  isTimeUnresolved: boolean;
}

export interface RecallQuery {
  intent: "find_item" | "find_person" | "what_happened" | "unknown";
  entityMention: string; // "spectacles"
  candidateEntityId: string; // must be one of the ids passed in, or ""
  timeReference: string; // "today", "yesterday", ""
}

export interface CaptureExtraction {
  entityMention: string;
  candidateEntityId: string;
  locationValue: string;
  eventTimePhrase: string;
}

// ---------- API error shape ----------
export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "APP_CHECK_FAILED"
  | "FORBIDDEN_ROLE"
  | "NOT_FOUND"
  | "CONFLICT_REVISION_MISMATCH"
  | "INVALID_TRANSITION"
  | "VALIDATION_ERROR";

export interface ApiErrorBody {
  code: ApiErrorCode | string;
  message: string;
}
