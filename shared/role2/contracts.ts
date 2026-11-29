export interface ConfirmedNoteInput {
  entryId: string;
  text: string;
  /** ISO 8601 instant with an offset, or null when the event time is unknown. */
  eventTime: string | null;
}

export interface RecallSource {
  sourceEntryId: string;
  quote: string;
  authorName: string;
  eventTime: string | null;
  recordedAt: string;
}

export type RecallResult =
  | { status: 'match'; source: RecallSource }
  | { status: 'clarification'; question: string }
  | { status: 'noMatch' };

/** Bound to the authenticated account when the diary is opened. */
export interface DiaryRepository {
  saveConfirmedNote(note: ConfirmedNoteInput): Promise<{ entryId: string }>;
  recall(query: string): Promise<RecallResult>;
}

export interface AcceptanceInput {
  circleId: string;
  proposalId: string;
  baseRevision: number;
  /** Resolved visit time as an ISO 8601 instant with an offset. */
  scheduledAtIso: string;
}

export interface QueuedAcceptance {
  status: 'queued';
  operationId: string;
}

export interface ConfirmedAcceptance {
  status: 'confirmed';
  operationId: string;
  taskId: string;
  occurrenceId: string;
  /** Server-confirmed ISO 8601 instant with an offset. */
  scheduledAt: string;
  timeZone: string;
}

export interface AcceptanceNeedsReview {
  status: 'needsReview';
  operationId: string;
  reason: 'staleRevision';
}

export type AcceptanceState = QueuedAcceptance | ConfirmedAcceptance | AcceptanceNeedsReview;

/** Bound to the authenticated account when the queue is opened. */
export interface OfflineAcceptanceQueue {
  enqueueAcceptance(input: AcceptanceInput): Promise<AcceptanceState>;
  getAcceptance(operationId: string): Promise<AcceptanceState | null>;
  listConfirmedAcceptances(): Promise<ConfirmedAcceptance[]>;
  /** Notify subscribers after a state change is persisted. Returns an unsubscribe function. */
  subscribeToAcceptanceChanges(listener: () => void): () => void;
}
