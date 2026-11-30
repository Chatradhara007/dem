// Web app contracts.
// Shared circle shapes come from Role 1's shared/contracts/types.ts (their file wins; don't edit it here).
// Below them: web-only types for the private browser diary (interim store) and AI outputs as the screens use them.
import type {
  CircleMember,
  CircleRole,
  InferenceRoute,
  MemoryApprovalStatus,
} from "../../shared/contracts/types";

export type {
  CircleMember,
  CircleRole,
  InferenceRoute,
  NanoReadiness,
  MemoryApprovalStatus,
  SharedMemory,
  ProposalStatus,
  Proposal,
  Task,
  OccurrenceStatus,
  Occurrence,
  QuietHours,
  CheckInPreference,
  AcceptProposalRequest,
  AcceptProposalResponse,
  UpdateOccurrenceRequest,
  UpdateOccurrenceResponse,
} from "../../shared/contracts/types";

export type ISODateTime = string; // "2026-12-07T14:00:00+05:30"
export type ISODate = string; // "2026-12-07"
export type LocalTime = string; // "14:00" (24h)
export type Zone = string; // "Asia/Kolkata"
export type Role = CircleRole;
export type Member = CircleMember;
export type ApprovalStatus = MemoryApprovalStatus;
export type InferenceSource = InferenceRoute;
/** Chrome Prompt API availability (more precise than Role 1's NanoReadiness). */
export type NanoStatus = "available" | "downloadable" | "downloading" | "unavailable";

// ---------- Private browser diary (IndexedDB per account; never sent anywhere) ----------
// Note: Role 1's shared DiaryEntry/MemoryFact describe Role 2's Android SQLite store.
// The web keeps its own shapes below; the two stores never exchange data.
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
