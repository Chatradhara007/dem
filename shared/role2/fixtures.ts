import type {
  AcceptanceInput,
  AcceptanceNeedsReview,
  ConfirmedAcceptance,
  ConfirmedNoteInput,
  QueuedAcceptance,
  RecallResult,
} from './contracts';

export const confirmedNote: ConfirmedNoteInput = {
  entryId: 'mock-note-1',
  text: 'I put my glasses in the handbag.',
  eventTime: '2026-11-29T13:00:00+05:30',
};

export const recallQuery = 'Where are my spectacles?';

export const recallMatch: RecallResult = {
  status: 'match',
  source: {
    sourceEntryId: confirmedNote.entryId,
    quote: confirmedNote.text,
    authorName: 'Rama',
    eventTime: confirmedNote.eventTime,
    recordedAt: '2026-11-29T13:05:00+05:30',
  },
};

export const acceptanceInput: AcceptanceInput = {
  circleId: 'demo-circle-1',
  proposalId: 'mock-visit-1',
  baseRevision: 1,
  scheduledAtIso: '2026-11-30T17:30:00+05:30',
  timeZone: 'Asia/Kolkata',
};

export const queuedAcceptance: QueuedAcceptance = {
  status: 'queued',
  operationId: 'mock-operation-1',
};

export const confirmedAcceptance: ConfirmedAcceptance = {
  status: 'confirmed',
  operationId: queuedAcceptance.operationId,
  taskId: 'mock-task-1',
  occurrenceId: 'mock-occurrence-1',
  scheduledAt: acceptanceInput.scheduledAtIso,
  timeZone: acceptanceInput.timeZone,
};

export const staleAcceptance: AcceptanceNeedsReview = {
  status: 'needsReview',
  operationId: queuedAcceptance.operationId,
  reason: 'staleRevision',
};
